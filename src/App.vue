<script setup>
import { onMounted, ref, watch, nextTick } from 'vue'
import {
  Menu,
  X,
  BookOpen,
  LogOut,
  RotateCw,
  LoaderCircle,
  CircleAlert,
  CircleCheck,
  ChevronRight,
  ShieldCheck,
  ArrowUpRight
} from '@lucide/vue'
import {
  nav,
  session,
  toast,
  toastTarget,
  boot,
  booting,
  load,
  active,
  current,
  data,
  busy,
  error,
  loading,
  dirty,
  go,
  ask,
  logout,
  modal,
  answer,
  docsURL
} from './state.js'
import Mascot from './Mascot.vue'
import SignIn from './SignIn.vue'
import Overview from './Overview.vue'
import Records from './Records.vue'
import Analytics from './Analytics.vue'
import Settings from './Settings.vue'
import Management from './Management.vue'
import Diagnostics from './Diagnostics.vue'

const Login = import.meta.env.MODE === 'pages' ? null : SignIn
const guide = import.meta.env.MODE === 'pages' ? import.meta.env.BASE_URL + 'guide/' : docsURL
const views = {
  overview: Overview,
  users: Records,
  subscriptions: Records,
  history: Records,
  stats: Analytics,
  usage: Analytics,
  settings: Settings,
  tasks: Management,
  dlcs: Management,
  services: Management,
  diagnostics: Diagnostics
}
const drawer = ref(false)
const dialog = ref()
const confirmText = ref('')
async function refresh() {
  if (
    dirty.value &&
    !(await ask('重新加载设置？', '未保存的修改将被丢弃。', { label: '重新加载', danger: true }))
  )
    return
  dirty.value = false
  await load()
}
watch(modal, async value => {
  confirmText.value = ''
  if (!value) return dialog.value?.close()
  await nextTick()
  dialog.value.showModal()
})
onMounted(boot)
function navigate(page) {
  drawer.value = false
  go(page)
}
</script>

<template>
  <div v-if="booting" class="login-page"><LoaderCircle class="spin" /></div>
  <template v-else-if="!session">
    <Login v-if="Login" />
    <main v-else class="login-page">无法加载只读演示，请刷新页面后重试。</main>
  </template>
  <div v-else class="shell" @keydown.esc="drawer = false">
    <button v-if="drawer" class="nav-shade" aria-label="关闭导航" @click="drawer = false"></button>
    <aside class="sidebar" :class="{ open: drawer }">
      <div class="between">
        <button class="brand" @click="navigate('overview')">
          <Mascot face />
          <span>
            Steam Plugin
            <small>管理后台</small>
          </span>
        </button>
        <button class="icon-btn mobile" aria-label="关闭导航" @click="drawer = false"><X /></button>
      </div>
      <nav aria-label="后台导航">
        <template v-for="[id, name, icon, group] in nav" :key="id">
          <div v-if="group" class="nav-group">{{ group }}</div>
          <button :aria-current="current === id ? 'page' : undefined" class="nav-link" @click="navigate(id)">
            <component :is="icon" />
            {{ name }}
            <span v-if="current === id" class="nav-mark"></span>
          </button>
        </template>
      </nav>
      <div class="identity">
        <div class="row">
          <span class="avatar"><ShieldCheck /></span>
          <div>
            <strong>{{ session.demo ? '模拟账号' : '机器人主人' }}</strong>
            <small>{{ session.owner }}</small>
          </div>
        </div>
        <button v-if="!session.demo" title="退出登录" aria-label="退出登录" class="icon-btn" @click="logout">
          <LogOut />
        </button>
      </div>
    </aside>
    <div class="workspace">
      <header class="topbar">
        <div class="row">
          <button class="icon-btn mobile" aria-label="打开导航" @click="drawer = true"><Menu /></button>
          <span class="breadcrumb">
            管理后台
            <ChevronRight />
          </span>
          <b>{{ active[1] }}</b>
        </div>
        <div class="row">
          <span
            v-if="session.demo"
            class="tag yellow preview-badge"
            title="使用模拟数据，不连接机器人或保存修改"
            >只读演示</span
          >
          <button
            class="btn text"
            :disabled="loading || busy"
            title="刷新数据"
            aria-label="刷新数据"
            @click="refresh"
          >
            <RotateCw :class="{ spin: loading }" />
            <span>刷新</span>
          </button>
          <a class="btn" :href="(session.demo && session.docs) || guide" target="_blank" rel="noopener">
            <BookOpen />
            使用文档
            <ArrowUpRight />
          </a>
        </div>
      </header>
      <main class="content" :aria-busy="loading">
        <div v-if="error" class="surface empty stack">
          <CircleAlert />
          {{ error }}
          <button class="btn" @click="refresh">重新加载</button>
        </div>
        <component v-else-if="data" :is="views[current]" :key="current" />
        <div v-else class="empty">
          <LoaderCircle class="spin" />
          正在加载
        </div>
      </main>
    </div>
  </div>
  <dialog ref="dialog" class="dialog confirm" aria-labelledby="confirm-title" @cancel.prevent="answer(false)">
    <form v-if="modal" @submit.prevent="answer(true)">
      <div class="between">
        <span class="tile-icon" :class="modal.danger ? 'red' : 'yellow'">
          <CircleAlert v-if="modal.danger" />
          <ShieldCheck v-else />
        </span>
        <button type="button" class="icon-btn" aria-label="关闭" @click="answer(false)"><X /></button>
      </div>
      <h2 id="confirm-title">{{ modal.title }}</h2>
      <p class="sub">{{ modal.text }}</p>
      <label v-if="modal.match" class="stack">
        请输入 {{ modal.match }} 确认
        <input v-model.trim="confirmText" required autocomplete="off" />
      </label>
      <div class="actions">
        <button class="btn" type="button" autofocus @click="answer(false)">取消</button>
        <button
          class="btn"
          :class="modal.danger ? 'danger' : 'primary'"
          :disabled="!!modal.match && confirmText !== modal.match"
        >
          {{ modal.label || '确认' }}
        </button>
      </div>
    </form>
  </dialog>
  <Teleport :to="toastTarget">
    <div v-if="toast" role="status" class="toast" :class="{ error: toast.bad }">
      <CircleAlert v-if="toast.bad" />
      <CircleCheck v-else />
      {{ toast.text }}
    </div>
  </Teleport>
</template>
