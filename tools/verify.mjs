// Check the exact files required by a DLC installation without loading the user's bot.
import { readFileSync, existsSync, readdirSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import * as sqlite from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { createPanel } from '../release/server/http.js'
import { diagnostics } from '../release/server/diagnostics.js'
import { updateExtension } from '../release/server/updates.js'
const root = fileURLToPath(new URL('../release/', import.meta.url))
// 在独立的发布目录验证入口与依赖，避免误用开发目录中的文件。
assert.deepEqual(readdirSync(root).sort(), [
  '.gitignore', 'LICENSE', 'README.md', 'dist', 'index.js', 'package.json', 'server', 'settings.js'
])
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))
assert.equal(pkg.type, 'module')
assert.ok(!pkg.scripts && !pkg.devDependencies, '安装分支不应包含开发脚本或依赖')
// 安装分支不含截图，README 中的预览必须能定位到开发分支上的原图。
const readme = readFileSync(resolve(root, 'README.md'), 'utf8')
for (const [, url] of readme.matchAll(/!\[.*?\]\(([^)]+)\)/g)) {
  const prefix = 'https://raw.githubusercontent.com/XasYer/steam-admin/dev/'
  assert.ok(url.startsWith(prefix) && existsSync(new URL('../' + url.slice(prefix.length), import.meta.url)), url)
}
const html = readFileSync(resolve(root, 'dist/index.html'), 'utf8')
const files = Array.from(html.matchAll(/(?:href|src)="([^"]+)"/g), match => match[1])
assert(files.length >= 3, '构建产物不完整')
for (const file of files) {
  assert(/^\/assets\/[\w.-]+$/.test(file), '后台资源必须由自身提供')
  assert(existsSync(resolve(root, 'dist' + file)), '缺少 ' + file)
}
const entry = readFileSync(resolve(root, 'index.js'), 'utf8')
assert(!entry.includes('tools/'), '演示和运行时必须分离')
assert(!entry.includes('examples.json'), '不能在运行时加载模拟数据')
const client = files
  .filter(file => file.endsWith('.js'))
  .map(file => readFileSync(resolve(root, 'dist' + file), 'utf8'))
  .join('')
assert(client.includes('X-CSRF-Token') && client.includes('one-time-code'), '正式版应保留主人验证')
const sample = JSON.parse(readFileSync(new URL('./examples.json', import.meta.url), 'utf8'))
assert(!client.includes(sample.users[0].steamId), '正式版不应包含模拟账号')
assert(existsSync(resolve(root, 'dist/assets/licenses.txt')), '缺少第三方许可证')
// Verify that a packaged installation can serve the interface without accessing a host database.
const panel = createPanel({ port: 0, request: () => ({ ok: true }) })
try {
  const address = await panel.start()
  assert.equal((await fetch(address + '/api/session')).status, 401)
  assert.equal((await fetch(address + '/api/diagnostics')).status, 401)
  for (const file of ['/', ...files]) assert.equal((await fetch(address + file)).status, 200)
  for (const file of ['/tools/examples.json', '/src/main.js', '/server/config.js', '/package.json']) {
    assert.equal((await fetch(address + file)).status, 404)
  }
} finally {
  await panel.close()
}
console.log('已检查 DLC 入口、静态资源、未登录访问和演示隔离')

// 更新器返回本地领先时保留独立提交。分叉和自动回退只显示已知原因，不透传扩展错误内容。
const update = async updateDlc => updateExtension({ manager: { updateDlc } }, 'sample')
assert.equal((await update(() => ({ changed: false, ahead: 2 }))).state, 'ahead')
assert.equal((await update(() => ({ changed: false }))).state, 'current')
await assert.rejects(update(() => { throw new Error('本地与远端分支已分叉，无法快进更新') }), { status: 409 })
await assert.rejects(update(() => { throw new Error('已回退到 1221cafe，private') }), error =>
  error.status === 409 && error.message.includes('1221cafe') && !error.message.includes('private')
)
console.log('已检查更新状态和回退提示')

// 验证发布包内的测试目录与独立进程，不读取机器人的数据，也不发起 Steam 请求。
const pluginPath = mkdtempSync(resolve(tmpdir(), 'admin-verification-'))
try {
  mkdirSync(resolve(pluginPath, 'data'))
  const Database = sqlite.Database ?? sqlite.DatabaseSync
  const db = new Database(resolve(pluginPath, 'data/data.db'))
  db.exec('CREATE TABLE user(id INTEGER, accessToken TEXT); CREATE TABLE kv(value TEXT)')
  db.close()
  const ctx = {
    signal: new AbortController().signal,
    services: () => [
      { name: 'api.ISteamWebAPIUtil.GetServerInfo', kind: 'method' },
      { name: 'api.ISteamUser.GetPlayerSummaries', kind: 'method', locked: true }
    ],
    db: { all: async () => [{ name: 'user' }, { name: 'kv' }] },
    api: {
      ISteamWebAPIUtil: { GetServerInfo: () => ({ time: 1, access_token: 'private' }) },
      ISteamUser: { GetPlayerSummaries: () => [] }
    }
  }
  const tools = diagnostics(ctx, { Version: { pluginPath }, Config: { steam: {} }, redact: text => text })
  const run = input => tools.operation(input, { owner: '1' })[2]()
  // 受保护的方法和未知方法都不能调用，正常响应中的敏感字段要被遮盖。
  const { methods, database } = await tools.read()
  const method = 'ISteamWebAPIUtil.GetServerInfo'
  assert.deepEqual(methods.map(m => m.id), [method])
  assert.deepEqual(Object.keys(database.schema), ['user'])
  assert.throws(() => run({ action: 'api', method: 'ISteamUser.GetPlayerSummaries' }))
  assert.throws(() => run({ action: 'api', method: 'constructor' }))
  assert.deepEqual({ ...(await run({ action: 'api', method, params: {} })).result }, { time: 1, access_token: '***' })
  // 固定模板能在旧版 Node 运行，自定义查询必须逐项通过 SQLite 的授权校验。
  const query = input => run({ action: 'database', ...input })
  assert.deepEqual((await query({ preset: 'counts' })).rows, [['user', 0]])
  assert.throws(() => query({ preset: 'check', sql: 'SELECT 1' }))
  if (database.custom) {
    assert.deepEqual((await query({ sql: 'SELECT 76561198000000001' })).rows, [['76561198000000001']])
    await assert.rejects(query({ sql: 'SELECT * FROM user' }), { status: 403 })
    await assert.rejects(query({ sql: 'SELECT COUNT(*) FROM kv' }), { status: 403 })
    await assert.rejects(query({ sql: 'WITH q AS (SELECT 1) DELETE FROM user' }), { status: 403 })
    await assert.rejects(query({ sql: 'SELECT 1; SELECT 2' }), { status: 400 })
  } else {
    assert.throws(() => query({ sql: 'SELECT 1' }), { status: 403 })
  }
} finally {
  rmSync(pluginPath, { recursive: true, force: true })
}
console.log('已检查公开接口、脱敏、旧库字段和数据库只读限制')
