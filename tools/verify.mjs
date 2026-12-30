// Check the exact files required by a DLC installation without loading the user's bot.
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { createPanel } from '../release/server/http.js'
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
  for (const file of ['/', ...files]) assert.equal((await fetch(address + file)).status, 200)
  for (const file of ['/tools/examples.json', '/src/main.js', '/server/config.js', '/package.json']) {
    assert.equal((await fetch(address + file)).status, 404)
  }
} finally {
  await panel.close()
}
console.log('已检查 DLC 入口、静态资源、未登录访问和演示隔离')
