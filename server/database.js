import { execFile } from 'node:child_process'
import { join } from 'node:path'
import * as sqlite from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { check, Problem } from './errors.js'
import { queries, queriesFor, rowLimit, schema } from './catalog.js'

const script = fileURLToPath(new URL('./query.js', import.meta.url))
const custom = typeof (sqlite.Database ?? sqlite.DatabaseSync).prototype.setAuthorizer === 'function'

// 只展示当前主插件实际建好的表。旧版本没有通用扩展订阅表。
export async function databaseCatalog(db) {
  const rows = await db.all("SELECT name FROM sqlite_master WHERE type = 'table'")
  const names = rows.map((row) => row.name)
  return {
    custom,
    rowLimit,
    queries: queriesFor(names),
    schema: Object.fromEntries(Object.entries(schema).filter(([name]) => names.includes(name)))
  }
}

const messages = {
  unsupported: '当前 Node.js 不支持自定义 SQL，请使用预设查询',
  statement: '每次只能执行一条 SELECT 或 WITH 只读查询',
  denied: '只允许查询已列出的业务字段和常用只读函数',
  columns: '结果不得超过 32 列，请指定需要的字段',
  field: '表名或字段有误，请对照可用字段检查查询',
  open: '无法打开主插件数据库，请检查文件和访问权限',
  busy: '数据库繁忙，请稍后再试',
  sql: '查询失败，请检查 SQL 语法、函数和查询范围'
}

export function queryInput(input) {
  if (Object.hasOwn(input, 'preset')) {
    const query = queries.find((q) => q.id === input.preset)
    check(query && !Object.hasOwn(input, 'sql'), '无效的预设查询')
    return { title: query.title, preset: query.id }
  }
  check(custom, messages.unsupported, 403)
  const sql = typeof input.sql === 'string' && input.sql.trim()
  check(sql && sql.length <= 4096 && /^(?:SELECT|WITH)\b/i.test(sql), messages.statement)
  return { title: '自定义查询', sql }
}

// 通过标准输入传递 SQL，不出现在进程命令行。超时直接终止独立的 SQLite 调用。
export function queryDatabase(pluginPath, input, signal) {
  return new Promise((resolve, reject) => {
    const options = { windowsHide: true, timeout: 3000, killSignal: 'SIGKILL', signal, maxBuffer: 512 * 1024 }
    const child = execFile(process.execPath, [script], options, (error, output) => {
      if (error?.killed) return reject(new Problem(504, '查询超过 3 秒，请缩小查询范围'))
      if (error) return reject(new Problem(503, '查询进程不可用，请检查后台运行状态'))
      let result
      try {
        result = JSON.parse(output)
      } catch {
        return reject(new Problem(502, '无法读取查询结果'))
      }
      if (result.error) {
        const status = { denied: 403, busy: 409, open: 503 }[result.error] ?? 400
        return reject(new Problem(status, messages[result.error] || messages.sql))
      }
      resolve(result)
    })
    child.stdin.on('error', () => reject(new Problem(503, '查询进程已关闭')))
    child.stdin.end(
      JSON.stringify({ file: join(pluginPath, 'data', 'data.db'), preset: input.preset, sql: input.sql })
    )
  })
}
