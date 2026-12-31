// 只在独立的短时子进程中打开只读连接。主插件的数据库队列不接收网页提交的 SQL。
import { readFileSync } from 'node:fs'
import * as sqlite from 'node:sqlite'
import { queriesFor, rowLimit, schema } from './catalog.js'

const Database = sqlite.Database ?? sqlite.DatabaseSync
const { SQLITE_OK, SQLITE_DENY, SQLITE_READ, SQLITE_SELECT, SQLITE_FUNCTION } = sqlite.constants ?? {}
const functions = new Set([
  'count',
  'sum',
  'avg',
  'min',
  'max',
  'total',
  'coalesce',
  'ifnull',
  'nullif',
  'abs',
  'round',
  'length',
  'lower',
  'upper',
  'trim',
  'substr',
  'substring',
  'instr',
  'like',
  'glob',
  'typeof',
  'date',
  'time',
  'datetime',
  'strftime',
  'unixepoch',
  'julianday',
  'sqlite_version',
  'json_array_length'
])

function authorize(action, table, column, database) {
  if (action === SQLITE_SELECT) return SQLITE_OK
  if (action === SQLITE_FUNCTION && functions.has(column?.toLowerCase())) return SQLITE_OK
  // SQLite 对 COUNT(*) 的读授权不带列名，有时也没有库名。
  if (action === SQLITE_READ && Object.hasOwn(schema, table) && (!database || database === 'main')) {
    if (column === '' || schema[table].includes(column)) return SQLITE_OK
  }
  return SQLITE_DENY
}

function read(db, { preset, sql }) {
  // 旧版 Node 没有 SQLite 授权回调，只能从本地目录取已知语句。
  if (preset) {
    const rows = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()
    sql = queriesFor(rows.map((row) => row.name)).find((q) => q.id === preset)?.sql
  } else if (!db.setAuthorizer) return { error: 'unsupported' }
  if (!sql || sql.length > 4096 || sql.includes('\0') || !/^(?:SELECT|WITH)\b/i.test(sql)) {
    return { error: 'statement' }
  }
  db.exec(
    'PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; PRAGMA busy_timeout=1000;' +
      'PRAGMA temp_store=MEMORY; PRAGMA hard_heap_limit=33554432;'
  )
  db.setAuthorizer?.(authorize)
  const statement = db.prepare(sql)
  if (sql.slice(statement.sourceSQL.length).trim()) return { error: 'statement' }
  statement.setReadBigInts(true)
  statement.setReturnArrays?.(true)
  let columns = statement.columns?.().map((c) => c.name)
  if (columns?.length > 32) return { error: 'columns' }
  const rows = []
  let truncated = false
  let bytes = 0
  for (const row of statement.iterate()) {
    if (rows.length >= rowLimit) {
      truncated = true
      break
    }
    columns ??= Object.keys(row)
    const cells = Object.values(row).map((value) => {
      if (typeof value === 'bigint')
        return Number.isSafeInteger(Number(value)) ? Number(value) : String(value)
      if (ArrayBuffer.isView(value)) return '[二进制数据]'
      if (typeof value !== 'string' || value.length <= 2048) return value
      truncated = true
      return value.slice(0, 2048) + '…'
    })
    bytes += Buffer.byteLength(JSON.stringify(cells))
    if (bytes > 256 * 1024) {
      truncated = true
      break
    }
    rows.push(cells)
  }
  return { columns: columns ?? schema[preset] ?? [], rows, truncated }
}

function execute() {
  const request = JSON.parse(readFileSync(0, 'utf8'))
  const db = new Database(request.file, { readOnly: true, allowExtension: false })
  try {
    return read(db, request)
  } catch (error) {
    if (error.errcode === 23 || error.message.includes('not authorized')) return { error: 'denied' }
    if (/no such (column|table)|ambiguous column/.test(error.message)) return { error: 'field' }
    if (error.errcode === 5) return { error: 'busy' }
    return { error: 'sql' }
  } finally {
    db.close()
  }
}

try {
  process.stdout.write(JSON.stringify(execute()))
} catch {
  // 路径、SQL 和原始 SQLite 错误都不离开子进程。
  process.stdout.write(JSON.stringify({ error: 'open' }))
}
