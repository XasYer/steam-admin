import { check, Problem } from './errors.js'
import { fields, methods, options } from './catalog.js'

// 双重筛选。新注册的服务不会自动成为测试接口，标记为受保护的接口也不能运行。
export function availableMethods(ctx) {
  const active = new Set(
    ctx
      .services('api')
      .filter((s) => s.kind === 'method' && !s.locked)
      .map((s) => s.name)
  )
  return methods.filter(({ id }) => {
    const [service, method] = id.split('.')
    return active.has('api.' + id) && typeof ctx.api[service]?.[method] === 'function'
  })
}

function parse(key, value, account) {
  const field = fields[key]
  const invalid = '请检查「' + field.label + '」的格式和取值范围'
  if (field.type === 'boolean') {
    check(typeof value === 'boolean', invalid)
    return value
  }
  if (field.type === 'options') {
    check(
      Array.isArray(value) &&
        value.length <= Object.keys(options).length &&
        value.every((option) => typeof option === 'string' && Object.hasOwn(options, option)),
      invalid
    )
    return Object.fromEntries(value.map((option) => [option, true]))
  }
  if (field.type === 'number') {
    check(typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value)), invalid)
    const n = Number(value)
    check(Number.isSafeInteger(n) && n >= field.min && n <= field.max, invalid)
    return key === 'rtimeYear' ? Date.UTC(n, 0, 1) / 1000 : n
  }
  check(typeof value === 'string' && value.length <= 2500, invalid)
  const text = value.trim()
  if (key === 'countryCode') {
    check(!text || /^[a-z]{2}$/i.test(text), invalid)
    return text.toUpperCase() || undefined
  }
  if (key === 'keyword') {
    check(
      text &&
        text.length <= 80 &&
        !/[\u0000-\u001f]|[a-f0-9]{32}|(?:token|cookie|api.?key)\s*[:=]/i.test(text),
      invalid
    )
    return text
  }
  if (key === 'startDate' || key === 'rtimeMonth') {
    if (key === 'startDate' && !text) return
    const date = key === 'rtimeMonth' ? text + '-01' : text
    check(
      /^(?:20\d\d)-\d\d-\d\d$/.test(date) &&
        Number.isFinite(Date.parse(date)) &&
        new Date(date).toISOString().slice(0, 10) === date,
      invalid
    )
    return Date.parse(date) / 1000
  }
  if (key === 'announcementGid') {
    check(/^[1-9]\d{0,19}$/.test(text) && BigInt(text) <= 18446744073709551615n, invalid)
    return text
  }
  if (key === 'steamid' || key === 'friendCode') return account(text, key === 'friendCode')
  const integer = (id) => {
    check(/^[1-9]\d{0,9}$/.test(id) && Number(id) <= 4294967295, invalid)
    return Number(id)
  }
  if (['steamids', 'appids', 'tagids'].includes(key)) {
    const values = text.split(/[\s,，]+/)
    check(values.length <= 100, '一次最多查询 100 项')
    return Array.from(new Set(values.map((id) => (key === 'steamids' ? account(id) : integer(id)))))
  }
  return integer(text)
}

async function argumentsFor(ctx, method, input, owner) {
  check(
    input &&
      typeof input === 'object' &&
      !Array.isArray(input) &&
      Object.keys(input).every((key) => method.params.includes(key)),
    '请按当前接口填写参数'
  )
  const bound = method.params.some(
    (key) =>
      ['friendCode', 'steamid', 'steamids'].includes(key) &&
      typeof input[key] === 'string' &&
      /\{steamid\}/i.test(input[key])
  )
    ? await ctx.db.user.getBind(owner)
    : undefined
  const account = (value, friendCode = false) => {
    if (/^\{steamid\}$/i.test(value)) {
      check(bound, '当前主人尚未绑定 Steam，请手动输入 SteamID 或好友码')
      value = bound
    }
    check(/^(?:\d{1,10}|\d{17})$/.test(value), '请输入有效的 SteamID 或好友码')
    const id = ctx.utils.steam.getSteamId(value)
    const code = id && ctx.utils.steam.getFriendCode(id)
    check(code && Number(code) > 0 && Number(code) <= 4294967295, '请输入有效的 SteamID 或好友码')
    return friendCode ? String(code) : String(id)
  }
  const args = method.params.map((key) => parse(key, input[key], account))
  // 社区迷你资料固定使用 JSON 入口，避免将整个 HTML 页面送到后台。
  if (method.id === 'community.miniprofile') args.push(true)
  return args
}

const failures = {
  400: '参数不符合 Steam 的要求',
  401: '请检查插件的 Web API Key',
  403: '请检查 Web API Key 和资料可见性',
  404: '找不到对应的接口或数据',
  429: '请求过于频繁，请稍后再试'
}

// 不把原始异常、响应头、URL 或代理配置放进浏览器。
export async function runApi(ctx, method, input, owner) {
  const args = await argumentsFor(ctx, method, input, owner)
  const [service, name] = method.id.split('.')
  const signal = AbortSignal.any([ctx.signal, AbortSignal.timeout(20000)])
  let cancel
  try {
    signal.throwIfAborted()
    const aborted = new Promise((_, reject) => {
      cancel = () => reject(new Error('aborted'))
      signal.addEventListener('abort', cancel, { once: true })
    })
    const invoke = () => ctx.api[service][name](...args)
    const response = ctx.withRequestSignal ? ctx.withRequestSignal(signal, invoke) : invoke()
    const result = await Promise.race([response, aborted])
    return result ?? null
  } catch (error) {
    const status = Number(error?.response?.status ?? error?.status)
    if (ctx.signal.aborted) throw new Problem(503, '后台已停用')
    if (signal.aborted || ['ETIMEDOUT', 'ECONNABORTED'].includes(error?.code)) {
      throw new Problem(504, 'Steam 请求超时，请检查网络或代理设置')
    }
    if (Number.isSafeInteger(error?.eresult)) throw new Problem(502, 'Steam 返回 EResult ' + error.eresult)
    if (Number.isInteger(status) && status >= 400 && status <= 599) {
      throw new Problem(502, 'Steam 返回 HTTP ' + status + '，' + (failures[status] || '请稍后再试'))
    }
    throw new Problem(502, 'Steam 请求失败，请检查网络、接口参数和 API Key 配置')
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}
