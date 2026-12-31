import { check, Problem, requireConfirmation } from './errors.js'
import { configEditor } from './config.js'
import { records } from './records.js'
import { diagnostics } from './diagnostics.js'
import { checkUpdate, updateExtension } from './updates.js'

const dlcActions = {
  enable: '启用扩展',
  disable: '停用扩展',
  reload: '重载扩展',
  update: '更新扩展',
  unload: '卸载扩展',
  repair: '修复依赖'
}

export function createController(ctx, host, monitor) {
  const { db, id } = ctx
  const { Config, Version, manager, task, restore, apiStats } = host
  const editor = configEditor({ ...host, id })
  const data = records(ctx, host)
  const tools = diagnostics(ctx, host)
  const busy = new Set()
  const taskRuns = new Map()
  const started = Date.now()
  function extensions() {
    return manager.dlcIds().map(key => {
      const {
        name,
        version,
        status,
        author,
        description,
        commands,
        tasks,
        events,
        templates,
        requires,
        stats,
        logs,
        themePages,
        error
      } = manager.dlcStatus(key)
      return {
        id: key,
        name: name || key,
        version,
        status,
        author,
        description,
        commands,
        tasks,
        events,
        templates,
        themePages,
        settings: Object.keys(host.setting.cfgSchema['dlc_' + key]?.cfg || {}).some(
          field => field !== 'enabled'
        ),
        self: key === id,
        requires: [...(requires || [])],
        problem: !!error,
        enabled: Config.isDlcEnabled(key),
        stats: [...(stats || [])].map(([name, values]) => ({ name, ...values })),
        // Only severity and time are exposed. A third party DLC may log private messages or credentials.
        alerts: (logs || [])
          .filter(l => ['warn', 'error'].includes(l.level))
          .map(({ time, level }) => ({ time, level }))
          .reverse()
          .slice(0, 10)
      }
    })
  }
  function tasks() {
    const p = Config.push
    return [
      ['play', '游玩与在线状态', p.enable || p.stateChange, p.time, '检查游戏和在线状态变化，记录群统计。'],
      ['userInventory', '个人库存', p.userInventoryChange, p.userInventoryTime, '检查已订阅玩家新增的游戏。'],
      ['userWishlist', '愿望单', p.userWishlistChange, p.userWishlistTime, '检查已订阅的愿望单变化。'],
      ['priceChange', '游戏降价', p.priceChange, p.priceChangeTime, '检查群内订阅的游戏价格。']
    ].map(([id, name, enabled, interval, desc]) => ({
      id,
      name,
      enabled: !!enabled,
      interval,
      desc,
      running: busy.has('task/' + id),
      last: taskRuns.get(id)
    }))
  }
  async function usage() {
    const result = await apiStats(1000)
    if (!result) return { dates: [], totals: [0, 0], rows: [], count: 0 }
    return {
      ...result,
      rows: result.rows.map(row => ({
        ...row,
        name: row.name
          .split(/[?#]/)[0]
          .replace(/[A-Za-z0-9_-]{32,}/g, '{id}')
          .slice(0, 180)
      }))
    }
  }

  async function overview(session) {
    const [counts, api, activity, recent] = await Promise.all([
      db.get(`SELECT
        (SELECT COUNT(*) FROM user) AS accounts,
        (SELECT COUNT(DISTINCT userId) FROM user) AS users,
        (SELECT COUNT(*) FROM push WHERE play OR state OR inventory OR wishlist) AS personal,
        (SELECT COUNT(*) FROM familyInventoryPush) AS family,
        (SELECT COUNT(*) FROM priceChangePush) AS price,
        (SELECT COUNT(*) FROM (
          SELECT groupId FROM push WHERE play OR state OR inventory OR wishlist UNION
          SELECT groupId FROM familyInventoryPush UNION SELECT groupId FROM priceChangePush)) AS groups`),
      usage(),
      monitor.activity(),
      monitor.history({ limit: '5' })
    ])
    const dlcs = extensions()
    const checks = tasks()
    return {
      counts,
      api: { ...api, rows: api.rows.slice(0, 5) },
      activity,
      recent: recent.rows,
      dlcs: dlcs.length,
      enabled: dlcs.filter(d => d.status === '已启用').length,
      warnings: dlcs.filter(d => d.problem || d.status === '等待依赖').map(d => d.id),
      tasks: checks.filter(t => t.enabled && Number(t.interval) !== 0).length,
      keys: Config.steam.apiKey?.length || 0,
      renderer: Number(Config.other.renderType) === 2 ? 'Canvas' : 'Puppeteer',
      runtime: {
        node: process.version,
        platform: process.platform,
        memory: process.memoryUsage().rss,
        framework: Version.BotName,
        frameworkVersion: Version.BotVersion,
        plugin: Version.pluginVersion,
        uptime: Math.floor(process.uptime()),
        started,
        sessions: session.sessions,
        now: Date.now()
      }
    }
  }

  const read = {
    overview: (_, session) => overview(session),
    users: query => data.list('users', query),
    subscriptions: query => data.list(query.type || 'personal', query),
    settings: editor.read,
    tasks,
    dlcs: extensions,
    services: () => ctx.services().filter(row => row.kind !== 'group'),
    stats: data.stats,
    usage,
    diagnostics: tools.read,
    history: monitor.history
  }
  // 浏览器只能使用明确列出的操作。数据库测试通过独立的只读连接执行。
  function mutation(path, input, session) {
    const { action } = input
    if (path === 'diagnostics') return tools.operation(input, session)
    if (path === 'settings') {
      const group = editor.read().find(s => s.file === input.file)
      check(group, '未知设置组')
      return ['保存设置', group.title, () => editor.save(input)]
    }
    if (path === 'users') {
      check(['bind', 'switch', 'unbind'].includes(action), '未知绑定操作')
      const name = { bind: '添加绑定', switch: '切换账号', unbind: '解除绑定' }[action]
      check(typeof input.userId === 'string' && /^[\w.-]{1,64}$/.test(input.userId), '请检查用户 ID')
      return [name, '用户 ' + input.userId, () => data.binding(input, session)]
    }
    if (path === 'subscriptions' && ['create', 'cleanup'].includes(action)) {
      check(typeof input.groupId === 'string' && /^[\w.-]{1,64}$/.test(input.groupId), '请检查群号')
      const target = '群 ' + input.groupId
      return action === 'create'
        ? ['新增订阅', target, () => data.subscribe(input, session)]
        : ['清理退群订阅', target, () => data.departed(input, session, true)]
    }
    if (path === 'subscriptions') {
      check(
        ['personal', 'family', 'price'].includes(input.type) && Number.isSafeInteger(input.id),
        '无效的订阅'
      )
      const target = { personal: '个人', family: '家庭', price: '降价' }[input.type] + ' #' + input.id
      return [action === 'delete' ? '移除订阅' : '修改订阅', target, () => data.subscription(input)]
    }
    if (path === 'tasks') {
      const item = tasks().find(t => t.id === input.id)
      check(item?.enabled, '请先在推送设置启用此任务')
      requireConfirmation(input.confirm, item.id)
      return [
        '手动检查',
        item.name,
        async () => {
          const time = Date.now()
          const ok = !!(await task[item.id].callback())
          taskRuns.set(item.id, { time, ms: Date.now() - time, ok })
          check(ok, '任务正在运行或执行失败，请检查机器人日志', 409)
          return { message: '检查已完成，是否发送取决于订阅和推送规则' }
        },
        'task/' + item.id
      ]
    }
    if (path === 'dlcs') {
      const key = input.id
      check(manager.dlcIds().includes(key), '不允许该扩展操作', 403)
      if (action === 'check') {
        return ['检查扩展更新', key, () => checkUpdate(host, key, ctx.signal), 'check/' + key]
      }
      check(Object.hasOwn(dlcActions, action) && (key !== id || action === 'update'), '不允许该扩展操作', 403)
      requireConfirmation(input.confirm, key)
      return [
        dlcActions[action],
        key,
        async () => {
          if (action === 'update') {
            // 主插件会在更新过程中停用旧后台。只为本次已确认的请求保留返回结果的连接。
            if (key === id) session.keepUpdateResponse()
            return updateExtension(host, key, ctx.signal)
          }
          const run = {
            enable: () => manager.setDlcEnabled(key, true),
            disable: () => manager.setDlcEnabled(key, false),
            reload: () => manager.reloadDlc(key),
            unload: () => manager.unloadDlc(key),
            repair: () => manager.installDlcPackages(key)
          }
          await run[action]()
          return { message: dlcActions[action] + '成功' }
        }
      ]
    }
    if (path === 'services') {
      const entry = ctx.services().find(s => s.name === input.name)
      check(
        entry &&
          !entry.locked &&
          entry.kind !== 'group' &&
          !entry.name.startsWith('hook.binding.') &&
          (entry.layers.length || entry.restored),
        '该服务不允许通过网页切换增强',
        403
      )
      check(typeof input.enabled === 'boolean', '无效的开关状态')
      requireConfirmation(input.confirm, entry.name)
      return [
        input.enabled ? '恢复增强' : '暂停增强',
        entry.name,
        async () => {
          check(restore(entry.name, input.enabled), '服务已卸载，请刷新', 409)
        }
      ]
    }
    throw new Problem(404, '未找到操作')
  }
  async function request(method, path, input, session) {
    check(!ctx.signal.aborted, '后台已停用', 503)
    if (method === 'GET') {
      check(Object.hasOwn(read, path), '未找到页面', 404)
      return read[path](input, session)
    }
    if (path === 'departed') return data.departed(input, session)
    const [label, target, run, lock = 'config'] = mutation(path, input, session)
    check(!busy.has(lock), '已有操作正在执行，请稍后再试', 409)
    busy.add(lock)
    let ok = false
    try {
      const result = await run()
      ok = true
      return result ?? { ok: true }
    } finally {
      busy.delete(lock)
      await monitor.audit(session.owner, label, target, ok)
    }
  }
  return request
}
