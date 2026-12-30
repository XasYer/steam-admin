<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { Search, UserPlus, Trash2, Copy, X, ChevronRight, Plus, UserMinus } from '@lucide/vue'
import Pager from './Pager.vue'
import {
  data,
  current,
  params,
  load,
  go,
  copy,
  ask,
  busy,
  change,
  date,
  api,
  session,
  tell
} from './state.js'
const users = computed(() => current.value === 'users')
const logs = computed(() => current.value === 'history')
const type = computed(() => params.type || 'personal')
const types = { personal: '个人推送', family: '家庭库存', price: '游戏降价' }
const flags = { play: '游玩', state: '状态', inventory: '库存', wishlist: '愿望单' }
const query = ref(params.q || '')
const desc = {
  users: [
    '用户绑定',
    '管理用户与 Steam 账号的关联。切换账号会改变该用户的默认查询对象。',
    '输入用户 ID 或 SteamID'
  ],
  subscriptions: [
    '推送订阅',
    '查看各群的订阅。最终推送受总开关、黑白名单、登录状态和冷却规则影响。',
    '输入群号、机器人或账号 ID'
  ],
  history: ['操作记录', '记录后台里的登录和变更，最多保留近 30 天的 500 条记录。', '搜索操作者、操作或对象']
}
const editor = ref()
const form = reactive({ userId: '', steamId: '' })
const popup = ref()
const mode = ref('')
const fetching = ref(false)
const next = reactive({ groupId: '', target: '', flag: 'play' })
const issue = ref('')
function setup(action) {
  mode.value = action
  issue.value = ''
  Object.assign(next, { groupId: '', target: '', flag: 'play' })
  popup.value.showModal()
}
async function submit() {
  if (mode.value === 'create') {
    const result = await change({ action: 'create', type: type.value, ...next }, '已订阅', false)
    if (result) {
      popup.value.close()
      query.value = next.groupId
      search({ filter: '' })
    }
    return
  }
  const groupId = next.groupId
  fetching.value = true
  issue.value = ''
  try {
    const plan = await api('departed', { groupId })
    if (!popup.value?.open) return
    if (!plan.total) {
      popup.value.close()
      return tell('未发现已退群的用户订阅')
    }
    popup.value.close()
    const detail =
      '将移除群 ' +
      groupId +
      ' 中 ' +
      plan.users +
      ' 人的 ' +
      plan.total +
      ' 条个人和家庭库存订阅。涉及用户 ' +
      plan.sample.join('、') +
      (plan.users > plan.sample.length ? ' 等。' : '。') +
      '保留绑定、统计、其他群与降价记录。'
    if (await ask('确认清理退群订阅？', detail, { danger: true, label: '确认清理', match: groupId })) {
      await change({ action: 'cleanup', groupId, confirm: groupId, snapshot: plan.snapshot })
    }
  } catch (err) {
    issue.value = err.message
  } finally {
    fetching.value = false
  }
}
watch(data, value => {
  if (value?.page > 1 && value.rows?.length === 0) load({ page: 1 })
})
function search(more = {}) {
  load({ page: 1, q: query.value.trim(), ...more })
}
function add() {
  form.userId = ''
  form.steamId = ''
  editor.value.showModal()
}
async function bind() {
  if (await change({ action: 'bind', ...form }, '账号已绑定')) {
    editor.value.close()
    query.value = form.userId
    search({ filter: '' })
  }
}
async function edit(row, action) {
  const remove = action === 'unbind'
  const title = remove ? '解除该账号的绑定？' : '切换默认账号？'
  const note = remove
    ? '会同时删除这个 Steam 账号的登录会话、个人和家庭库存订阅及相关历史统计。此操作无法撤销。'
    : '将用户 ' + row.userId + ' 的默认账号切换到 ' + row.steamId + '。'
  if (
    !(await ask(title, note, {
      label: remove ? '解除绑定' : '切换账号',
      danger: remove,
      match: remove ? row.steamId : ''
    }))
  )
    return
  await change({ action, id: row.id, userId: row.userId, steamId: row.steamId, confirm: row.steamId })
}
async function modify(row, flag) {
  const remove = !flag
  const value = !row[flag]
  const target = row.steamId || row.appid
  const label = remove ? '移除订阅' : (value ? '开启' : '关闭') + flags[flag] + '推送'
  const detail = '群 ' + row.groupId + ' · ' + (row.steamId ? 'SteamID ' : 'AppID ') + target
  if (
    !(await ask(
      label + '？',
      detail + (remove ? '。只移除这条订阅，保留绑定和历史统计。' : '。修改从下次检查起生效。'),
      { label, danger: remove, match: remove ? String(row.groupId) : '' }
    ))
  )
    return
  await change({
    type: type.value,
    action: remove ? 'delete' : 'toggle',
    id: row.id,
    updatedAt: row.updatedAt,
    groupId: row.groupId,
    botId: row.botId,
    target,
    confirm: String(row.groupId),
    flag,
    value
  })
}
function resetSearch() {
  query.value = ''
  search({ outcome: '', filter: '' })
}
</script>

<template>
  <div class="stack">
    <header class="page-head between wrap">
      <div>
        <h1>{{ desc[current][0] }}</h1>
        <p>{{ desc[current][1] }}</p>
      </div>
      <button v-if="users" class="btn primary" :disabled="session.demo" @click="add">
        <UserPlus />
        添加绑定
      </button>
      <div v-if="!users && !logs" class="row wrap">
        <button class="btn" :disabled="session.demo || busy || fetching" @click="setup('cleanup')">
          <UserMinus />
          退群清理
        </button>
        <button
          v-if="type !== 'family'"
          class="btn primary"
          :disabled="session.demo || busy || fetching"
          @click="setup('create')"
        >
          <Plus />
          新增订阅
        </button>
      </div>
    </header>
    <section class="surface table-box" :class="current">
      <div v-if="!users && !logs" class="tabs">
        <button
          v-for="(name, key) in types"
          :key="key"
          :aria-pressed="type === key"
          @click="search({ type: key, filter: '' })"
        >
          {{ name }}
        </button>
      </div>
      <p v-if="!users && !logs && type === 'family'" class="family-tip">
        新增家庭库存订阅需要用户本人在目标群里发送
        <code>#steam开启家庭库存推送</code>
        。
      </p>
      <form class="toolbar" @submit.prevent="search()">
        <label class="search-box">
          <Search />
          <input
            v-model="query"
            type="search"
            :placeholder="desc[current][2]"
            :aria-label="desc[current][2]"
            @search="search()"
          />
        </label>
        <select
          v-if="users"
          aria-label="账号类型"
          :value="params.filter"
          @change="search({ filter: $event.target.value })"
        >
          <option value="">全部账号</option>
          <option value="main">默认账号</option>
          <option value="other">其他账号</option>
        </select>
        <select
          v-else-if="logs"
          aria-label="操作结果"
          :value="params.outcome"
          @change="search({ outcome: $event.target.value })"
        >
          <option value="">全部结果</option>
          <option value="success">操作成功</option>
          <option value="fail">操作失败</option>
        </select>
        <select
          v-else-if="type === 'personal'"
          aria-label="推送类型"
          :value="params.filter"
          @change="search({ filter: $event.target.value })"
        >
          <option value="">全部类型</option>
          <option v-for="(label, key) in flags" :key="key" :value="key">{{ label }}已开启</option>
        </select>
        <button class="btn dark">
          <Search />
          查询
        </button>
        <button type="button" class="btn text" @click="resetSearch">重置</button>
      </form>
      <div v-if="!data.rows.length" class="empty">没有找到符合条件的记录</div>
      <div v-else class="table-scroll">
        <table v-if="users" v-labels>
          <thead>
            <tr>
              <th>用户 ID</th>
              <th>SteamID / 好友码</th>
              <th>默认账号</th>
              <th>登录状态</th>
              <th>绑定时间</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in data.rows" :key="row.id">
              <td>
                <button class="row link" title="查看订阅" @click="go('subscriptions', row.userId)">
                  {{ row.userId }}
                  <ChevronRight />
                </button>
              </td>
              <td>
                <button class="row mono" title="复制 SteamID" @click="copy(row.steamId)">
                  {{ row.steamId }}
                  <Copy />
                </button>
                <small>{{ row.friend }}</small>
              </td>
              <td>
                <span v-if="row.isBind" class="tag yellow">默认账号</span>
                <button v-else class="link" :disabled="session.demo" @click="edit(row, 'switch')">
                  设为默认
                </button>
              </td>
              <td>
                <span class="tag" :class="{ green: row.loggedIn }">
                  {{ row.loggedIn === null ? '未接入' : row.loggedIn ? '已登录' : '未登录' }}
                </span>
              </td>
              <td>{{ date(row.createdAt) }}</td>
              <td>
                <button class="danger-text" :disabled="session.demo || busy" @click="edit(row, 'unbind')">
                  解绑
                </button>
              </td>
            </tr>
          </tbody>
        </table>
        <table v-else-if="logs" v-labels>
          <thead>
            <tr>
              <th>时间</th>
              <th>操作者</th>
              <th>操作</th>
              <th>对象</th>
              <th>结果</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in data.rows" :key="row.id">
              <td>{{ new Date(row.time).toLocaleString('zh-CN', { hour12: false }) }}</td>
              <td>{{ row.owner }}</td>
              <td>{{ row.action }}</td>
              <td>{{ row.target }}</td>
              <td>
                <span class="tag" :class="row.ok ? 'green' : 'red'">{{ row.ok ? '成功' : '失败' }}</span>
              </td>
            </tr>
          </tbody>
        </table>
        <table v-else v-labels>
          <thead>
            <tr>
              <th>群号 / 机器人</th>
              <th v-if="type !== 'price'">用户 ID</th>
              <th>{{ type === 'price' ? 'AppID' : 'SteamID' }}</th>
              <template v-if="type === 'personal'">
                <th v-for="label in flags" :key="label">{{ label }}</th>
              </template>
              <th v-else>{{ type === 'price' ? '最近推送' : '订阅时间' }}</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in data.rows" :key="row.id">
              <td>
                {{ row.groupId }}
                <small>{{ row.botId }}</small>
              </td>
              <td v-if="type !== 'price'">{{ row.userId === '0' ? '未绑定' : row.userId }}</td>
              <td class="mono">{{ row.steamId || row.appid }}</td>
              <template v-if="type === 'personal'">
                <td v-for="(label, key) in flags" :key="key">
                  <button
                    role="switch"
                    :aria-checked="!!row[key]"
                    :aria-label="row.steamId + label + '推送'"
                    class="switch"
                    :disabled="session.demo || busy"
                    @click="modify(row, key)"
                  ></button>
                </td>
              </template>
              <td v-else>{{ date(type === 'price' ? row.lastTime * 1000 : row.createdAt) }}</td>
              <td>
                <button
                  class="icon-btn danger-text"
                  title="删除订阅"
                  aria-label="删除订阅"
                  :disabled="session.demo || busy"
                  @click="modify(row)"
                >
                  <Trash2 />
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <Pager :page="data.page" :total="data.total" :size="data.size" @page="load({ page: $event })" />
    </section>
    <dialog class="dialog confirm" ref="popup" aria-labelledby="subscription-title">
      <form class="stack" @submit.prevent="submit">
        <div class="between">
          <h2 id="subscription-title">
            {{ mode === 'cleanup' ? '预览退群清理' : '新增' + types[type] + '订阅' }}
          </h2>
          <button type="button" class="icon-btn" aria-label="关闭" @click="popup.close()"><X /></button>
        </div>
        <p class="sub">
          使用机器人 {{ session.bot }} 核实成员。{{
            mode === 'cleanup'
              ? '先预览再清理。只处理该群的个人和家庭库存订阅，名单不可用时不执行。'
              : '本次操作将为该群开启实际推送。'
          }}
        </p>
        <label>
          群号
          <input
            v-model.trim="next.groupId"
            :disabled="fetching"
            required
            placeholder="输入机器人所在的群号"
            maxlength="64"
            autofocus
          />
        </label>
        <template v-if="mode === 'create'">
          <label>
            {{ type === 'price' ? '游戏 AppID' : '已绑定群友的 SteamID 或好友码' }}
            <input v-model.trim="next.target" inputmode="numeric" pattern="[0-9]{1,20}" required />
          </label>
          <label v-if="type === 'personal'">
            提醒类型
            <select v-model="next.flag">
              <option v-for="(name, key) in flags" :value="key" :key="key">{{ name }}</option>
            </select>
          </label>
        </template>
        <p v-if="issue" class="danger-text" role="alert">{{ issue }}</p>
        <div class="actions">
          <button type="button" class="btn" @click="popup.close()">取消</button>
          <button type="submit" class="btn primary" :disabled="busy || fetching">
            {{ mode === 'create' ? '确认订阅' : fetching ? '正在核对…' : '预览清理范围' }}
          </button>
        </div>
      </form>
    </dialog>
    <dialog class="dialog confirm" ref="editor" aria-labelledby="add-title">
      <form class="stack" @submit.prevent="bind">
        <div class="between">
          <h2 id="add-title">添加绑定</h2>
          <button type="button" class="icon-btn" aria-label="关闭" @click="editor.close()"><X /></button>
        </div>
        <p class="sub">该账号会成为用户的默认账号。网页绑定不创建群订阅，也不会跳过 DLC 的绑定验证。</p>
        <label>
          用户 ID
          <input
            v-model.trim="form.userId"
            required
            placeholder="聊天平台上的用户 ID"
            maxlength="64"
            autofocus
          />
        </label>
        <label>
          SteamID 或好友码
          <input
            v-model.trim="form.steamId"
            required
            inputmode="numeric"
            pattern="[0-9]{1,20}"
            placeholder="例如 899579867"
          />
        </label>
        <div class="actions">
          <button type="button" class="btn" @click="editor.close()">取消</button>
          <button class="btn primary" :disabled="busy">确认绑定</button>
        </div>
      </form>
    </dialog>
  </div>
</template>
