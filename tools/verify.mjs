// Check the exact files required by a DLC installation without loading the user's bot.
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { createPanel } from '../server/http.js'
const root = fileURLToPath(new URL('../', import.meta.url))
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
const sample = JSON.parse(readFileSync(resolve(root, 'tools/examples.json'), 'utf8'))
assert(!client.includes(sample.users[0].steamId), '正式版不应包含模拟账号')
assert(existsSync(resolve(root, 'dist/assets/licenses.txt')), '缺少第三方许可证')
// Verify that a packaged installation can serve the interface without accessing a host database.
const panel = createPanel({ port: 0, request: () => ({ ok: true }) })
try {
  const address = await panel.start()
  assert.equal((await fetch(address + '/api/session')).status, 401)
  for (const file of ['/', ...files]) assert.equal((await fetch(address + file)).status, 200)
  assert.equal((await fetch(address + '/tools/examples.json')).status, 404)
} finally {
  await panel.close()
}
console.log('已检查 DLC 入口、静态资源、未登录访问和演示隔离')
