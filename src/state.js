import { ref, shallowRef, reactive, computed } from 'vue'
import { request } from '@admin/request'
import {
  LayoutDashboard,
  Users,
  Bell,
  CalendarClock,
  ChartNoAxesCombined,
  Activity,
  SlidersHorizontal,
  Puzzle,
  Boxes,
  FlaskConical,
  ScrollText
} from '@lucide/vue'

export const nav = [
  ['overview', '运行概览', LayoutDashboard, '工作台'],
  ['users', '用户绑定', Users],
  ['subscriptions', '推送订阅', Bell],
  ['tasks', '定时任务', CalendarClock],
  ['stats', '群组统计', ChartNoAxesCombined, '数据分析'],
  ['usage', 'API 用量', Activity],
  ['settings', '插件设置', SlidersHorizontal, '系统管理'],
  ['dlcs', 'DLC 管理', Puzzle],
  ['services', '服务管理', Boxes],
  ['diagnostics', '调试工具', FlaskConical],
  ['history', '操作记录', ScrollText]
]
export const session = shallowRef()
export const loginCode = ref('')
export const moved = ref(false)
export const adminUpdate = ref('')
export const booting = ref(true)
export const toast = ref()
export const toastTarget = shallowRef(document.body)
export const busy = ref(false)
export const loading = ref(false)
export const dirty = ref(false)
export const error = ref('')
export const current = ref('overview')
export const active = computed(() => nav.find(item => item[0] === current.value))
export const data = shallowRef()
export const params = reactive({})
export const modal = ref()
export const docsURL = 'https://xasyer.github.io/steam-plugin/'
export const fmt = n => Number(n || 0).toLocaleString('zh-CN')
export const date = t =>
  t
    ? new Date(t).toLocaleString('zh-CN', {
        hour12: false,
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      })
    : '—'
export const hours = seconds => Math.round((seconds || 0) / 360) / 10 + ' h'
export const duration = seconds => {
  if (seconds < 60) return seconds + ' 秒'
  const days = Math.floor(seconds / 86400)
  return (
    (days ? days + ' 天 ' : '') +
    Math.floor((seconds % 86400) / 3600) +
    ' 小时 ' +
    Math.floor((seconds % 3600) / 60) +
    ' 分'
  )
}
let toastTimer
let lockTimer
let lockedAt = 0
let requestId = 0
export function tell(text, bad = false) {
  clearTimeout(toastTimer)
  toastTarget.value = (bad && document.querySelector('dialog[open]')) || document.body
  toast.value = { text, bad }
  toastTimer = setTimeout(
    () => {
      toast.value = null
    },
    bad ? 6500 : 3100
  )
}
export async function copy(text) {
  try {
    await navigator.clipboard.writeText(text)
    tell('已复制')
  } catch {
    tell('无法访问剪贴板，请手动复制', true)
  }
}
export function ask(title, text, options = {}) {
  return new Promise(resolve => {
    modal.value = { title, text, resolve, ...options }
  })
}
export function answer(ok) {
  modal.value?.resolve(ok)
  modal.value = null
}
function clear() {
  clearTimeout(lockTimer)
  lockedAt = 0
  requestId++
  dirty.value = busy.value = loading.value = false
  session.value = data.value = null
  loginCode.value = ''
  answer(false)
  document.querySelectorAll('dialog[open]').forEach(el => el.close())
  document.title = '登录 · Steam Plugin'
}
function lock() {
  if (!session.value) return
  clear()
  tell('会话已过期，请重新登录', true)
}
export async function api(path, body) {
  if (session.value?.demo && body !== undefined) throw new Error('只读演示使用模拟数据，无法执行此操作')
  const response = await request(path, body, { csrf: session.value?.csrf })
  const result = await response.json().catch(() => ({}))
  if (path === 'dlcs' && ['updated', 'failed'].includes(result.adminUpdate)) {
    // 旧会话已失效。只带上结果标记，重新读取接管端口的版本及其静态文件。
    clear()
    history.replaceState({ adminUpdate: result.adminUpdate }, '', location.href)
    location.reload()
    return
  }
  if (response.status === 401 && session.value) {
    clear()
    tell('会话已失效，请重新登录', true)
  }
  if (!response.ok) throw new Error(result.error || '请求失败，请稍后重试')
  if (response.headers.has('X-Session-Remaining')) {
    const ms = Number(response.headers.get('X-Session-Remaining'))
    clearTimeout(lockTimer)
    lockedAt = Date.now() + ms
    lockTimer = setTimeout(lock, ms)
  }
  return result
}
export async function login(code) {
  session.value = await api('login', { code })
  adminUpdate.value = ''
  loginCode.value = ''
  await route()
}
export async function logout() {
  if (
    !(await ask('退出当前会话？', '再进入管理后台需要重新获取登录码。未保存的设置会丢失。', {
      label: '退出登录'
    }))
  )
    return
  try {
    await api('logout', {})
  } catch (err) {
    tell(err.message, true)
    return
  }
  clear()
}
export async function load(query = {}) {
  const id = ++requestId
  const page = current.value
  loading.value = true
  error.value = ''
  Object.assign(params, query)
  try {
    const result = await api(page + '?' + new URLSearchParams(params))
    if (id === requestId) data.value = result
  } catch (err) {
    if (id === requestId) error.value = err.message
  } finally {
    if (id === requestId) loading.value = false
  }
}
export async function change(payload, message = '修改已生效', reload = true) {
  if (busy.value) return
  busy.value = true
  const page = current.value
  try {
    const result = await api(page, payload)
    if (!session.value) return
    if (result.reauthenticate) {
      clear()
      moved.value = result.reconnect
      if (!moved.value) tell('设置已保存。当前会话已按新规则退出，请重新登录。')
      return result
    }
    tell(result.message || (result.restart ? '设置已保存，部分选项需重启后生效' : message))
    if (current.value === page) {
      dirty.value = false
      if (reload) await load()
    }
    return result
  } catch (err) {
    tell(err.message, true)
  } finally {
    busy.value = false
  }
}
export function go(page, arg = '') {
  if (busy.value) return tell('正在保存，请稍候')
  const hash = '#' + page + (arg ? '/' + encodeURIComponent(arg) : '')
  if (hash !== location.hash) location.hash = hash
}
let last = ''
// 链接只负责填表。先移除片段，避免刷新、分享或返回时再次显示口令。
function takeLoginCode() {
  if (!location.hash.startsWith('#code=')) return
  const code = location.hash.slice(6)
  history.replaceState(null, '', location.pathname)
  if (import.meta.env.MODE !== 'pages' && !session.value && /^[A-F0-9]{4}(?:-[A-F0-9]{4}){2}$/i.test(code)) {
    loginCode.value = code
  }
}
export async function route() {
  takeLoginCode()
  if (!session.value) return
  if (
    busy.value ||
    (dirty.value &&
      !(await ask('有尚未保存的设置', '离开这页会丢失本次修改。', { label: '放弃修改', danger: true })))
  ) {
    history.replaceState(null, '', last || '#overview')
    return
  }
  dirty.value = false
  last = location.hash
  const [name, arg] = last.slice(1).split('/')
  current.value = nav.some(n => n[0] === name) ? name : 'overview'
  document.title = active.value[1] + (session.value.demo ? ' · 只读演示' : '') + ' · Steam Plugin'
  data.value = undefined
  for (const key of Object.keys(params)) delete params[key]
  if (arg && /^[\w.-]+$/.test(arg)) {
    if (name === 'settings') params.section = arg
    if (name === 'subscriptions') params.q = arg
    if (name === 'diagnostics') params.test = arg
  }
  window.scrollTo(0, 0)
  await load()
}

export async function boot() {
  if (history.state?.adminUpdate) {
    adminUpdate.value = history.state.adminUpdate
    history.replaceState(null, '', location.href)
  }
  takeLoginCode()
  window.addEventListener('hashchange', route)
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden || !session.value || session.value.demo) return
    if (lockedAt && Date.now() >= lockedAt) return lock()
    // A private-chat revocation must also lock a tab that was in the background.
    try {
      const state = await api('session')
      if (session.value && state.csrf !== session.value.csrf) lock()
    } catch {
      if (session.value) lock()
    }
  })
  window.addEventListener('beforeunload', e => {
    if (dirty.value) {
      e.preventDefault()
      e.returnValue = true
    }
  })
  try {
    session.value = await api('session')
    loginCode.value = ''
    await route()
  } catch (err) {
    if (!/登录已过期/.test(err.message)) tell(err.message, true)
  } finally {
    booting.value = false
  }
}
