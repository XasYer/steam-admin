<script setup>
import { computed, ref, watch } from 'vue'
import { FlaskConical, Search, Trophy } from '@lucide/vue'
import Pager from './Pager.vue'
import { data, current, params, load, fmt, hours, go } from './state.js'
const query = ref('')
const page = ref(1)
const size = 15
const tab = ref('games')
const usage = computed(() => current.value === 'usage')
const list = computed(() =>
  (usage.value ? data.value.rows : data.value[tab.value]).filter(r =>
    [r.name, r.steamId, r.userId, r.appid].join(' ').toLowerCase().includes(query.value.toLowerCase())
  )
)
const visible = computed(() => list.value.slice((page.value - 1) * size, page.value * size))
const maximum = computed(() => Math.max(1, ...list.value.map(r => (usage.value ? r.values[0] : r.duration))))
watch([query, tab, data], () => {
  page.value = 1
})
const totals = computed(() =>
  data.value.groups
    ?.filter(g => !params.group || params.group === g.groupId)
    .reduce(
      (a, g) => ({
        duration: a.duration + g.duration,
        online: a.online + g.online,
        groups: a.groups + 1
      }),
      { duration: 0, online: 0, groups: 0 }
    )
)
function selectTab(key) {
  tab.value = key
  query.value = ''
}
</script>
<template>
  <div class="stack">
    <header class="page-head between wrap">
      <div>
        <h1>{{ usage ? 'API 用量' : '群组统计' }}</h1>
        <p>
          {{
            usage
              ? '按机器人本地自然日对比请求次数。明细最多列出 1,000 个接口。'
              : '按群内记录累计游玩与在线时长。同一用户在多个群的活动会分别计入。'
          }}
        </p>
      </div>
      <button v-if="usage" class="btn" @click="go('diagnostics')"><FlaskConical /> API 测试</button>
      <select
        v-else
        aria-label="选择群组"
        :value="params.group || ''"
        @change="load({ group: $event.target.value })"
      >
        <option value="">全部群组</option>
        <option v-for="g in data.groups" :key="g.groupId" :value="g.groupId">群 {{ g.groupId }}</option>
      </select>
    </header>
    <section class="surface totals">
      <template v-if="usage">
        <div>
          <small>今日请求</small>
          <b>{{ fmt(data.totals[0]) }}</b>
        </div>
        <div>
          <small>昨日请求</small>
          <b>{{ fmt(data.totals[1]) }}</b>
        </div>
        <div>
          <small>接口数量</small>
          <b>{{ fmt(data.count) }}</b>
        </div>
      </template>
      <template v-else>
        <div>
          <small>统计群数</small>
          <b>{{ totals.groups }}</b>
        </div>
        <div>
          <small>游玩时长</small>
          <b>{{ hours(totals.duration) }}</b>
        </div>
        <div>
          <small>在线时长</small>
          <b>{{ hours(totals.online) }}</b>
        </div>
      </template>
    </section>
    <section class="surface table-box analytics">
      <div v-if="!usage" class="tabs">
        <button
          v-for="(name, key) in { games: '热门游戏', users: '活跃玩家' }"
          :key="key"
          :aria-pressed="key === tab"
          @click="selectTab(key)"
        >
          {{ name }}
        </button>
      </div>
      <div class="toolbar between">
        <b class="row">
          <Trophy />
          {{ usage ? '接口明细' : '游玩时长前 30 名' }}
        </b>
        <label class="search-box">
          <Search />
          <input
            type="search"
            v-model.trim="query"
            :placeholder="
              usage ? '搜索接口' : tab === 'games' ? '搜索游戏或 AppID' : '搜索用户 ID 或 SteamID'
            "
            aria-label="筛选明细"
          />
        </label>
      </div>
      <div v-if="!visible.length" class="empty">暂无符合条件的数据</div>
      <div v-else class="table-scroll">
        <table v-labels>
          <thead>
            <tr>
              <th>排名</th>
              <th>{{ usage ? '接口路径' : tab === 'games' ? '游戏' : '玩家' }}</th>
              <th>{{ usage ? '今日请求' : '游玩时长' }}</th>
              <th>{{ usage ? '昨日请求' : '游玩次数' }}</th>
              <th>{{ usage ? '今日占比' : tab === 'games' ? '玩家数' : '在线时长' }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, i) in visible" :key="row.appid || row.name || row.steamId">
              <td>
                <span class="tag" :class="{ yellow: page === 1 && i < 3 }">
                  {{ (page - 1) * size + i + 1 }}
                </span>
              </td>
              <td class="long-cell">
                {{ row.name || row.userId }}
                <small v-if="!usage">{{ row.appid || row.steamId }}</small>
              </td>
              <td>
                <b>{{ usage ? fmt(row.values[0]) : hours(row.duration) }}</b>
                <div class="bar">
                  <i :style="{ width: ((usage ? row.values[0] : row.duration) / maximum) * 100 + '%' }"></i>
                </div>
              </td>
              <td>{{ fmt(usage ? row.values[1] : row.times) }}</td>
              <td>
                {{
                  usage
                    ? ((row.values[0] * 100) / (data.totals[0] || 1)).toFixed(1) + '%'
                    : tab === 'games'
                      ? row.users
                      : hours(row.online)
                }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <Pager :total="list.length" :page="page" :size="size" @page="page = $event" />
    </section>
  </div>
</template>
