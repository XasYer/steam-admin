<script setup>
import { computed, ref, shallowRef, watch } from 'vue'
import { Cable, Check, Database, LoaderCircle, Play, RotateCcw, Search, ShieldCheck } from '@lucide/vue'
import { api, busy, data, go, params, session } from './state.js'
import DiagnosticResult from './DiagnosticResult.vue'

const sqlMode = params.test === 'database'
const demo = session.value.demo
const query = ref('')
const selected = ref('')
const values = ref({})
const preset = ref('check')
const sql = ref('')
const result = shallowRef()
const failure = ref('')
const database = computed(() => data.value.database)
const matches = computed(() => {
  const text = query.value.trim().toLowerCase()
  return data.value.methods.filter((m) => (m.title + ' ' + m.id).toLowerCase().includes(text))
})
const method = computed(() => matches.value.find((m) => m.id === selected.value) ?? matches.value[0])
const template = computed(() => database.value.queries.find((q) => q.id === preset.value))
const custom = computed(() => !demo && database.value.custom)
const output = computed(() => {
  if (!demo) return result.value
  if (sqlMode) return data.value.presets[preset.value]
  const sample = data.value.samples[method.value?.id]
  return sample === undefined ? null : { result: sample }
})
function clear() {
  result.value = null
  failure.value = ''
}
function reset() {
  clear()
  if (sqlMode) sql.value = template.value.sql
  else
    values.value = Object.fromEntries(
      (method.value?.params ?? []).map((key) => [key, data.value.fields[key].value])
    )
}
watch(sqlMode ? template : method, reset, { immediate: true })
watch([values, sql], clear, { deep: true })

async function run() {
  if (busy.value || demo || (sqlMode ? !sql.value.trim() : !method.value)) return
  const body = sqlMode
    ? {
        action: 'database',
        ...(sql.value === template.value.sql ? { preset: preset.value } : { sql: sql.value })
      }
    : { action: 'api', method: method.value.id, params: values.value }
  busy.value = true
  clear()
  try {
    result.value = await api('diagnostics', body)
  } catch (error) {
    failure.value = error.message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="stack diagnostics">
    <header class="page-head between wrap">
      <div>
        <h1>调试工具</h1>
        <p v-if="demo">可切换接口和查询模板查看示例。演示不连接 Steam 或数据库。</p>
        <p v-else-if="sqlMode">查询主插件的业务数据。使用只读连接，不开放凭据、缓存和扩展私有表。</p>
        <p v-else>使用主插件的密钥和网络设置请求 Steam。实际请求计入 API 用量，并共用限流额度。</p>
      </div>
      <div class="modes row" aria-label="测试类型">
        <button class="row" :disabled="busy" :aria-pressed="!sqlMode" @click="go('diagnostics')">
          <Cable /> API 测试
        </button>
        <button class="row" :disabled="busy" :aria-pressed="sqlMode" @click="go('diagnostics', 'database')">
          <Database />数据库测试
        </button>
      </div>
    </header>
    <div class="test-grid">
      <form class="surface block stack controls" @submit.prevent="run">
        <template v-if="!sqlMode">
          <div class="between">
            <h2>选择接口</h2>
            <span class="muted">{{ matches.length }} 个接口</span>
          </div>
          <label class="search-box">
            <Search />
            <input
              v-model="query"
              type="search"
              @keydown.enter.prevent
              :disabled="busy"
              placeholder="搜索功能或接口名"
              aria-label="搜索接口"
            />
          </label>
          <div class="methods" role="group" aria-label="公开接口">
            <button
              v-for="item in matches"
              :key="item.id"
              type="button"
              :aria-pressed="method?.id === item.id"
              :disabled="busy"
              @click="selected = item.id"
            >
              <span class="between"
                ><b>{{ item.title }}</b
                ><Check v-if="method?.id === item.id"
              /></span>
              <code>{{ item.id }}</code>
            </button>
            <p v-if="!matches.length" class="empty">没有匹配的接口</p>
          </div>
          <template v-if="method">
            <div class="between params-title">
              <h2>请求参数</h2>
              <button
                v-if="!demo && method.params.length"
                :disabled="busy"
                type="button"
                class="btn sm text"
                @click="reset"
              >
                <RotateCcw /> 重置
              </button>
            </div>
            <p v-if="!method.params.length" class="sub">此接口无需参数。</p>
            <fieldset v-else :disabled="busy || demo" class="stack">
              <div v-for="key in method.params" :key="key" class="field stack">
                <label :for="'param-' + key" class="between wrap">
                  <b>{{ data.fields[key].label }}</b><code class="muted">{{ key }}</code>
                </label>
                <div v-if="data.fields[key].type === 'options'" class="row wrap options">
                  <label v-for="(title, name) in data.options" :key="name" class="row">
                    <input type="checkbox" v-model="values[key]" :value="name" />{{ title }}
                  </label>
                </div>
                <select
                  v-else-if="data.fields[key].type === 'boolean'"
                  :id="'param-' + key"
                  v-model="values[key]"
                >
                  <option :value="false">否</option>
                  <option :value="true">是</option>
                </select>
                <textarea
                  v-else-if="['steamids', 'appids', 'tagids'].includes(key)"
                  rows="2"
                  v-model="values[key]"
                  :id="'param-' + key"
                  required
                  maxlength="2500"
                  spellcheck="false"
                />
                <input
                  v-else
                  v-model="values[key]"
                  :id="'param-' + key"
                  :type="data.fields[key].type || 'text'"
                  :min="data.fields[key].min"
                  :max="data.fields[key].max"
                  :maxlength="key === 'keyword' ? 80 : 32"
                  :required="!['countryCode', 'startDate'].includes(key)"
                  autocomplete="off"
                  spellcheck="false"
                />
                <span v-if="data.fields[key].hint" class="sub">{{ data.fields[key].hint }}</span>
              </div>
            </fieldset>
          </template>
        </template>
        <template v-else>
          <div class="between">
            <h2><label for="preset">查询模板</label></h2>
            <span class="tag green"><ShieldCheck />仅限读取</span>
          </div>
          <select id="preset" v-model="preset" :disabled="busy">
            <option v-for="item in database.queries" :key="item.id" :value="item.id">
              {{ item.title }}{{ database.schema[item.id] ? ' · ' + item.id : '' }}
            </option>
          </select>
          <div class="between params-title">
            <h2><label for="sql">SQL 查询</label></h2>
            <button v-if="custom" type="button" class="btn sm text" :disabled="busy" @click="reset">
              <RotateCcw /> 重置
            </button>
          </div>
          <textarea
            id="sql"
            v-model="sql"
            class="mono"
            :readonly="!custom"
            :disabled="busy"
            rows="7"
            spellcheck="false"
            autocomplete="off"
            maxlength="4096"
            required
            @keydown.ctrl.enter.prevent="run"
            @keydown.meta.enter.prevent="run"
          />
          <p class="sub" v-if="custom">
            支持一条 SELECT 或 WITH 查询，最多 {{ database.rowLimit }} 行，限时 3 秒。按
            <kbd>Ctrl + Enter</kbd> 执行。
          </p>
          <p class="sub" v-else-if="!demo">当前 Node.js 缺少 SQLite 授权功能，仅支持预设查询。</p>
        </template>
        <button
          type="submit"
          class="btn primary"
          :disabled="busy || demo || (sqlMode ? !sql.trim() : !method)"
        >
          <LoaderCircle v-if="busy" class="spin" /><Play v-else />
          {{ demo ? '只读演示' : busy ? '执行中…' : sqlMode ? '执行查询' : '发送请求' }}
        </button>
        <details v-if="sqlMode" class="schema">
          <summary>可用表与字段 · {{ Object.keys(database.schema).length }} 张表</summary>
          <div v-for="(columns, table) in database.schema" :key="table">
            <b>{{ table }}</b><code>{{ columns.join(', ') }}</code>
          </div>
        </details>
      </form>
      <DiagnosticResult
        :output="output"
        :failure="failure"
        :database="sqlMode"
        :subject="sqlMode ? (sql === template.sql ? template.title : '自定义查询') : method?.id"
        @clear="clear"
      />
    </div>
  </div>
</template>

<style scoped>
.modes {
  gap: 3px;
  padding: 4px;
  background: #eeeee9;
  border-radius: 13px;
}
.modes button {
  color: var(--sub);
  border-radius: 10px;
  padding: 8px 14px;
  white-space: nowrap;
  font-weight: 600;
}
.modes button[aria-pressed='true'] {
  color: var(--ink);
  box-shadow: 0 1px 4px #302e2114;
  background: white;
}
.test-grid {
  display: grid;
  grid-template-columns: clamp(330px, 34%, 420px) minmax(0, 1fr);
  gap: 18px;
  align-items: start;
}
.controls {
  gap: 14px;
}
.controls select {
  width: 100%;
  max-width: none;
}
.controls .sub {
  font-size: 13px;
}
.methods {
  max-height: 231px;
  margin: -4px -5px 0;
  padding-right: 3px;
  overflow: auto;
  scrollbar-width: thin;
  scrollbar-gutter: stable;
}
.methods button {
  width: 100%;
  display: block;
  padding: 8px 11px;
  border-radius: 9px;
  overflow-wrap: anywhere;
}
.methods .empty {
  min-height: 88px;
}
.methods button:hover {
  background: var(--bg);
}
.methods button[aria-pressed='true'] {
  background: var(--light);
  color: #764716;
}
.methods code,
.schema code {
  display: block;
  margin-top: 2px;
  color: var(--sub);
  font-size: 12px;
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.params-title {
  padding-top: 14px;
  border-top: 1px solid var(--border);
}
.params-title .btn {
  padding: 2px;
  min-height: 24px;
}
.params-title .lucide {
  width: 15px;
}
fieldset {
  padding: 0;
  border: none;
  margin: 0;
  min-width: 0;
  gap: 13px;
}
.field {
  gap: 6px;
}
.options label {
  gap: 5px;
}
.options input {
  accent-color: var(--ink);
}
#sql {
  font-size: 13px;
  background: #fafaf8;
  line-height: 1.65;
}
.schema summary {
  cursor: pointer;
  color: var(--sub);
  font-size: 13px;
}
.schema div {
  margin-top: 12px;
}
@media (max-width: 785px) {
  .test-grid {
    display: flex;
    flex-direction: column;
    align-items: stretch;
  }
  .controls {
    padding: 17px;
  }
  .methods {
    max-height: 174px;
  }
  .modes {
    width: 100%;
    margin-top: 4px;
  }
  .modes button {
    flex: 1;
    justify-content: center;
  }
}
</style>
