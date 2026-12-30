<script setup>
import { computed } from 'vue'
import {
  Users,
  Bell,
  MessagesSquare,
  Activity,
  ChevronRight,
  ArrowUpRight,
  AlertTriangle,
  ShieldCheck,
  ScrollText,
  CalendarClock,
  Puzzle,
  SlidersHorizontal
} from '@lucide/vue'
import Mascot from './Mascot.vue'
import ActivityChart from './ActivityChart.vue'
import { data, go, fmt, date, duration, session } from './state.js'
const metrics = computed(() => {
  const { counts: c, api, tasks } = data.value
  return [
    ['绑定用户', c.users, c.accounts + ' 个 Steam 账号', Users, 'violet', 'users'],
    ['订阅群组', c.groups, '按群号去重', MessagesSquare, 'green', 'stats'],
    [
      '订阅记录',
      c.personal + c.family + c.price,
      tasks + ' 个定时任务已开启',
      Bell,
      'orange',
      'subscriptions'
    ],
    ['今日 API 请求', api.totals[0], '昨日 ' + fmt(api.totals[1]) + ' 次', Activity, 'yellow', 'usage']
  ]
})
const runtime = computed(() => {
  const { runtime: r, renderer, enabled, dlcs } = data.value
  return [
    ['主插件', 'v' + r.plugin],
    ['宿主框架', r.framework + ' ' + (r.frameworkVersion || '')],
    ['Node.js', r.node + ' · ' + r.platform],
    ['进程内存', (r.memory / 1048576).toFixed(1) + ' MB'],
    ['图片引擎', renderer],
    ['已启用 DLC', enabled + ' / ' + dlcs],
    ['后台会话', r.sessions + ' 个']
  ]
})
const links = [
  ['settings', '插件设置', SlidersHorizontal, 'violet'],
  ['tasks', '运行任务', CalendarClock, 'green'],
  ['dlcs', '管理 DLC', Puzzle, 'orange']
]
</script>

<template>
  <div class="stack dashboard">
    <div class="welcome dotted">
      <div>
        <div class="row welcome-label">
          <i></i>
          Steam Plugin
          <span>·</span>
          v{{ data.runtime.plugin }}
        </div>
        <h1>运行概览</h1>
        <p v-if="session.demo">仅展示模拟数据<span>·</span>不连接机器人，不保存修改</p>
        <p v-else>
          机器人已运行 {{ duration(data.runtime.uptime) }}
          <span>·</span>
          {{ date(data.runtime.now) }} 更新
        </p>
      </div>
      <Mascot desk />
    </div>
    <button
      v-if="!data.keys || data.warnings.length"
      class="callout row"
      @click="!data.keys ? go('settings', 'steam') : go('dlcs')"
    >
      <AlertTriangle />
      {{
        !data.keys
          ? '还没有配置 Steam Web API Key，部分指令和推送暂时不可用。'
          : '需要检查的扩展 · ' + data.warnings.join('、')
      }}
      <ChevronRight />
    </button>
    <div class="metrics">
      <button
        v-for="[label, value, note, icon, color, page] in metrics"
        :key="label"
        class="metric surface"
        @click="go(page)"
      >
        <div class="between">
          <div class="row">
            <i class="tile-icon" :class="color"><component :is="icon" /></i>
            {{ label }}
          </div>
          <ArrowUpRight />
        </div>
        <strong>{{ fmt(value) }}</strong>
        <span class="muted">{{ note }}</span>
      </button>
    </div>
    <div class="two-col">
      <ActivityChart :points="data.activity" />
      <section class="surface block">
        <div class="between">
          <h2>运行环境</h2>
          <span v-if="session.demo" class="tag violet">模拟环境</span>
          <span v-else class="tag green">
            <ShieldCheck />
            已连接
          </span>
        </div>
        <dl class="runtime">
          <div v-for="[label, value] in runtime" :key="label">
            <dt>{{ label }}</dt>
            <dd>{{ value }}</dd>
          </div>
        </dl>
      </section>
    </div>
    <div class="two-col">
      <section class="surface block">
        <div class="between">
          <h2>最近操作</h2>
          <button class="row more" @click="go('history')">
            全部记录
            <ChevronRight />
          </button>
        </div>
        <div v-if="!data.recent.length" class="empty">暂无操作记录</div>
        <div v-for="log of data.recent.slice(0, 4)" :key="log.id" class="audit-mini">
          <ScrollText />
          <b>{{ log.action }}</b>
          <span class="sub">{{ log.target }}</span>
          <span class="tag" :class="log.ok ? 'green' : 'red'">{{ log.ok ? '成功' : '失败' }}</span>
          <time class="muted">{{ date(log.time) }}</time>
        </div>
      </section>
      <section class="surface block shortcuts">
        <h2>常用操作</h2>
        <button v-for="[id, name, icon, color] in links" :key="id" class="between" @click="go(id)">
          <span class="row">
            <i class="tile-icon" :class="color"><component :is="icon" /></i>
            {{ name }}
          </span>
          <ChevronRight />
        </button>
      </section>
    </div>
  </div>
</template>
