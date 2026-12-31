<script setup>
import { computed, ref, watch } from 'vue'
import { Braces, CheckCircle2, CircleAlert, Clock3, Copy, Database, LoaderCircle, Trash2 } from '@lucide/vue'
import Pager from './Pager.vue'
import { busy, copy, fmt, session } from './state.js'

const props = defineProps({ output: Object, database: Boolean, failure: String, subject: String })
defineEmits(['clear'])
const demo = session.value.demo
const page = ref(1)
const size = 12
const json = ref(false)
watch(
  () => props.output,
  () => {
    page.value = 1
    json.value = false
  }
)
const visible = computed(() => props.output.rows.slice((page.value - 1) * size, page.value * size))
const text = computed(() => {
  const out = props.output
  return JSON.stringify(props.database ? { columns: out.columns, rows: out.rows } : out.result, null, 2)
})
// 小结果标注字段和值。大结果直接输出纯文本，避免创建大量 DOM 节点。
const tokens = computed(() => {
  if (text.value.length > 16000) return [{ value: text.value }]
  return text.value.split(/("(?:\\.|[^"\\])*":?)/g).map((value, i) => ({
    value,
    kind: i % 2 ? (value.endsWith(':') ? 'key' : 'string') : ''
  }))
})
</script>

<template>
  <section class="surface results" aria-live="polite" :aria-busy="busy">
    <header class="between wrap">
      <h2>{{ database ? '查询结果' : '响应结果' }}</h2>
      <div v-if="output" class="row actions">
        <button v-if="database" class="btn text sm" @click="json = !json">
          {{ json ? '表格' : 'JSON' }}
        </button>
        <button class="btn sm" @click="copy(text)"><Copy />复制 JSON</button>
        <button v-if="!demo" class="icon-btn" aria-label="清空结果" title="清空结果" @click="$emit('clear')">
          <Trash2 />
        </button>
      </div>
    </header>
    <code v-if="subject" class="subject">{{ subject }}</code>
    <div v-if="busy" class="empty stack" role="status">
      <LoaderCircle class="spin" />{{ database ? '正在查询数据库' : '正在请求 Steam' }}
    </div>
    <div v-else-if="failure" class="empty stack" role="alert">
      <span class="tile-icon red"><CircleAlert /></span>
      <b>测试失败</b><span>{{ failure }}</span>
    </div>
    <template v-else-if="output">
      <div class="status row wrap">
        <span v-if="demo" class="tag yellow">模拟结果</span>
        <template v-else>
          <span class="tag green"><CheckCircle2 />执行成功</span>
          <span class="row"><Clock3 />{{ fmt(output.elapsed) }} ms</span>
        </template>
        <span v-if="database">{{ output.rows.length }} 行 · {{ output.columns.length }} 列</span>
        <span v-else-if="Array.isArray(output.result)">{{ fmt(output.result.length) }} 条记录</span>
        <span v-else>JSON</span>
        <span v-if="output.truncated" class="tag orange">结果已截断</span>
      </div>
      <template v-if="database && !json">
        <div v-if="output.rows.length" class="table-scroll" tabindex="0" aria-label="查询数据">
          <table>
            <thead>
              <tr>
                <th v-for="(col, i) in output.columns" :key="i">{{ col }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, r) in visible" :key="r">
                <td v-for="(cell, i) in row" :key="i">
                  <span v-if="cell === null" class="muted">NULL</span>
                  <span v-else>{{ cell }}</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-else class="empty">查询成功，没有匹配的记录。</div>
        <Pager
          v-if="output.rows.length > size"
          :total="output.rows.length"
          :page="page"
          :size="size"
          @page="page = $event"
        />
      </template>
      <pre
        v-else
        tabindex="0"
        aria-label="JSON 结果"
      ><span v-for="(part, i) in tokens" :key="i" :class="part.kind">{{ part.value }}</span></pre>
    </template>
    <div v-else class="empty stack">
      <span class="tile-icon violet"><Database v-if="database" /><Braces v-else /></span>
      <b>{{ demo ? '此接口仅展示参数' : database ? '等待执行查询' : '等待发送请求' }}</b>
      <span>{{
        demo ? '选择「玩家状态」或「搜索游戏」查看模拟响应。' : '执行后会在这里显示耗时和结果。'
      }}</span>
    </div>
  </section>
</template>

<style scoped>
.results {
  min-width: 0;
  overflow: hidden;
}
header {
  padding: 20px 22px 0;
  min-height: 52px;
}
.actions {
  gap: 4px;
}
.actions .lucide,
.status .lucide {
  width: 15px;
  height: 15px;
}
.subject {
  display: block;
  color: var(--sub);
  font-size: 13px;
  padding: 5px 22px 18px;
  overflow-wrap: anywhere;
}
.status {
  padding: 13px 22px;
  border-top: 1px solid var(--border);
  gap: 16px;
  color: var(--sub);
  font-size: 13px;
}
.status .row {
  gap: 5px;
}
.empty {
  min-height: 330px;
  background: #fbfbf9;
  border-top: 1px solid var(--border);
  font-size: 13px;
  gap: 8px;
}
.empty b {
  font-size: 15px;
  color: var(--ink);
}
.empty .tile-icon {
  margin-bottom: 4px;
}
pre,
.table-scroll {
  border-top: 1px solid var(--border);
  overflow: auto;
  max-height: min(65vh, 780px);
  scrollbar-width: thin;
}
pre {
  line-height: 1.8;
  font-size: 13px;
  padding: 18px 22px;
  background: #fafaf8;
  min-height: 300px;
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  tab-size: 2;
}
.key {
  color: #6340ad;
}
.string {
  color: #087457;
}
th {
  position: sticky;
  top: 0;
  white-space: nowrap;
}
td {
  max-width: 340px;
  overflow-wrap: anywhere;
  white-space: normal;
}
td span {
  display: block;
  width: max-content;
  max-width: 285px;
}
@media (max-width: 785px) {
  header {
    padding: 15px 15px 0;
  }
  .subject {
    padding: 6px 15px 14px;
  }
  .status {
    padding: 12px 15px;
  }
  .empty,
  pre {
    min-height: 190px;
  }
  pre {
    padding: 14px;
    font-size: 12px;
  }
}
</style>
