// The Pages bundle and Vite preview share this read-only fixture. No host or network access.
import examples from './examples.json' with { type: 'json' }
import { settings } from '../settings.js'
import { diagnosticSamples } from './diagnostics-demo.js'

// 公开演示仅展示声明中的默认值，绝不读取机器人上生成的 YAML。
const panelSettings = {
  file: 'dlc_steam-admin',
  title: 'DLC · 网页后台',
  dlc: true,
  panel: true,
  fields: Object.entries(settings).map(([key, { key: title, def, ...field }]) => ({
    ...field,
    key,
    title,
    def,
    value: def,
    type: typeof def
  }))
}

export async function request(url, body, { docs } = {}) {
  if (body !== undefined)
    return Response.json({ error: '演示数据只读，请在正式 DLC 中操作' }, { status: 403 })
  const [path, query] = url.split('?')
  if (path === 'session') return Response.json({ owner: '10000001', bot: '30666777', demo: true, docs })
  if (path === 'diagnostics') return Response.json(diagnosticSamples())
  if (path === 'settings') {
    const sections = examples.settings.filter((item) => item.file !== panelSettings.file)
    const index = sections.findIndex((item) => item.dlc || item.file === 'tips')
    sections.splice(index === -1 ? sections.length : index, 0, panelSettings)
    return Response.json(sections)
  }
  // 版本对比只展示虚构提交。构建和访问演示都不会读取 Git 或请求远端。
  if (path === 'dlcs')
    return Response.json(
      examples.dlcs.map((item) =>
        item.self
          ? {
              ...item,
              settings: true,
              exampleCheck: { state: 'current', local: 'a1b2c3d4', remote: 'a1b2c3d4' }
            }
          : {
              ...item,
              exampleCheck: { state: 'available', local: 'a9b8c7d6', remote: 'b4d3e2f1', behind: 2 }
            }
      )
    )
  const { q = '', filter, type, page, outcome, group } = Object.fromEntries(new URLSearchParams(query))
  if (path === 'stats' && group && Object.hasOwn(examples.byGroup, group)) {
    return Response.json({ groups: examples.stats.groups, ...examples.byGroup[group] })
  }
  const key = path === 'subscriptions' && ['price', 'family'].includes(type) ? path + '?type=' + type : path
  if (!Object.hasOwn(examples, key)) return Response.json({ error: '演示中没有这个页面' }, { status: 404 })
  const value = examples[key]
  if (!['users', 'subscriptions', 'history'].includes(path)) return Response.json(value)
  const fields =
    path === 'history' ? ['owner', 'action', 'target'] : ['userId', 'steamId', 'groupId', 'botId', 'appid']
  const term = q.trim().toLowerCase()
  const selected = value.filter((row) => {
    if (
      term &&
      !fields.some((field) =>
        String(row[field] ?? '')
          .toLowerCase()
          .includes(term)
      )
    )
      return false
    if (path === 'users' && filter) return !!row.isBind === (filter === 'main')
    if (path === 'history' && outcome) return !!row.ok === (outcome === 'success')
    return !filter || !!row[filter]
  })
  const n = Math.max(1, Number.parseInt(page, 10) || 1)
  const size = 12
  return Response.json({
    page: n,
    size,
    total: selected.length,
    rows: selected.slice(size * (n - 1), size * n)
  })
}
