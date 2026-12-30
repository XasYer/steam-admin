import { bounded } from './errors.js'

const hour = 3600000
const bucket = () => Math.floor(Date.now() / hour) * hour
export async function createMonitor(ctx) {
  const { db } = ctx
  const logs = '"' + db.table('actions') + '"'
  const series = '"' + db.table('hourly') + '"'
  await db.migrate(1, async tx => {
    await tx.run(`CREATE TABLE IF NOT EXISTS ${logs} (
      id INTEGER PRIMARY KEY, time INTEGER NOT NULL, owner TEXT NOT NULL, action TEXT NOT NULL,
      target TEXT NOT NULL, ok INTEGER NOT NULL)`)
    await tx.run(`CREATE TABLE IF NOT EXISTS ${series} (
      time INTEGER PRIMARY KEY, calls INTEGER NOT NULL DEFAULT 0, sent INTEGER NOT NULL DEFAULT 0)`)
  })
  // Record only safe labels and identifiers. Never store request bodies, URLs or exception text.
  const warn = () => ctx.logger.warn('后台统计写入失败，请检查数据库')
  async function audit(owner, action, target, ok) {
    try {
      const t = Date.now()
      await db.transaction(async tx => {
        await tx.run(`INSERT INTO ${logs} (time, owner, action, target, ok) VALUES (?, ?, ?, ?, ?)`, [
          t,
          String(owner),
          action,
          target,
          Number(ok)
        ])
        await tx.run(`DELETE FROM ${logs} WHERE time < ? OR id <= (SELECT MAX(id) - 500 FROM ${logs})`, [
          t - 720 * hour
        ])
      })
    } catch {
      warn()
    }
  }

  async function history({ q = '', page, outcome, limit }) {
    const size = bounded(limit, 1, 50, 15)
    const p = bounded(page, 1, 1000000, 1)
    const where = `WHERE time >= ? AND instr(owner || ' ' || action || ' ' || target, ?) > 0 AND (? = -1 OR ok = ?)`
    const ok = outcome === 'success' ? 1 : outcome === 'fail' ? 0 : -1
    const args = [Date.now() - 720 * hour, q.trim().slice(0, 80), ok, ok]
    const { total } = await db.get(`SELECT COUNT(*) AS total FROM ${logs} ${where}`, args)
    const rows = await db.all(`SELECT * FROM ${logs} ${where} ORDER BY id DESC LIMIT ? OFFSET ?`, [
      ...args,
      size,
      (p - 1) * size
    ])
    return { rows, total, page: p, size }
  }

  // Service hooks never await I/O. Flush counters once per minute, before a chart read and on shutdown.
  const pending = new Map()
  function count(field, n = 1, t = bucket()) {
    const point = pending.get(t) || { calls: 0, sent: 0 }
    point[field] += n
    pending.set(t, point)
  }
  let writing = Promise.resolve()
  function flush() {
    writing = writing.then(async () => {
      if (!pending.size) return
      const items = [...pending]
      pending.clear()
      try {
        await db.transaction(async tx => {
          for (const [t, point] of items) {
            await tx.run(
              `INSERT INTO ${series} (time, calls, sent) VALUES (?, ?, ?)
              ON CONFLICT(time) DO UPDATE SET calls = calls + excluded.calls, sent = sent + excluded.sent`,
              [t, point.calls, point.sent]
            )
          }
          await tx.run(`DELETE FROM ${series} WHERE time < ?`, [bucket() - 168 * hour])
        })
      } catch {
        for (const [t, point] of items) {
          if (t < bucket() - 168 * hour) continue
          count('calls', point.calls, t)
          count('sent', point.sent, t)
        }
        warn()
      }
    })
    return writing
  }

  async function activity() {
    await flush()
    const start = bucket() - 23 * hour
    const rows = await db.all(`SELECT time, calls, sent FROM ${series} WHERE time >= ? ORDER BY time`, [
      start
    ])
    const points = new Map(rows.map(row => [row.time, row]))
    return Array.from({ length: 24 }, (_, i) => {
      const time = start + i * hour
      return points.get(time) || { time, calls: 0, sent: 0 }
    })
  }
  ctx.after('db.apiUsage.record', () => {
    count('calls')
  })
  ctx.after('push.sendCard', success => {
    if (success) count('sent')
  })
  const timer = setInterval(flush, 60000)
  timer.unref()
  ctx.signal.addEventListener('abort', () => clearInterval(timer), { once: true })
  return { audit, activity, history, flush }
}
