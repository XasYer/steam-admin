import { createHmac, randomBytes } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { check, Problem } from './errors.js'

const schedules = new Set(['time', 'priceChangeTime', 'userInventoryTime', 'userWishlistTime'])
const deny = new Set(['__proto__', 'constructor', 'prototype', 'enabled'])
const hidden = /apiKey|secret|password|passwd|credential|privateKey|proxy|token|cookie/i
const secret = randomBytes(32)
const revision = data => createHmac('sha256', secret).update(JSON.stringify(data)).digest('base64url')
const filtered = (key, value) =>
  hidden.test(key) ||
  (value && typeof value === 'object' && Object.entries(value).some(([sub, val]) => filtered(sub, val)))

export function configEditor({ Config, setting, id, validateCron, savePanel }) {
  function sections() {
    const list = Object.entries(setting.cfgSchema).filter(
      ([file, group]) => ['steam', 'other', 'gif', 'push'].includes(file) || group.dlc
    )
    const tips = Config.getdefSet('tips')
    if (tips)
      list.push([
        'tips',
        {
          title: '提示语',
          cfg: Object.fromEntries(
            Object.entries(tips)
              .filter(([, value]) => typeof value === 'string')
              .map(([key, def]) => [key, { type: 'string', title: key, def }])
          )
        }
      ])
    return list
      .map(([file, group]) => {
        const source = group.dlc ? Config.getDlcConfig(file.slice(4)) : Config.getDefOrConfig(file)
        const defaults = Config.getdefSet(file) || {}
        const fields = Object.entries(group.cfg)
          .filter(([key]) => !deny.has(key))
          .map(([key, item]) => {
            const { type, title, desc, min, max, integer, options } = item
            const value = source[key] ?? item.def
            const sensitive = !!(item.sensitive || filtered(key, value) || filtered(key, item.def))
            const field = { key, type, title, desc, min, max, integer, sensitive }
            if (sensitive) {
              field.configured = Array.isArray(value) ? value.length : Number(!!value)
            } else {
              field.def = defaults[key] ?? item.def
              field.value = value
              field.options = options?.map(option =>
                typeof option === 'object' ? option : { label: String(option), value: option }
              )
            }
            return field
          })
        return {
          file,
          title: group.title,
          dlc: !!group.dlc,
          fields,
          version: revision(source),
          source,
          group
        }
      })
      .filter(s => s.fields.length)
  }
  function read() {
    return sections().map(({ file, title, dlc, fields, version }) => ({
      file,
      title,
      dlc,
      fields,
      version,
      panel: file === 'dlc_' + id
    }))
  }
  function parse(section, field, value) {
    const { file, source, group } = section
    const { key, type, title, min, max, options } = field
    const invalid = '请检查「' + title + '」的格式和取值范围'
    if (group.dlc) {
      const result = setting.parseDlcValue(group.cfg[key], value)
      check(result !== undefined, invalid)
      return result
    }
    if (key === 'apiKey') {
      check(value && Array.isArray(value.keep) && Array.isArray(value.add), invalid)
      const old = Array.isArray(source.apiKey) ? source.apiKey : []
      check(
        value.keep.every(n => Number.isInteger(n) && n >= 0 && n < old.length),
        invalid
      )
      check(
        value.add.every(v => typeof v === 'string' && /^[a-fA-F0-9]{32}$/.test(v)),
        '每个 Steam Web API Key 需要 32 位十六进制字符'
      )
      return [...new Set([...value.keep.map(n => old[n]), ...value.add])]
    }
    if (type === 'array') {
      check(
        Array.isArray(value) && value.every(v => typeof v === 'string' && /^[\w.-]{1,64}$/.test(v)),
        invalid
      )
      return [...new Set(value)]
    }
    if (type === 'boolean') check(typeof value === 'boolean', invalid)
    if (type === 'number') {
      check(Number.isSafeInteger(value) && !(value < min || value > max), invalid)
      if (key === 'timeout') check(value > 0, invalid)
    }
    if (options)
      check(
        options.some(o => o.value === value),
        invalid
      )
    if (type === 'string') {
      check(typeof value === 'string' && value.length <= 4096, invalid)
      if (file === 'tips') return value
      value = value.trim()
      if (key === 'countryCode') {
        check(/^[a-zA-Z]{2}$/.test(value), '地区代码应为两个英文字母')
        value = value.toUpperCase()
      }
      if (schedules.has(key)) {
        check(value && value.length <= 100, invalid)
        if (!Number.isNaN(Number(value))) {
          check(
            Number(value) === 0 || (Number(value) * 60000 >= 1 && Number(value) * 60000 <= 2147483647),
            invalid
          )
        } else check(validateCron(value), '请填写有效的 Cron 表达式或分钟数')
      }
    }
    return value
  }
  async function save({ file, version, changes }) {
    const section = sections().find(s => s.file === file)
    check(section, '配置组已变更，请刷新', 409)
    check(section.version === version, '这组设置已在其他地方修改，请刷新后重试', 409)
    check(changes && typeof changes === 'object' && !Array.isArray(changes), '没有可保存的修改')
    const updates = []
    for (const [key, input] of Object.entries(changes)) {
      const field = section.fields.find(f => f.key === key)
      check(field, '未知配置项')
      const value = parse(section, field, input)
      if (!isDeepStrictEqual(value, section.source[key])) updates.push([key, value])
    }
    const persist = () => write(file, section.source, updates)
    let reconnect = false
    if (file === 'dlc_' + id && updates.length)
      reconnect = await savePanel(Object.fromEntries(updates), persist)
    else await persist()
    return {
      count: updates.length,
      reconnect,
      panel: file === 'dlc_' + id,
      restart: updates.some(([key]) => ['priority', 'requireHashTag', 'watchFile'].includes(key))
    }
  }
  async function write(file, previous, updates) {
    const applied = []
    try {
      for (const [key, value] of updates) {
        applied.push(key)
        const error = await Config.modify(file, key, value)
        if (error instanceof Error) throw error
      }
    } catch {
      let failed = false
      for (const key of applied.reverse()) {
        try {
          if ((await Config.modify(file, key, previous[key])) instanceof Error) failed = true
        } catch {
          failed = true
        }
      }
      throw new Problem(500, failed ? '保存失败，请检查配置文件和 DLC 状态' : '配置未生效，已还原本次修改')
    }
  }
  return { read, save }
}
