<script setup>
import { computed, ref } from 'vue'
import { fmt } from './state.js'
const props = defineProps({ points: Array })
const metric = ref('calls')
const hover = ref(null)
const series = computed(() => props.points.map(p => p[metric.value]))
const max = computed(() => {
  const n = Math.max(...series.value, 4)
  const unit = 10 ** Math.floor(Math.log10(n / 4))
  return Math.ceil(n / 4 / unit) * unit * 4
})
const points = computed(() => series.value.map((y, i) => [(i / 23) * 660, 180 - (y / max.value) * 180]))
const line = computed(() =>
  points.value.reduce((path, [x, y], i, list) => {
    if (!i) return 'M0 ' + y
    const [prev, h] = list[i - 1]
    const mid = (prev + x) / 2
    return path + ` C${mid} ${h} ${mid} ${y} ${x} ${y}`
  }, '')
)
const time = i => new Date(props.points[i].time).getHours().toString().padStart(2, '0') + ':00'
function move(e) {
  const rect = e.currentTarget.getBoundingClientRect()
  hover.value = Math.min(23, Math.max(0, Math.round(((e.clientX - rect.left) / rect.width) * 23)))
}
</script>

<template>
  <section class="surface block chart">
    <div class="between wrap">
      <h2>请求与推送</h2>
      <div class="segments">
        <button :aria-pressed="metric === 'calls'" @click="metric = 'calls'">API 请求</button>
        <button :aria-pressed="metric === 'sent'" @click="metric = 'sent'">推送图片</button>
      </div>
    </div>
    <p class="muted">
      近 24 小时累计
      <strong>{{ fmt(series.reduce((a, b) => a + b, 0)) }}</strong>
      {{ metric === 'sent' ? '张' : '次' }} · 后台启用期间记录
    </p>
    <div class="chart-box" :class="{ purple: metric === 'sent' }">
      <div class="y-axis">
        <span v-for="n in 5" :key="n">{{ fmt((max * (5 - n)) / 4) }}</span>
      </div>
      <div class="plot" @pointermove="move" @pointerdown="move" @pointerleave="hover = null">
        <svg
          viewBox="0 0 660 180"
          preserveAspectRatio="none"
          role="img"
          :aria-label="series.map((s, i) => time(i) + ' ' + s).join('，')"
        >
          <defs>
            <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="currentColor" stop-opacity=".32" />
              <stop offset="100%" stop-color="currentColor" stop-opacity=".02" />
            </linearGradient>
          </defs>
          <path
            v-for="n in 5"
            :key="n"
            :d="'M0 ' + (n - 1) * 45 + 'h660'"
            stroke="#ebe9e1"
            stroke-dasharray="4 5"
          />
          <path :d="line + ' L660 180H0Z'" fill="url(#area)" />
          <path
            :d="line"
            stroke="currentColor"
            stroke-width="3"
            fill="none"
            vector-effect="non-scaling-stroke"
            stroke-linecap="round"
          />
        </svg>
        <div v-if="hover !== null" class="chart-marker" :style="{ left: (hover / 23) * 100 + '%' }">
          <span :class="{ flip: hover > 16 }">{{ time(hover) }} · {{ fmt(series[hover]) }}</span>
          <i :style="{ top: (points[hover][1] / 180) * 100 + '%' }"></i>
        </div>
        <div class="x-axis">
          <span v-for="i in [0, 4, 8, 12, 16, 20, 23]" :key="i">{{ time(i) }}</span>
        </div>
      </div>
    </div>
  </section>
</template>
