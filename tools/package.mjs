import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const output = join(root, 'release')
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const { name, version, type, author, license } = manifest
for (const field of ['dependencies', 'optionalDependencies']) {
  assert(!Object.keys(manifest[field] ?? {}).length, '新增生产依赖后请先更新打包规则和锁文件')
}

// 只导出运行所需的文件。每次重新生成，防止旧的哈希资源或本机配置进入安装分支。
rmSync(output, { force: true, recursive: true })
function include(path) {
  const dest = join(output, path)
  mkdirSync(dirname(dest), { recursive: true })
  copyFileSync(join(root, path), dest)
}
for (const file of ['index.js', 'settings.js', 'README.md', 'LICENSE', 'dist/index.html']) include(file)
for (const dir of ['server', 'dist/assets']) {
  for (const item of readdirSync(join(root, dir), { withFileTypes: true })) {
    const allowed = dir === 'server' ? /^[\w.-]+\.js$/ : /^(?:[\w.-]+\.(?:js|css|svg|woff2|png)|licenses\.txt)$/
    assert(item.isFile() && allowed.test(item.name), '请检查待发布文件 ' + dir + '/' + item.name)
    include(join(dir, item.name))
  }
}
const pkg = { name, version, private: true, type, author, license }
writeFileSync(join(output, 'package.json'), JSON.stringify(pkg, null, 2) + '\n')
// 安装分支需要跟踪 dist，其他忽略项与开发分支保持一致。
const ignored = readFileSync(join(root, '.gitignore'), 'utf8').split(/\r?\n/)
writeFileSync(join(output, '.gitignore'), ignored.filter(line => line !== 'dist/').join('\n'))
console.log('已生成可独立安装的 DLC 目录 release/')
