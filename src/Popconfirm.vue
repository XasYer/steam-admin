<script setup>
import { nextTick, ref, useId, watch } from 'vue'
import { CircleAlert, CircleHelp } from '@lucide/vue'

const props = defineProps({ label: String, title: String, note: String, danger: Boolean, disabled: Boolean })
const emit = defineEmits(['confirm'])
const id = useId()
const trigger = ref()
const panel = ref()
const cancel = ref()
const open = ref(false)

function close(restore = false) {
  open.value = false
  if (restore) trigger.value?.focus({ preventScroll: true })
}
function accept() {
  if (!open.value || props.disabled) return
  close(true)
  emit('confirm')
}

// 卡片可能位于滚动区边缘。确认框随按钮移动，空间不足时翻到另一侧。
function place() {
  const el = panel.value
  const button = trigger.value
  if (!el || !button) return
  // stable 滚动条的预留宽度不一定从根元素 clientWidth 中扣除。
  const width = document.body.clientWidth
  const height = document.documentElement.clientHeight
  // 浏览器截图或折叠窗口时可能短暂将可用尺寸设为 0 × 1，恢复后再判断按钮是否滚出了视口。
  if (width <= 1 || height <= 1) return
  const b = button.getBoundingClientRect()
  if (b.bottom <= 0 || b.top >= height || b.right <= 0 || b.left >= width) return close()
  const gap = 11
  const center = b.left + b.width / 2
  const left = Math.max(gap, Math.min(center - el.offsetWidth / 2, width - el.offsetWidth - gap))
  const above = b.top > height - b.bottom && b.bottom + el.offsetHeight + gap * 2 > height
  const top = above ? b.top - el.offsetHeight - gap : b.bottom + gap
  el.dataset.side = above ? 'above' : 'below'
  el.style.left = left + 'px'
  el.style.top = Math.max(gap, Math.min(top, height - el.offsetHeight - gap)) + 'px'
  el.style.setProperty('--tip', Math.max(18, Math.min(center - left, el.offsetWidth - 18)) + 'px')
}

watch(
  () => props.disabled,
  (disabled) => {
    if (disabled) close()
  }
)
watch(open, async (active, _, cleanup) => {
  if (!active) return
  function outside(event) {
    if (!panel.value?.contains(event.target) && !trigger.value?.contains(event.target)) close()
  }
  const events = [
    [document, 'pointerdown', outside],
    [document, 'focusin', outside],
    [window, 'scroll', place],
    [window, 'resize', place]
  ]
  for (const [node, name, handler] of events) node.addEventListener(name, handler, true)
  cleanup(() => {
    for (const [node, name, handler] of events) node.removeEventListener(name, handler, true)
  })
  await nextTick()
  place()
  if (open.value) cancel.value?.focus({ preventScroll: true })
})
</script>

<template>
  <button
    ref="trigger"
    class="btn sm"
    type="button"
    aria-haspopup="dialog"
    :aria-expanded="open"
    :aria-controls="open ? id : undefined"
    :disabled="disabled"
    @click="open = !open"
    @keydown.esc.stop="close(true)"
  >
    {{ label }}
  </button>
  <Teleport to="body">
    <div
      v-if="open"
      ref="panel"
      :id="id"
      class="popconfirm"
      role="dialog"
      :aria-labelledby="id + '-title'"
      :aria-describedby="id + '-note'"
      @keydown.esc.stop.prevent="close(true)"
    >
      <div class="row">
        <CircleAlert v-if="danger" class="danger-text" /><CircleHelp v-else />
        <b :id="id + '-title'">{{ title }}</b>
      </div>
      <p :id="id + '-note'" class="sub">{{ note }}</p>
      <div class="actions">
        <button ref="cancel" class="btn sm" type="button" @click="close(true)">取消</button>
        <button class="btn sm" type="button" :class="danger ? 'danger' : 'primary'" @click="accept">
          确认{{ label }}
        </button>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.popconfirm {
  position: fixed;
  z-index: 110;
  width: min(304px, calc(100% - 22px));
  padding: 15px 16px;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--paper);
  box-shadow:
    0 7px 32px #3026351c,
    0 2px 6px #3026350d;
}
.popconfirm::before {
  position: absolute;
  content: '';
  width: 12px;
  height: 12px;
  left: var(--tip);
  top: -1px;
  background: var(--paper);
  border-top: 1px solid var(--border);
  border-left: 1px solid var(--border);
  transform: translate(-50%, -50%) rotate(45deg);
}
.popconfirm[data-side='above']::before {
  top: 100%;
  transform: translate(-50%, -50%) rotate(225deg);
}
.row {
  align-items: flex-start;
  overflow-wrap: anywhere;
}
.row svg {
  margin-top: 2px;
}
.sub {
  font-size: 13px;
  margin: 5px 0 14px 27px;
}
.actions {
  gap: 8px;
}
</style>
