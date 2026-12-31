import { availableMethods, runApi } from './api.js'
import { fields, options } from './catalog.js'
import { databaseCatalog, queryDatabase, queryInput } from './database.js'
import { check } from './errors.js'

const sensitive =
  /^key$|token|cookie|password|passwd|authorization|proxy|credential|secret|sessionid|apikey|authcode/i

// 只返回可展示的数据，限制对象深度、字符串长度和总大小。结果始终保持合法 JSON。
function preview(value, sanitize) {
  let bytes = 256 * 1024
  let remaining = 8000
  let truncated = false
  function text(raw) {
    const clean = sanitize(raw)
      .replace(/(?:\bBearer\s+[\w.-]+|\beyJ[\w-]+\.[\w-]+\.[\w-]+|\b[a-f0-9]{32}\b)/gi, '***')
      .replace(/([?&](?:key|api_?key|access_token|refresh_token|sessionid|token)=)[^&\s]+/gi, '$1***')
    if (clean.length > 8192) truncated = true
    const output = clean.length > 8192 ? clean.slice(0, 8192) + '…' : clean
    bytes -= Buffer.byteLength(JSON.stringify(output))
    return output
  }
  function visit(item, depth) {
    remaining--
    bytes -= 4
    if (item == null || typeof item === 'boolean') return item ?? null
    if (typeof item === 'number') {
      bytes -= 24
      return item
    }
    if (typeof item === 'bigint' || typeof item === 'string') return text(String(item))
    if (typeof item !== 'object' || ArrayBuffer.isView(item) || depth > 12) {
      truncated = true
      return '[已省略]'
    }
    const array = Array.isArray(item)
    const result = array ? [] : Object.create(null)
    // 大型库存只遍历预览需要的部分，不预先分配整张索引数组。
    const keys = array ? item.keys() : Object.keys(item)
    for (const key of keys) {
      if (bytes <= 0 || remaining <= 0) {
        truncated = true
        break
      }
      const hidden = !array && sensitive.test(key.replace(/[^a-z0-9]/gi, ''))
      const label = array ? key : text(key)
      result[label] = visit(hidden ? '***' : item[key], depth + 1)
    }
    return result
  }
  const result = visit(value, 0)
  return { result, truncated }
}

export function diagnostics(ctx, host) {
  const read = async () => ({
    methods: availableMethods(ctx),
    fields,
    options,
    database: await databaseCatalog(ctx.db)
  })
  function operation(input, session) {
    const test = input.action === 'api'
    check(test || input.action === 'database', '未知测试类型')
    const method = test && availableMethods(ctx).find((m) => m.id === input.method)
    const query = !test && queryInput(input)
    check(!test || method, '该接口不开放测试', 403)
    const run = async () => {
      const started = performance.now()
      // 同一批结果中字段名高度重复，复用脱敏结果，缓存随本次请求释放。
      const steam = host.Config.steam
      const cache = new Map()
      function clean(text) {
        if (cache.has(text)) return cache.get(text)
        const safe = host.redact(text, steam)
        if (text.length <= 80 && cache.size < 256) cache.set(text, safe)
        return safe
      }
      let result
      if (test) {
        const response = await runApi(ctx, method, input.params, session.owner)
        result = preview(response, clean)
      } else {
        const response = await queryDatabase(host.Version.pluginPath, query, ctx.signal)
        // 表格按行截断，保证返回列数一致。数据库进程已限制行数与单元格大小。
        result = {
          columns: response.columns.map(clean),
          rows: response.rows.map((row) =>
            row.map((value) => (typeof value === 'string' ? clean(value) : value))
          ),
          truncated: response.truncated
        }
      }
      return { ...result, elapsed: Math.round(performance.now() - started) }
    }
    // 只记录公开接口名或模板名，不保留请求参数、SQL 和查询结果。
    return [
      test ? 'API 测试' : '数据库测试',
      test ? method.id : query.title,
      run,
      'diagnostics/' + input.action
    ]
  }
  return { read, operation }
}
