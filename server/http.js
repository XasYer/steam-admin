import { randomBytes, timingSafeEqual } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { fileURLToPath } from 'node:url'
import { Problem, check } from './errors.js'
import { createListener, panelOptions, panelURL, requestOrigin } from './listener.js'

const types = {
  html: 'text/html',
  js: 'text/javascript',
  css: 'text/css',
  svg: 'image/svg+xml',
  woff2: 'font/woff2',
  png: 'image/png',
  txt: 'text/plain; charset=utf-8'
}
const noAuth = '登录已过期，请私聊机器人获取新的登录码'
const token = () => randomBytes(32).toString('base64url')
function equals(a, b) {
  if (!a || !b || typeof a !== 'string' || typeof b !== 'string') return false
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

// Only files emitted by Vite. No request path ever reaches the filesystem.
function assets(dir) {
  const files = new Map()
  function add(path, url) {
    const type = types[path.split('.').at(-1)]
    if (type) files.set(url, { type, body: readFileSync(path) })
  }
  add(join(dir, 'index.html'), '/')
  for (const entry of readdirSync(join(dir, 'assets'), { withFileTypes: true })) {
    if (entry.isFile()) add(join(dir, 'assets', entry.name), '/assets/' + entry.name)
  }
  return files
}

async function readBody(req) {
  check(/^application\/json(?:;|$)/i.test(req.headers['content-type']), '只接受 JSON', 415)
  const chunks = []
  let length = 0
  for await (const chunk of req) {
    length += chunk.length
    check(length <= 65536, '请求内容太长', 413)
    chunks.push(chunk)
  }
  let value
  try {
    value = JSON.parse(Buffer.concat(chunks).toString())
  } catch {}
  check(value && typeof value === 'object' && !Array.isArray(value), '请求格式有误')
  return value
}

function json(res, status, value) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.statusCode = status
  res.end(JSON.stringify(value))
}

export { publicAddress } from './listener.js'

export function createPanel({
  request,
  audit = async () => {},
  log = () => {},
  dir = fileURLToPath(new URL('../dist/', import.meta.url)),
  now = Date.now,
  ...input
}) {
  const files = assets(dir)
  const sessions = new Map()
  let options = panelOptions(input, true)
  let ticket
  let attempts = []
  let running = false
  let changing = false
  let updateResponse
  const expiry = s =>
    Math.min(s.last + options.sessionMinutes * 60000, s.started + options.sessionMaxHours * 3600000)
  const prune = () => {
    const t = now()
    for (const [key, s] of sessions) {
      if (t >= expiry(s)) sessions.delete(key)
    }
    while (sessions.size > options.maxSessions) sessions.delete(sessions.keys().next().value)
    if (ticket && ticket.until <= t) ticket = undefined
    attempts = attempts.filter(t0 => t - t0 < 60000)
  }
  function revoke() {
    sessions.clear()
    ticket = undefined
  }
  function issue(owner, bot) {
    check(running && !changing, '后台正在启动或更新', 503)
    const raw = randomBytes(6).toString('hex').toUpperCase()
    const minutes = options.loginCodeMinutes
    ticket = { code: raw, owner: String(owner), bot: String(bot), until: now() + minutes * 60000 }
    const code = raw.match(/.{4}/g).join('-')
    const url = panelURL(options) + (options.appendLoginCode ? '/#code=' + code : '')
    return { url, code, minutes, linked: options.appendLoginCode }
  }
  const listener = createListener(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; form-action 'self'; base-uri 'none'; object-src 'none'"
    )
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), microphone=()')
    try {
      check(running, '服务正在关闭', 503)
      const address = requestOrigin(req, options.publicOrigin)
      const secure = address.startsWith('https:')
      const post = req.method === 'POST'
      check(post || req.method === 'GET', '不支持该请求方法', 405)
      check((!req.headers.origin && !post) || req.headers.origin === address, '请求来源无效', 403)
      check(
        !req.headers['sec-fetch-site'] ||
          ['same-origin', 'none'].includes(req.headers['sec-fetch-site']) ||
          (!post && req.url === '/'),
        '请直接访问后台',
        403
      )
      check(req.url.startsWith('/') && !req.url.startsWith('//'), '路径无效')
      const { pathname: path, searchParams } = new URL(req.url, address)
      if (!path.startsWith('/api/')) {
        const file = files.get(path)
        check(!post && file, '未找到页面', 404)
        res.setHeader('Content-Type', file.type)
        res.end(file.body)
        return
      }
      prune()
      const key = (secure ? '__Host-' : '') + 'steam_panel_' + req.socket.localPort
      const sid = (req.headers.cookie || '')
        .split(/;\s*/)
        .find(c => c.startsWith(key + '='))
        ?.slice(key.length + 1)
      const cookie = value =>
        res.setHeader(
          'Set-Cookie',
          key +
            '=' +
            value +
            '; HttpOnly; SameSite=Strict; Path=/' +
            (secure ? '; Secure' : '') +
            (value ? '' : '; Max-Age=0')
        )
      const current = sessions.get(sid)
      const expires = s => res.setHeader('X-Session-Remaining', String(Math.max(0, expiry(s) - now())))
      const state = s => {
        expires(s)
        return {
          owner: s.owner,
          bot: s.bot,
          csrf: s.csrf,
          expires: expiry(s),
          started: s.started,
          sessions: sessions.size
        }
      }
      if (post && path === '/api/login') {
        check(attempts.length < options.loginAttempts, '尝试次数过多，请稍后再试', 429)
        const { code } = await readBody(req)
        prune()
        check(attempts.length < options.loginAttempts, '尝试次数过多，请稍后再试', 429)
        if (!ticket || !equals(ticket.code, String(code).replace(/[-\s]/g, '').toUpperCase())) {
          attempts.push(now())
          throw new Problem(401, '登录码无效或已过期，请重新获取')
        }
        const { owner, bot } = ticket
        ticket = undefined
        attempts = []
        sessions.delete(sid)
        while (sessions.size >= options.maxSessions) sessions.delete(sessions.keys().next().value)
        const t = now()
        const session = { owner, bot, csrf: token(), started: t, last: t }
        const id = token()
        sessions.set(id, session)
        cookie(id)
        await audit(owner, '登录后台', '会话', true)
        return json(res, 200, state(session))
      }
      check(current, noAuth, 401)
      if (!post && path === '/api/session') return json(res, 200, state(current))
      if (post) {
        check(equals(req.headers['x-csrf-token'], current.csrf), '页面已过期，请刷新', 403)
        if (path === '/api/logout') {
          sessions.delete(sid)
          cookie('')
          await audit(current.owner, '退出后台', '会话', true)
          return json(res, 200, { ok: true })
        }
      }
      const data = post ? await readBody(req) : Object.fromEntries(searchParams)
      if (post && path === '/api/settings') res.setHeader('Connection', 'close')
      prune()
      check(running && sessions.get(sid) === current, noAuth, 401)
      current.last = now()
      const result = await request(req.method, path.slice(5), data, {
        owner: current.owner,
        bot: current.bot,
        sessions: sessions.size,
        keepUpdateResponse() {
          res.setHeader('Connection', 'close')
          updateResponse = res
          res.once('close', () => {
            if (updateResponse === res) updateResponse = undefined
          })
        }
      })
      // 成功接管端口后旧会话已失效。原连接只返回本次更新结果，不传递会话或其他后台数据。
      if (!running && updateResponse === res) {
        cookie('')
        return json(res, 200, { adminUpdate: 'updated' })
      }
      prune()
      // 监听切换或收紧会话规则后，发起保存的会话可能已经被撤销。只回报保存结果。
      if (post && path === '/api/settings' && result?.panel && sessions.get(sid) !== current) {
        cookie('')
        return json(res, 200, { ...result, reauthenticate: true })
      }
      check(sessions.get(sid) === current, noAuth, 401)
      expires(current)
      return json(res, 200, result ?? { ok: true })
    } catch (error) {
      if (res.writableEnded || res.destroyed) return
      if (!(error instanceof Problem)) {
        const route = /^\/api\/[a-z]+(?=\?|$)/.exec(req.url)?.[0] || '未知路径'
        const type = ['TypeError', 'RangeError', 'SyntaxError'].includes(error?.name) ? error.name : 'Error'
        log('后台请求处理失败 ' + req.method + ' ' + route + '（' + type + '）')
      }
      json(res, error instanceof Problem ? error.status : 500, {
        ...(!running && updateResponse === res && { adminUpdate: 'failed' }),
        error: error instanceof Problem ? error.message : '操作失败，请检查主插件与 DLC 的运行状态'
      })
    }
  }, log)
  async function configure(input, persist) {
    check(running && !changing, '后台正在更新，请稍后再试', 409)
    const next = panelOptions({ ...options, ...input })
    const reconnect = ['ip', 'port', 'publicOrigin'].some(key => options[key] !== next[key])
    changing = true
    try {
      prune()
      await listener.switchTo(next, persist)
      if (reconnect) revoke()
      if (
        next.appendLoginCode !== options.appendLoginCode ||
        next.loginCodeMinutes !== options.loginCodeMinutes
      )
        ticket = undefined
      options = next
      prune()
      return reconnect
    } finally {
      changing = false
    }
  }
  return {
    issue,
    revoke,
    configure,
    matches(config) {
      try {
        return running && !changing && isDeepStrictEqual(options, panelOptions(config))
      } catch {
        return false
      }
    },
    get count() {
      prune()
      return sessions.size
    },
    async start() {
      options.port = await listener.switchTo(options)
      running = true
      return panelURL({ ...options, publicOrigin: '' })
    },
    async close() {
      running = false
      revoke()
      await listener.close(updateResponse)
    }
  }
}
