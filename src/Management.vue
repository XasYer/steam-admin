<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  Search,
  RefreshCw,
  LoaderCircle,
  Play,
  SlidersHorizontal,
  Blocks,
  Copy,
  Puzzle,
  Clock3,
  ChevronDown,
  CircleAlert,
  ListRestart,
  ShieldCheck
} from '@lucide/vue'
import Pager from './Pager.vue'
import Popconfirm from './Popconfirm.vue'
import DlcUpdateStatus from './DlcUpdateStatus.vue'
import { data, current, busy, loading, go, copy, date, change, ask, fmt, session, api } from './state.js'
const query = ref('')
const filter = ref('')
const page = ref(1)
const size = 14
const expanded = ref('')
const labels = {
  enable: '启用',
  disable: '停用',
  reload: '重载',
  unload: '卸载',
  repair: '修复依赖',
  update: '更新'
}
const notes = {
  enable: '恢复指令、任务和事件。',
  disable: '同时暂停依赖它的扩展。',
  reload: '重新读取磁盘中的代码和配置。',
  unload: '本次运行中移除该扩展，不删除文件。重启时会再次加载。',
  repair: '将使用主插件的安装流程安装依赖并重新加载。仅处理可信扩展。',
  update: '将从原仓库拉取更新并载入新的扩展代码。仅更新可信扩展。'
}
const titles = {
  tasks: ['定时任务', '手动检查可能向真实群聊发送消息。执行中或被停用的任务不会重复触发。'],
  dlcs: ['DLC 管理', '检查更新只比较提交。更新当前后台后，所有会话都需要重新登录。'],
  services: ['服务管理', '查看本次启动以来的调用情况。暂停增强仅临时跳过该目标的拦截器。']
}
const filtered = computed(() =>
  data.value.filter((row) => {
    if (
      query.value &&
      ![row.name, row.owner, row.id, row.kind, row.author]
        .join(' ')
        .toLowerCase()
        .includes(query.value.toLowerCase())
    )
      return false
    if (!filter.value) return true
    if (filter.value === 'enhanced') return row.layers?.length || row.restored
    if (filter.value === 'locked') return row.locked
    if (filter.value === 'active') return row.calls
    return row.kind === filter.value
  })
)
const rows = computed(() =>
  [...filtered.value].sort((a, b) => b.calls - a.calls).slice((page.value - 1) * size, page.value * size)
)
watch([query, filter], () => {
  page.value = 1
})
const repo = ref('')
const command = computed(() => {
  const match = /^(?:https:\/\/github\.com\/)?([\w-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(repo.value.trim())
  return match ? '#steam安装DLC https://github.com/' + match[1] + '/' + match[2] + '.git' : ''
})
async function run(task) {
  if (
    await ask('立即检查' + task.name + '？', '本次检查会沿用正式的订阅、推送和统计规则。', {
      label: '确认执行'
    })
  ) {
    await change({ id: task.id, confirm: task.id })
  }
}
const checks = ref(new Map())
const checking = ref(false)
const updating = ref('')
let mounted = true
onBeforeUnmount(() => {
  mounted = false
})

// 批量检查最多并发两项，离开页面、退出或切换会话时不再发起后续检查。
async function checkUpdates(items) {
  if (checking.value || busy.value || session.value.demo) return
  const initialSession = session.value
  const queue = items.map((row) => row.id)
  checking.value = true
  for (const id of queue) checks.value.set(id, { state: 'waiting' })
  async function worker() {
    while (mounted && session.value === initialSession && queue.length) {
      const id = queue.shift()
      checks.value.set(id, { state: 'checking' })
      try {
        checks.value.set(id, await api('dlcs', { action: 'check', id }))
      } catch (error) {
        checks.value.set(id, { state: 'error', message: error.message })
      }
    }
  }
  try {
    await Promise.all([worker(), worker()])
  } finally {
    checking.value = false
  }
}

function actions(row) {
  if (row.self) return ['update']
  const list = ['reload', 'update', 'repair', 'unload']
  if (row.commands !== undefined) list.unshift(row.enabled ? 'disable' : 'enable')
  return list
}

async function manage(dlc, action) {
  if (action === 'update') updating.value = dlc.id
  try {
    const result = await change({ action, id: dlc.id, confirm: dlc.id })
    if (action === 'update' && result?.state) {
      checks.value.set(dlc.id, { state: result.state, ahead: result.ahead })
    }
  } finally {
    updating.value = ''
  }
}

async function toggle(row) {
  const label = row.restored ? '恢复增强' : '暂停增强'
  if (
    await ask(
      label + '？',
      row.name + ' 的全部增强将' + (row.restored ? '重新生效。' : '被跳过。其他服务不受影响。'),
      { label, danger: !row.restored }
    )
  ) {
    await change({ name: row.name, enabled: row.restored, confirm: row.name })
  }
}
</script>

<template>
  <div class="stack">
    <header class="page-head between wrap">
      <div>
        <h1>{{ titles[current][0] }}</h1>
        <p v-if="session.demo && current === 'tasks'">
          可查看任务状态和推送设置。演示不会执行任务或向群聊发消息。
        </p>
        <p v-else-if="session.demo && current === 'dlcs'">
          版本比较使用模拟提交。演示不会连接仓库或修改扩展。
        </p>
        <p v-else>{{ titles[current][1] }}</p>
      </div>
      <button
        v-if="current === 'dlcs'"
        class="btn"
        :disabled="session.demo || busy || loading || checking || !data.length"
        @click="checkUpdates(data)"
      >
        <RefreshCw :class="{ spin: checking }" />{{ checking ? '正在检查' : '检查全部更新' }}
      </button>
    </header>
    <template v-if="current === 'tasks'">
      <div class="task-grid">
        <section v-for="t in data" :key="t.id" class="surface block stack">
          <div class="between">
            <div class="row">
              <i class="tile-icon violet"><Clock3 /></i>
              <h2>{{ t.name }}</h2>
            </div>
            <span class="tag" :class="{ green: t.enabled && Number(t.interval) !== 0 }">
              {{ !t.enabled ? '总开关已关闭' : Number(t.interval) === 0 ? '仅手动' : '已开启' }}
            </span>
          </div>
          <p class="sub">{{ t.desc }}</p>
          <div class="schedule">
            <div class="between">
              <span class="sub">执行间隔</span>
              <b>
                {{
                  isNaN(Number(t.interval))
                    ? t.interval
                    : Number(t.interval)
                      ? '每 ' + t.interval + ' 分钟'
                      : '不定时执行'
                }}
              </b>
            </div>
            <div class="between">
              <span class="sub">后台手动检查</span>
              <span>
                {{
                  t.running
                    ? '执行中'
                    : t.last
                      ? date(t.last.time) + ' · ' + (t.last.ok ? '成功' : '未执行或失败')
                      : '暂无记录'
                }}
              </span>
            </div>
          </div>
          <div class="actions">
            <button class="btn" @click="go('settings', 'push')">
              <SlidersHorizontal />
              设置
            </button>
            <button class="btn primary" :disabled="session.demo || !t.enabled || busy" @click="run(t)">
              <Play />
              立即检查
            </button>
          </div>
        </section>
      </div>
      <p class="muted">仅列出主插件的四个检查任务。DLC 自己注册的任务由对应扩展管理。</p>
    </template>
    <template v-else-if="current === 'dlcs'">
      <details class="surface install">
        <summary class="between">
          <span class="row">
            <Blocks />
            安装新扩展
          </span>
          <ChevronDown />
        </summary>
        <p class="sub">扩展代码拥有机器人进程权限。请审核来源后复制指令，用主人账号私聊机器人安装。</p>
        <div class="row wrap">
          <input v-model.trim="repo" aria-label="仓库地址" placeholder="作者/仓库 或 GitHub 仓库地址" />
          <button class="btn primary" :disabled="!command" @click="copy(command)">
            <Copy />
            复制安装指令
          </button>
        </div>
        <code v-if="command">{{ command }}</code>
      </details>
      <section v-for="row in data" :key="row.id" class="surface block dlc">
        <div class="between wrap">
          <div class="row">
            <i class="tile-icon" :class="row.self ? 'yellow' : 'violet'"><Puzzle /></i>
            <div>
              <h2>{{ row.name }}</h2>
              <small class="muted">
                {{ row.id }} {{ row.version ? '· v' + row.version : '' }}
                {{ row.author ? '· ' + row.author : '' }}
              </small>
            </div>
          </div>
          <div class="row">
            <span v-if="row.self" class="tag yellow">当前后台</span>
            <span class="tag" :class="row.problem ? 'red' : row.status === '已启用' ? 'green' : ''">
              {{ row.status }}
            </span>
          </div>
        </div>
        <p class="sub">
          {{ row.description || (row.problem ? '请到机器人本机检查加载日志。' : '暂无描述') }}
        </p>
        <div class="row wrap">
          <button class="btn sm" @click="expanded = expanded === row.id ? '' : row.id">
            详情
            <ChevronDown />
          </button>
          <button v-if="row.settings" class="btn sm" @click="go('settings', 'dlc_' + row.id)">设置</button>
          <button
            class="btn sm"
            :disabled="session.demo || busy || loading || checking"
            @click="checkUpdates([row])"
          >
            <LoaderCircle v-if="checks.get(row.id)?.state === 'checking'" class="spin" />
            检查更新
          </button>
          <Popconfirm
            v-for="action in actions(row)"
            :key="action"
            :label="action === 'update' && updating === row.id ? '更新中…' : labels[action]"
            :title="labels[action] + '「' + row.name + '」？'"
            :note="row.self ? '有新版时会退出所有会话。请私聊发送 #steam后台 重新登录。' : notes[action]"
            :danger="['disable', 'unload', 'update', 'repair'].includes(action)"
            :disabled="
              session.demo ||
              busy ||
              loading ||
              checking ||
              (action === 'unload' && row.commands === undefined)
            "
            @confirm="manage(row, action)"
          />
        </div>
        <DlcUpdateStatus
          v-if="checks.has(row.id) || row.exampleCheck"
          :info="checks.get(row.id) || row.exampleCheck"
        />
        <div v-if="expanded === row.id" class="detail stack">
          <div class="row wrap">
            <span class="tag">{{ row.commands ?? 0 }} 条指令</span>
            <span class="tag">{{ row.tasks ?? 0 }} 个任务</span>
            <span class="tag">{{ row.events ?? 0 }} 个事件</span>
            <span class="tag">{{ row.templates?.length ?? 0 }} 个模板</span>
          </div>
          <p>依赖 · {{ row.requires.map(([id, v]) => id + ' ≥ ' + v).join('、') || '无' }}</p>
          <p v-if="row.templates?.length">模板 · {{ row.templates.join('、') }}</p>
          <div v-if="row.stats.length" class="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>项目</th>
                  <th>次数</th>
                  <th>异常</th>
                  <th>平均耗时</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="s in row.stats" :key="s.name">
                  <td>{{ s.name }}</td>
                  <td>{{ fmt(s.calls) }}</td>
                  <td>{{ s.errors }}</td>
                  <td>{{ (s.total / (s.calls || 1)).toFixed(2) }} ms</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-if="row.alerts.length" class="row">
            <CircleAlert />
            最近告警
            {{ row.alerts.map((a) => date(a.time) + ' ' + a.level).join('，') }}。详情请查阅本机日志。
          </p>
        </div>
      </section>
    </template>
    <template v-else>
      <section class="surface table-box services">
        <div class="toolbar">
          <label class="search-box">
            <Search />
            <input v-model.trim="query" type="search" placeholder="搜索名称或提供者" aria-label="搜索服务" />
          </label>
          <select v-model="filter" aria-label="筛选服务">
            <option value="">全部服务</option>
            <option value="active">有调用</option>
            <option value="enhanced">有增强</option>
            <option value="command">指令</option>
            <option value="hook">流程事件</option>
            <option value="locked">受保护</option>
          </select>
        </div>
        <div class="table-scroll">
          <table v-labels>
            <thead>
              <tr>
                <th>服务 / 提供者</th>
                <th>调用</th>
                <th>错误</th>
                <th>平均耗时</th>
                <th>增强</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="s in rows" :key="s.name">
                <td>
                  <b class="mono">{{ s.name }}</b>
                  <small>{{ s.owner === 'core' ? '主插件' : s.owner }} · {{ s.kind }}</small>
                </td>
                <td>{{ fmt(s.calls) }}</td>
                <td>{{ s.errors }}</td>
                <td>{{ s.calls ? (s.total / s.calls).toFixed(2) + ' ms' : '—' }}</td>
                <td>
                  <span v-if="s.locked" class="tag">
                    <ShieldCheck />
                    受保护
                  </span>
                  <span v-else-if="s.restored" class="tag orange">已暂停</span>
                  <template v-else-if="s.layers.length">
                    <small v-for="l in s.layers" :key="l.owner + l.type + l.priority">
                      {{ l.owner }} · {{ l.type }} ({{ l.priority }})
                    </small>
                  </template>
                  <span v-else>—</span>
                </td>
                <td>
                  <button
                    v-if="!s.locked && !s.name.startsWith('hook.binding.') && (s.restored || s.layers.length)"
                    class="btn sm"
                    :disabled="session.demo || busy"
                    @click="toggle(s)"
                  >
                    <ListRestart />
                    {{ s.restored ? '恢复' : '暂停' }}
                  </button>
                  <span v-else>—</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-if="!rows.length" class="empty">没有符合条件的服务</div>
        <Pager :total="filtered.length" :page="page" :size="size" @page="page = $event" />
      </section>
    </template>
  </div>
</template>
