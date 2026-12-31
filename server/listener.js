import { createServer } from 'node:http'
import { isIP } from 'node:net'
import { settings } from '../settings.js'
import { check, Problem } from './errors.js'

export function publicAddress(value) {
  if (value === '') return ''
  const url = typeof value === 'string' && URL.parse(value)
  check(
    url &&
      /^https:\/\/[^/?#\\\s@]+\/?$/i.test(value) &&
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      url.pathname === '/' &&
      !url.search &&
      !url.hash,
    '后台外部地址需要填写 HTTPS 站点根地址'
  )
  return url.origin
}

const hostName = ip => (isIP(ip) === 6 ? '[' + ip + ']' : ip)
const localAddress = (ip, port) => 'http://' + hostName(ip) + ':' + port

export function panelOptions(input, allowEphemeral = false) {
  const options = {}
  for (const [key, field] of Object.entries(settings)) {
    const value = input[key] === undefined ? field.def : input[key]
    if (field.integer) {
      const ephemeral = key === 'port' && allowEphemeral && value === 0
      check(
        ephemeral || (Number.isInteger(value) && value >= field.min && value <= field.max),
        field.key + '需为 ' + field.min + '–' + field.max + ' 的整数'
      )
    } else {
      check(typeof value === typeof field.def, '请检查「' + field.key + '」')
    }
    options[key] = value
  }
  check(isIP(options.ip) && !options.ip.includes('%'), '后台监听 IP 需填写本机 IPv4 或 IPv6 地址')
  if (isIP(options.ip) === 6) options.ip = new URL('http://' + hostName(options.ip)).hostname.slice(1, -1)
  options.publicOrigin = publicAddress(options.publicOrigin)
  return options
}

// 通配地址只用来监听，不能直接作为浏览器的访问地址。
export function panelURL({ ip, port, publicOrigin }) {
  if (publicOrigin) return publicOrigin
  return localAddress(ip === '0.0.0.0' ? '127.0.0.1' : ip === '::' ? '::1' : ip, port)
}

// 即使监听所有网卡也只接受实际连接到的本机 IP，不能直接信任浏览器传来的 Host。
export function requestOrigin(req, publicOrigin) {
  const host = req.headers.host?.toLowerCase()
  if (publicOrigin && host === new URL(publicOrigin).host) return publicOrigin
  const { localAddress: ip, localPort } = req.socket
  const loopback = ip === '::1' || ip.startsWith('127.')
  const direct = localAddress(ip, localPort)
  const address = 'http://' + host
  check(
    (!publicOrigin || loopback) && (address === direct || (loopback && host === 'localhost:' + localPort)),
    '请使用后台配置的地址',
    403
  )
  return address
}

export function createListener(handle, log) {
  let active
  let closed = false
  function bind({ ip, port }) {
    return new Promise((resolve, reject) => {
      const server = createServer(
        { requestTimeout: 15000, headersTimeout: 10000, keepAliveTimeout: 5000, maxHeaderSize: 8192 },
        (req, res) => {
          if (closed || active !== server) return res.writeHead(503, { Connection: 'close' }).end()
          // close() 不会终止正在保存配置的连接，响应结束后也不要让它继续接收旧入口的请求。
          res.once('finish', () => {
            if (active !== server || !server.listening) req.socket.end()
          })
          return handle(req, res)
        }
      )
      server.maxConnections = 48
      const fail = error =>
        reject(
          new Problem(
            409,
            '无法监听 ' + hostName(ip) + ':' + port + '（' + error.code + '），请检查本机 IP 和端口占用'
          )
        )
      server.once('error', fail)
      server.listen({ host: ip, port, ipv6Only: isIP(ip) === 6 }, () => {
        server.off('error', fail)
        server.on('error', error => log('后台监听错误 ' + error.code))
        resolve(server)
      })
    })
  }

  async function switchTo(next, persist) {
    check(!closed, '后台已停用', 503)
    const prior = active
    const address = prior?.address()
    if (address?.address === next.ip && address.port === next.port) {
      await persist?.()
      return address.port
    }
    // 同端口切换网卡时先释放监听，保留处理保存请求的连接。其他端口可先行绑定。
    const samePort = address?.port === next.port
    if (samePort) prior.close()
    let candidate
    try {
      candidate = await bind(next)
      check(!closed, '后台已停用', 503)
      await persist?.()
      check(!closed, '后台已停用', 503)
      active = candidate
      if (prior?.listening) prior.close()
      return candidate.address().port
    } catch (error) {
      candidate?.close()
      if (samePort && !closed) active = await bind({ ip: address.address, port: address.port })
      throw error
    }
  }
  async function close(updateResponse) {
    closed = true
    if (!active?.listening) return
    // 自更新需要先释放端口，让新版（或回退的旧版）启动。不能等待正在执行更新的请求结束。
    if (updateResponse && !updateResponse.destroyed && !updateResponse.writableEnded) {
      const server = active
      server.close()
      const timer = setTimeout(() => server.closeAllConnections(), 60000)
      timer.unref()
      updateResponse.once('close', () => {
        clearTimeout(timer)
        server.closeAllConnections()
      })
      return
    }
    await new Promise(resolve => {
      active.close(resolve)
      active.closeAllConnections()
    })
  }
  return { switchTo, close }
}
