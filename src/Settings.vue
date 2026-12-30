<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  Search,
  Save,
  Undo2,
  KeyRound,
  Trash2,
  ShieldCheck,
  SlidersHorizontal,
  Bell,
  Clapperboard,
  MessageSquareText,
  MonitorCog,
  Puzzle
} from '@lucide/vue'
import { ask, change, session, busy, data, dirty, params, tell } from './state.js'
const icons = {
  steam: KeyRound,
  other: SlidersHorizontal,
  push: Bell,
  gif: Clapperboard,
  tips: MessageSquareText
}
const section = ref(params.section || 'other')
const menu = ref()
function revealSection() {
  const list = menu.value
  const selected = list?.querySelector('[aria-pressed="true"]')
  if (!selected || list.scrollWidth <= list.clientWidth) return
  const left = selected.getBoundingClientRect().left - list.getBoundingClientRect().left
  list.scrollLeft += left - (list.clientWidth - selected.offsetWidth) / 2
}
onMounted(() => {
  revealSection()
  window.addEventListener('resize', revealSection)
})
onUnmounted(() => window.removeEventListener('resize', revealSection))
watch(section, revealSection, { flush: 'post' })
const draft = ref({})
const initial = ref({})
const search = ref('')
const group = computed(() => data.value?.find(s => s.file === section.value) || data.value?.[0])
const visible = computed(() =>
  group.value.fields.filter(f =>
    [f.title, f.desc, f.key].join(' ').toLowerCase().includes(search.value.toLowerCase())
  )
)
const changes = computed(() =>
  Object.keys(draft.value).filter(
    key => JSON.stringify(draft.value[key]) !== JSON.stringify(initial.value[key])
  )
)
function display(field, value) {
  if (field.key === 'apiKey') return { keep: Array.from({ length: field.configured }, (_, i) => i), add: '' }
  if (field.sensitive) return null
  if (field.type === 'string') return String(value ?? '')
  if (['array', 'object'].includes(field.type))
    return group.value.dlc ? JSON.stringify(value, null, 2) : value.map(String).join(', ')
  return value
}
function reset() {
  if (!group.value) return
  const all = Object.fromEntries(group.value.fields.map(f => [f.key, display(f, f.value)]))
  initial.value = structuredClone(all)
  draft.value = all
  dirty.value = false
}
watch(group, reset, { immediate: true })
watch(
  changes,
  keys => {
    dirty.value = keys.length > 0
  },
  { flush: 'sync' }
)
async function select(file) {
  if (section.value === file) return
  if (
    dirty.value &&
    !(await ask('放弃这组修改？', '切换到其他设置前，请先保存需要保留的修改。', {
      danger: true,
      label: '放弃修改'
    }))
  )
    return
  section.value = file
  search.value = ''
  params.section = file
  history.replaceState(null, '', '#settings/' + file)
  window.scrollTo(0, 0)
}
async function save() {
  const edits = {}
  const fields = group.value.fields.filter(f => changes.value.includes(f.key))
  for (const field of fields) {
    let v = draft.value[field.key]
    if (field.key === 'apiKey') v = { keep: v.keep, add: v.add.split(/[\s,，]+/).filter(Boolean) }
    else if (field.sensitive && v === null) continue
    else if (field.type === 'number' && v === '') return tell(field.title + ' 需要填写数字', true)
    else if (group.value.panel && field.integer && (!Number.isInteger(v) || v < field.min || v > field.max)) {
      return tell(field.title + ' 需为 ' + field.min + '–' + field.max + ' 的整数', true)
    } else if (field.type === 'array' && !group.value.dlc) v = v.split(/[\s,，]+/).filter(Boolean)
    else if (['array', 'object'].includes(field.type)) {
      try {
        v = JSON.parse(v)
      } catch {
        return tell(field.title + ' 需要有效的 JSON', true)
      }
    }
    edits[field.key] = v
  }
  const reconnect = group.value.panel && fields.some(f => ['ip', 'port', 'publicOrigin'].includes(f.key))
  const warning = reconnect
    ? '更改入口后会退出全部会话。请重新私聊机器人发送 #steam后台，使用新地址登录。'
    : ''
  if (
    !(await ask(
      '保存 ' + fields.length + ' 项修改？',
      fields.map(f => f.title).join('、') + '。设置会写入 ' + group.value.file + '.yaml。' + warning,
      { label: reconnect ? '保存并重新登录' : '保存设置' }
    ))
  )
    return
  await change({ file: group.value.file, version: group.value.version, changes: edits }, '设置已保存')
}
</script>
<template>
  <div class="stack">
    <header class="page-head">
      <h1>插件设置</h1>
      <p v-if="session.demo">可切换分组、搜索配置项。演示中的设置仅供查看。</p>
      <p v-else>按配置文件分组保存。使用「恢复默认」调整单项，确认保存后才会写入文件。</p>
    </header>
    <div class="settings-grid">
      <aside ref="menu" class="surface settings-menu" aria-label="配置分组">
        <button v-for="s in data" :key="s.file" :aria-pressed="s.file === group.file" @click="select(s.file)">
          <component :is="s.panel ? MonitorCog : icons[s.file] || Puzzle" />
          {{ s.title }}
        </button>
      </aside>
      <section class="surface settings-form">
        <header class="between wrap">
          <div>
            <h2>{{ group.title }}</h2>
            <small class="muted">{{ group.file }}.yaml · {{ group.fields.length }} 项</small>
          </div>
          <label class="search-box">
            <Search />
            <input v-model.trim="search" type="search" placeholder="在这组中搜索" aria-label="搜索配置项" />
          </label>
        </header>
        <div v-if="group.file === 'steam'" class="callout row">
          <ShieldCheck />
          已保存的密钥和代理地址不会回传到网页。仅使用可信代理。
        </div>
        <div v-if="group.panel" class="callout row">
          <ShieldCheck />
          <span
            >默认仅允许本机访问。监听其他网卡前请限制访问来源，远程使用建议配置 HTTPS。更改
            IP、端口或外部地址会退出全部会话。</span
          >
        </div>
        <div v-if="!visible.length" class="empty">没有匹配的设置</div>
        <fieldset
          v-for="f in visible"
          :key="group.file + f.key"
          :disabled="session.demo"
          class="setting-line"
          :class="{
            edited: changes.includes(f.key),
            multiline: f.sensitive || ['array', 'object'].includes(f.type) || group.file === 'tips'
          }"
        >
          <div class="field-name">
            <div class="row wrap">
              <label :for="f.key">{{ f.title }}</label>
              <code v-if="f.title !== f.key">{{ f.key }}</code>
              <button
                v-if="!f.sensitive && JSON.stringify(draft[f.key]) !== JSON.stringify(display(f, f.def))"
                class="more"
                @click="draft[f.key] = display(f, f.def)"
              >
                恢复默认
              </button>
            </div>
            <p v-if="f.desc">{{ f.desc }}</p>
          </div>
          <div v-if="f.key === 'apiKey'" class="stack secret">
            <div class="row wrap">
              <span v-if="!draft[f.key].keep.length" class="muted">没有保留的密钥</span>
              <span v-for="(n, index) in draft[f.key].keep" :key="n" class="tag violet">
                密钥 {{ n + 1 }} · ••••••••
                <button :aria-label="'移除密钥 ' + (n + 1)" @click="draft[f.key].keep.splice(index, 1)">
                  <Trash2 />
                </button>
              </span>
            </div>
            <input
              :id="f.key"
              v-model.trim="draft[f.key].add"
              type="password"
              autocomplete="new-password"
              placeholder="粘贴新 Key，多个用逗号分隔"
            />
          </div>
          <div v-else-if="f.sensitive" class="row">
            <input
              :id="f.key"
              type="password"
              :value="draft[f.key] ?? ''"
              autocomplete="new-password"
              :placeholder="draft[f.key] === '' ? '将清空此项' : f.configured ? '已配置，留空不变' : '未配置'"
              @input="draft[f.key] = $event.target.value || null"
            />
            <button
              v-if="f.configured"
              class="btn sm"
              @click="draft[f.key] = draft[f.key] === '' ? null : ''"
            >
              {{ draft[f.key] === '' ? '保留' : '清除' }}
            </button>
          </div>
          <button
            v-else-if="f.type === 'boolean'"
            :id="f.key"
            class="switch"
            role="switch"
            :aria-checked="!!draft[f.key]"
            @click="draft[f.key] = !draft[f.key]"
          ></button>
          <select v-else-if="f.options" :id="f.key" v-model="draft[f.key]">
            <option v-for="o in f.options" :key="o.value" :value="o.value">{{ o.label }}</option>
          </select>
          <input
            v-else-if="f.type === 'number'"
            :id="f.key"
            v-model.number="draft[f.key]"
            type="number"
            :min="f.min"
            :max="f.max"
            :step="f.integer || !group.dlc ? 1 : 'any'"
          />
          <textarea
            v-else-if="['array', 'object'].includes(f.type) || group.file === 'tips'"
            :id="f.key"
            v-model="draft[f.key]"
            :rows="group.dlc ? 5 : 2"
            :placeholder="group.dlc ? '输入 JSON' : '多个 ID 用逗号或空格分隔'"
          ></textarea>
          <input
            v-else
            :id="f.key"
            v-model="draft[f.key]"
            :placeholder="group.panel && f.key === 'publicOrigin' ? 'https://panel.example.com' : undefined"
          />
        </fieldset>
        <div class="save-bar between wrap" :class="{ readonly: session.demo }">
          <span v-if="session.demo" class="sub">当前为只读演示</span>
          <span v-else class="sub">{{
            changes.length ? changes.length + ' 项待保存' : '没有待保存的修改'
          }}</span>
          <div class="row">
            <button class="btn" :disabled="busy || !dirty" @click="reset">
              <Undo2 />
              撤销
            </button>
            <button class="btn primary" :disabled="busy || !dirty" @click="save">
              <Save />
              保存设置
            </button>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>
