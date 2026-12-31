// Validate the exact directory that will be uploaded, without starting the DLC.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import examples from './examples.json' with { type: 'json' }
import { request } from './demo.js'

const root = 'pages-dist'
const base = (process.env.PAGES_BASE ?? '/steam-admin/').replace(/\/*$/, '/')
const html = readFileSync(join(root, 'index.html'), 'utf8')
const guide = readFileSync(join(root, 'guide', 'index.html'), 'utf8')
assert.match(html, /<title>.*只读演示/)
assert.match(guide, /<title>网页后台使用指南/)
assert.ok(!guide.includes('<script'), '使用指南应无需脚本')
const assets = new Set(['assets/licenses.txt'])
for (const page of [html, guide]) {
  const source = page.replaceAll('&#39;', "'")
  assert.ok(
    source.includes("connect-src 'none'") && source.includes("form-action 'none'"),
    '缺少演示访问限制'
  )
  for (const [, path] of page.matchAll(/<(?:link|script|img)\b[^>]*\b(?:href|src)="([^"]+)"/g)) {
    assert.ok(path.startsWith(base + 'assets/'), '资源不在本站目录下 ' + path)
    assets.add(path.slice(base.length))
  }
}
assert.ok(assets.has('assets/cat.svg'))
const scripts = []
for (const path of assets) {
  assert.match(path, /^assets\/[\w.-]+\.(?:js|css|svg|txt)$/)
  const content = readFileSync(join(root, path), 'utf8')
  assert.ok(content.length, path + ' 不应为空')
  if (path.endsWith('.js')) scripts.push(content)
}
assert.deepEqual(readdirSync(root).sort(), ['assets', 'guide', 'index.html'], '发现意外的公开文件')
assert.deepEqual(readdirSync(join(root, 'guide')), ['index.html'])
assert.deepEqual(readdirSync(join(root, 'assets')).sort(), [...assets].map(p => p.slice(7)).sort())
assert.ok(scripts.length > 0)
const js = scripts.join('\n')
assert.ok(
  !/\/api\/|X-CSRF-Token|fetch\(|XMLHttpRequest|one-time-code|https?:\/\/(?:127\.0\.0\.1|localhost)/i.test(
    js
  ),
  '演示不能包含后台请求或登录入口'
)
assert.ok(js.includes(examples.users[0].steamId), '缺少模拟数据')
for (const group of examples.settings) {
  for (const field of group.fields) {
    if (field.sensitive) assert.ok(!('value' in field || 'def' in field), '演示包含敏感配置值')
  }
}
const session = await request('session')
assert.ok((await session.json()).demo)
// The static guide must link to real demo sections, and all writes must fail even without the UI.
const routes = [...guide.matchAll(/href="\.\.\/#([\w-]+)(?:\/[\w-]+)?"/g)].map(match => match[1])
assert.equal(new Set(routes).size, 11, '手册缺少演示页面')
for (const path of routes) assert.equal((await request(path)).status, 200, path)
for (const path of ['login', 'logout', 'departed', ...routes]) {
  assert.equal((await request(path, {})).status, 403, path)
}
assert.equal((await request('unknown')).status, 404)
// 演示只用本地样例，接口和数据库均无执行通道。
const debug = await (await request('diagnostics')).json()
assert.equal(debug.database.custom, false)
assert.ok(debug.samples['ISteamUser.GetPlayerSummaries'][0].steamid)
assert.ok(debug.database.queries.every(q => debug.presets[q.id]?.rows))
assert.ok(debug.methods.every(m => m.params.every(key => debug.fields[key])))
// 只读演示展示固定的仓库比较结果，点击检查和更新都不能发起真实操作。
const demoDlcs = await (await request('dlcs')).json()
assert.ok(demoDlcs.some(dlc => dlc.self && dlc.exampleCheck?.state === 'current'))
assert.ok(demoDlcs.some(dlc => !dlc.self && dlc.exampleCheck?.state === 'available'))
for (const action of ['check', 'update']) {
  assert.equal((await request('dlcs', { action, id: demoDlcs[0].id })).status, 403)
}
const demoSettings = await (await request('settings')).json()
const panel = demoSettings.find(group => group.panel)
assert.equal(panel?.file, 'dlc_steam-admin')
assert.equal(panel.fields.find(field => field.key === 'appendLoginCode').value, false)
assert.ok(
  panel.fields.every(field => field.value === field.def),
  '演示只能包含默认设置'
)
assert.equal(examples.users.length, examples.overview.counts.accounts)
assert.equal(examples.subscriptions.length, examples.overview.counts.personal)
assert.equal(examples['subscriptions?type=price'].length, examples.overview.counts.price)
assert.equal(examples['subscriptions?type=family'].length, examples.overview.counts.family)
for (const group of examples.stats.groups) {
  assert.equal(examples.byGroup[group.groupId].users.length, group.users)
}
console.log('已检查 Pages 静态资源、模拟数据和读写隔离', base)
