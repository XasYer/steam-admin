<script setup>
import { ref } from 'vue'
import { KeyRound, ArrowRight, Copy, ShieldCheck, BookOpen, LoaderCircle } from '@lucide/vue'
import { login, loginCode as code, moved, adminUpdate, copy, docsURL } from './state.js'
import Mascot from './Mascot.vue'
const pending = ref(false)
const error = ref('')
async function submit() {
  if (pending.value || moved.value || !code.value) return
  pending.value = true
  error.value = ''
  try {
    await login(code.value)
  } catch (err) {
    error.value = err.message
    code.value = ''
  } finally {
    pending.value = false
  }
}
</script>
<template>
  <main class="login-page">
    <div class="login-box surface">
      <section class="login-art dotted">
        <div class="brand">
          <Mascot face />
          Steam Plugin
        </div>
        <div>
          <h2>欢迎回来！</h2>
          <p>在这里管理你的 Steam 插件。</p>
        </div>
        <Mascot desk />
      </section>
      <form class="login-form" @submit.prevent="submit">
        <div class="tile-icon violet"><KeyRound /></div>
        <h1>{{ moved ? '后台地址已更新' : '登录管理后台' }}</h1>
        <p v-if="moved" class="sub">设置已保存，旧会话已退出。请私聊机器人，从新回复的地址重新登录。</p>
        <p v-else-if="adminUpdate === 'updated'" class="sub" role="status">
          后台已更新。请私聊机器人获取新的登录码。
        </p>
        <p v-else-if="adminUpdate === 'failed'" class="sub" role="alert">
          更新失败，后台已重新启动。请重新登录查看操作记录，并检查机器人日志。
        </p>
        <p v-else class="sub">用主人账号私聊机器人获取一次性登录码。</p>
        <button type="button" class="copy-command between" @click="copy('#steam后台')">
          <code>#steam后台</code>
          <Copy />
        </button>
        <template v-if="!moved">
          <label for="code">一次性登录码</label>
          <input
            id="code"
            v-model.trim="code"
            required
            placeholder="XXXX-XXXX-XXXX"
            autocomplete="one-time-code"
            spellcheck="false"
            maxlength="18"
            autofocus
          />
          <small v-if="error" role="alert" class="red">{{ error }}</small>
          <button class="btn dark" :disabled="pending || !code">
            <LoaderCircle v-if="pending" class="spin" />
            进入后台
            <ArrowRight />
          </button>
        </template>
        <div class="between">
          <span class="row sub">
            <ShieldCheck />
            有效期见私聊
          </span>
          <a :href="docsURL + 'guide/admin/'" class="row link" target="_blank" rel="noopener">
            <BookOpen />
            登录帮助
          </a>
        </div>
      </form>
    </div>
  </main>
</template>
