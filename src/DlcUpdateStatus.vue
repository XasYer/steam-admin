<script setup>
import { computed } from 'vue'
import { ArrowRight } from '@lucide/vue'

const props = defineProps({ info: { type: Object, required: true } })
const states = {
  waiting: ['等待检查'],
  checking: ['正在检查'],
  manual: ['手动安装', '', '没有独立的 Git 仓库，请从安装来源核对版本。'],
  current: ['已是最新', 'green'],
  changed: ['远端有变化', 'yellow', '更新时将检查能否快进。'],
  available: ['有更新', 'yellow'],
  ahead: ['本地领先', 'violet', '已包含远端提交，无需更新。'],
  diverged: ['分支已分叉', 'orange', '请先在本机处理分支差异。'],
  error: ['检查失败', 'red']
}
const state = computed(() => states[props.info.state])
</script>

<template>
  <div class="update-status row wrap" role="status">
    <span class="tag" :class="state[1]">
      {{ state[0] }}{{ info.state === 'ahead' ? ' ' + info.ahead + ' 个提交' : '' }}
      {{ info.state === 'available' ? ' · ' + info.behind + ' 个提交' : '' }}
    </span>
    <span v-if="info.local" class="row">
      本地 <code>{{ info.local }}</code><ArrowRight />远端 <code>{{ info.remote }}</code>
    </span>
    <span v-if="info.dirty" class="tag orange" title="更新前请先处理本地改动">有本地改动</span>
    <span v-if="state[2] || info.message">{{ info.message || state[2] }}</span>
  </div>
</template>

<style scoped>
.update-status {
  border-top: 1px solid var(--border);
  margin-top: 15px;
  padding-top: 13px;
  color: var(--sub);
  font-size: 13px;
  overflow-wrap: anywhere;
  gap: 8px 14px;
}
.update-status .row {
  gap: 5px;
  flex-wrap: wrap;
}
code {
  color: var(--ink);
}
.update-status .lucide {
  width: 15px;
  height: 15px;
}
</style>
