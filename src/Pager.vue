<script setup>
import { computed } from 'vue'
import { ChevronLeft, ChevronRight } from '@lucide/vue'
import { fmt } from './state.js'
const props = defineProps({ page: Number, total: Number, size: Number })
const emit = defineEmits(['page'])
const pages = computed(() => Math.max(1, Math.ceil(props.total / props.size)))
</script>
<template>
  <div class="pager between">
    <span class="sub">共 {{ fmt(total) }} 条</span>
    <div class="row">
      <button class="btn sm" :disabled="page <= 1" aria-label="上一页" @click="emit('page', page - 1)">
        <ChevronLeft />
      </button>
      <span>{{ page }} / {{ pages }}</span>
      <button class="btn sm" :disabled="page >= pages" aria-label="下一页" @click="emit('page', page + 1)">
        <ChevronRight />
      </button>
    </div>
  </div>
</template>
