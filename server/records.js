import { createHash } from 'node:crypto'
import { bounded, check, requireConfirmation } from './errors.js'

const sources = {
  users: ['user', ['userId', 'steamId'], 'isBind'],
  personal: ['push', ['userId', 'steamId', 'botId', 'groupId'], 'play, state, inventory, wishlist'],
  family: ['familyInventoryPush', ['userId', 'steamId', 'botId', 'groupId']],
  price: ['priceChangePush', ['appid', 'botId', 'groupId'], 'lastTime']
}
const switches = {
  play: 'enable',
  state: 'stateChange',
  inventory: 'userInventoryChange',
  wishlist: 'userWishlistChange'
}
const idPattern = /^[a-zA-Z0-9_.-]{1,64}$/

export function records(ctx, { hook, Config }) {
  const { db } = ctx
  const auth = () => ctx.use('steam-auth')
  async function list(type, { q = '', page, filter, size }) {
    check(Object.hasOwn(sources, type), '未知记录类型')
    const [table, keys, extras] = sources[type]
    page = bounded(page, 1, 1000000, 1)
    size = bounded(size, 1, 50, 12)
    const params = []
    const conditions = []
    if (q.trim()) {
      conditions.push('(' + keys.map(k => 'instr(' + k + ', ?) > 0').join(' OR ') + ')')
      params.push(...keys.map(() => q.trim().slice(0, 80)))
    }
    if (type === 'users' && ['main', 'other'].includes(filter))
      conditions.push('isBind = ' + Number(filter === 'main'))
    if (type === 'personal' && Object.hasOwn(switches, filter)) conditions.push(filter + ' = 1')
    const where = conditions.length ? ' WHERE ' + conditions.join(' AND ') : ''
    const fields = ['id', ...keys, extras, 'createdAt', 'updatedAt'].filter(Boolean).join(', ')
    const { total } = await db.get(`SELECT COUNT(*) AS total FROM ${table}${where}`, params)
    const rows = await db.all(`SELECT ${fields} FROM ${table}${where} ORDER BY id DESC LIMIT ? OFFSET ?`, [
      ...params,
      size,
      (page - 1) * size
    ])
    if (type === 'users') {
      const provider = auth()
      await Promise.all(
        rows.map(async row => {
          row.loggedIn = provider ? !!(await provider.hasLogin(row.userId, row.steamId)) : null
          row.friend = ctx.utils.steam.getFriendCode(row.steamId)
        })
      )
    }
    return { total, page, size, rows }
  }

  async function binding(data, session) {
    const { action, userId: uid } = data
    check(
      ['bind', 'switch', 'unbind'].includes(action) &&
        typeof uid === 'string' &&
        idPattern.test(uid) &&
        uid !== '0',
      '请检查用户 ID'
    )
    const steamId = ctx.utils.steam.getSteamId(data.steamId)
    check(typeof data.steamId === 'string' && steamId, '请输入有效的 SteamID 或好友码')
    const owner = await db.user.getBySteamId(steamId)
    if (action === 'bind') check(!owner, '该 SteamID 已绑定，请先核对归属', 409)
    else check(owner?.userId === uid && owner.id === data.id, '绑定已变化，请刷新', 409)
    if (action === 'unbind') requireConfirmation(data.confirm, steamId)
    const event = Object.freeze({
      action,
      uid,
      steamId,
      userId: session.owner,
      botId: session.bot,
      groupId: undefined,
      force: action === 'unbind' && uid !== session.owner
    })
    for (const step of action === 'unbind' ? ['beforeUnbind'] : ['before', 'verify']) {
      check(
        (await hook('binding.' + step, event)) === undefined,
        '绑定验证未通过，请使用机器人指令完成验证',
        403
      )
    }
    if (action === 'bind') await db.user.add(uid, steamId)
    if (action === 'switch') check((await db.user.set(uid, steamId))[0], '未找到该绑定', 409)
    if (action === 'unbind') check(await db.user.del(uid, steamId), '未找到该绑定', 409)
    try {
      await hook(action === 'unbind' ? 'binding.afterUnbind' : 'binding.after', event)
    } catch {
      return { message: '绑定已写入，扩展通知失败，请检查日志' }
    }
    return { ok: true }
  }

  async function members(group, bot) {
    check(typeof group === 'string' && idPattern.test(group) && group !== '0', '请填写正确的群号')
    const ids = await ctx.utils.bot.getGroupMemberList(bot, group, true)
    check(ids?.length > 0, '获取群成员失败，请确认登录时使用的机器人已在群中', 409)
    return ids
  }

  async function available(flag, userId, steamId, groupId) {
    check(ctx.utils.bot.checkGroup(groupId).success, '该群受推送名单限制')
    const enabled = Config.push[switches[flag]]
    check(enabled, '该类推送的总开关尚未开启')
    check((await db.user.getBySteamId(steamId))?.userId === userId, '该账号尚未绑定')
    if (['inventory', 'wishlist'].includes(flag) && Number(enabled) === 1) {
      check(await auth()?.hasLogin(userId, steamId), '需要对应用户先登录 Steam', 403)
    }
  }

  async function subscribe({ type, groupId, target, flag }, session) {
    check(
      ['personal', 'price'].includes(type) && typeof target === 'string' && /^\d{1,20}$/.test(target),
      '请检查订阅内容'
    )
    check(ctx.utils.bot.checkGroup(groupId).success, '该群受推送名单限制')
    const ids = await members(groupId, session.bot)
    if (type === 'price') {
      const access = Config.push.priceChange
      check(access, '请先在推送设置开放降价订阅')
      if (Number(access) === 1) check(await auth()?.hasLogin(session.owner), '需要当前主人先登录 Steam', 403)
      check(/^[1-9]\d{0,9}$/.test(target) && Number(target) <= 4294967295, '请检查游戏 AppID')
      const item = (await ctx.api.IStoreBrowseService.GetItems(target))?.[target]
      check(item && !item.is_free && !item.is_coming_soon, '未找到该游戏，或该游戏免费或尚未发售')
      await db.priceChangePush.add(target, session.bot, groupId)
    } else {
      check(Object.hasOwn(switches, flag), '未知提醒类型')
      const steamId = ctx.utils.steam.getSteamId(target)
      const owner = steamId && (await db.user.getBySteamId(steamId))
      check(owner, '请先绑定这个 Steam 账号')
      check(ids.includes(owner.userId), '绑定该账号的用户不在当前群', 403)
      await available(flag, owner.userId, steamId, groupId)
      await db.transaction(async tx => {
        check(
          await tx.get('SELECT id FROM user WHERE id = ? AND steamId = ? AND userId = ?', [
            owner.id,
            steamId,
            owner.userId
          ]),
          '绑定已变化，请重试',
          409
        )
        const row = await tx.get(
          'SELECT id FROM push WHERE groupId = ? AND botId = ? AND steamId = ? AND userId = ?',
          [groupId, session.bot, steamId, owner.userId]
        )
        const flags = row ? {} : { play: false, state: false, inventory: false, wishlist: false }
        await db.push.set(owner.userId, steamId, session.bot, groupId, { ...flags, [flag]: true }, tx)
      })
    }
    return { message: '已在群 ' + groupId + ' 开启订阅' }
  }

  // 获取名单在事务外进行。确认时重新检查名单和待删记录，避免误删预览后新增的订阅。
  async function departed({ groupId, confirm, snapshot }, session, apply = false) {
    if (apply) requireConfirmation(confirm, groupId)
    const ids = await members(groupId, session.bot)
    return db.transaction(async tx => {
      const where = 'WHERE groupId = ? AND userId NOT IN (SELECT value FROM json_each(?))'
      const args = [groupId, JSON.stringify(['0', ...ids])]
      const rows = await tx.all(
        "SELECT 'personal' AS kind, id, userId, steamId, updatedAt FROM push " +
          where +
          " UNION ALL SELECT 'family' AS kind, id, userId, steamId, updatedAt FROM familyInventoryPush " +
          where +
          ' ORDER BY kind, id',
        [...args, ...args]
      )
      const hash = createHash('sha256')
        .update(JSON.stringify([groupId, rows]))
        .digest('hex')
      const users = [...new Set(rows.map(row => row.userId))]
      if (!apply)
        return { total: rows.length, users: users.length, sample: users.slice(0, 8), snapshot: hash }
      check(snapshot === hash, '待清理记录已经变化，请重新预览', 409)
      const count = await db.push.clearLeftUsers(groupId, ids)
      check(count === rows.length, '待清理数量变化，请重新预览', 409)
      return { message: '已清理本群 ' + count + ' 条订阅' }
    })
  }

  async function subscription(data) {
    const { type, id, action, flag, value } = data
    check(['personal', 'family', 'price'].includes(type) && Number.isSafeInteger(id), '请重新选择订阅')
    const [table] = sources[type]
    const row = await db.get(`SELECT * FROM ${table} WHERE id = ?`, [id])
    check(
      row &&
        row.updatedAt === data.updatedAt &&
        row.groupId === data.groupId &&
        row.botId === data.botId &&
        (row.steamId || row.appid) === data.target,
      '订阅已变更，请刷新后重试',
      409
    )
    const { userId, steamId, botId, groupId, appid } = row
    if (action === 'delete') requireConfirmation(data.confirm, String(groupId))
    else {
      check(
        type === 'personal' &&
          action === 'toggle' &&
          Object.hasOwn(switches, flag) &&
          typeof value === 'boolean',
        '不支持该订阅操作'
      )
      if (value) await available(flag, userId, steamId, groupId)
    }
    await db.transaction(async tx => {
      // Exact row target, including the timestamp observed by the browser.
      const where =
        ' WHERE id = ? AND updatedAt = ? AND groupId = ? AND botId = ? AND ' +
        (type === 'price' ? 'appid' : 'steamId') +
        ' = ?'
      const args = [id, row.updatedAt, groupId, botId, steamId || appid]
      const result =
        action === 'delete'
          ? await tx.run('DELETE FROM ' + table + where, args)
          : await tx.run('UPDATE push SET ' + flag + ' = ?, updatedAt = ?' + where, [
              Number(value),
              new Date(),
              ...args
            ])
      check(result.changes === 1, '订阅已变化，请刷新后重试', 409)
    })
    return { ok: true }
  }

  async function stats({ group = '' }) {
    const groups = await db.all(`SELECT groupId, COUNT(DISTINCT steamId) AS users, SUM(playTime) AS duration,
      SUM(onlineTime) AS online FROM userStats GROUP BY groupId ORDER BY duration DESC`)
    const where = group ? ' WHERE groupId = ?' : ''
    const params = group ? [group] : []
    const games = await db.all(
      `SELECT appid, MAX(name) AS name, SUM(playTime) AS duration,
      COUNT(DISTINCT steamId) AS users, SUM(playTotal) AS times FROM gameStats${where}
      GROUP BY appid ORDER BY duration DESC, times DESC LIMIT 30`,
      params
    )
    const users = await db.all(
      `SELECT userId, steamId, SUM(playTime) AS duration, SUM(onlineTime) AS online,
      SUM(playTotal) AS times FROM userStats${where} GROUP BY userId, steamId ORDER BY duration DESC, online DESC LIMIT 30`,
      params
    )
    return { groups, games, users }
  }

  return { list, binding, subscription, subscribe, departed, stats }
}
