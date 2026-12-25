<script setup lang="ts">
/**
 * 4443 按需滑动拼图验证弹窗。
 *
 * 不提供身份认证，也不在常规业务流程中出现：只有自动化高频探测触发网关
 * X-Captcha-Required 时才会弹出。缺口坐标由服务端 Redis 保存并一次性核销，
 * 前端只负责渲染拼图与采集拖动轨迹。
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'

const emit = defineEmits<{ (e: 'done', ok: boolean): void }>()

const WIDTH = 300
const HEIGHT = 150
const PIECE_WIDTH = 54
const MAX_OFFSET = WIDTH - PIECE_WIDTH

const bgImage = ref('')
const pieceImage = ref('')
const challengeToken = ref('')
const offset = ref(0)
const dragging = ref(false)
const loading = ref(true)
const verifying = ref(false)
const message = ref('按住滑块拖动，将拼图对准缺口')

let startedAt = 0
let startClientX = 0
let startOffset = 0
let track: number[] = []
let reloadTimer: ReturnType<typeof setTimeout> | null = null

async function loadChallenge() {
  loading.value = true
  message.value = '按住滑块拖动，将拼图对准缺口'
  offset.value = 0
  challengeToken.value = ''
  try {
    const res = await fetch('/api/captcha/challenge', { credentials: 'include' })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || !data?.challenge_token) {
      message.value = data?.detail || '验证码加载失败，请稍后重试'
      return
    }
    bgImage.value = data.bg_image
    pieceImage.value = data.piece_image
    challengeToken.value = data.challenge_token
  } catch {
    message.value = '验证码加载失败，请检查网络'
  } finally {
    loading.value = false
  }
}

function onPointerDown(e: PointerEvent) {
  if (loading.value || verifying.value || !challengeToken.value) return
  dragging.value = true
  startedAt = Date.now()
  startClientX = e.clientX
  startOffset = offset.value
  track = [0, Math.round(offset.value)]
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
}

function onPointerMove(e: PointerEvent) {
  if (!dragging.value) return
  const next = Math.max(0, Math.min(MAX_OFFSET, startOffset + e.clientX - startClientX))
  offset.value = next
  const elapsed = Date.now() - startedAt
  const last = track[track.length - 1]
  if (track.length < 2 || elapsed > last) {
    track.push(elapsed, Math.round(next))
  }
}

async function onPointerUp() {
  if (!dragging.value) return
  dragging.value = false
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)

  const durationMs = Date.now() - startedAt
  const finalX = Math.round(offset.value)
  if (finalX < 5 || !challengeToken.value) {
    offset.value = 0
    return
  }

  verifying.value = true
  message.value = '正在验证…'
  try {
    const res = await fetch('/api/captcha/verify', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        challenge_token: challengeToken.value,
        x: finalX,
        duration_ms: durationMs,
        track,
      }),
    })
    const data = await res.json().catch(() => ({}))
    if (res.ok && data?.verified) {
      emit('done', true)
      return
    }
    message.value = data?.detail || '验证未通过，请重试'
    reloadTimer = setTimeout(() => void loadChallenge(), 400)
  } catch {
    message.value = '验证请求失败，请重试'
    reloadTimer = setTimeout(() => void loadChallenge(), 400)
  } finally {
    verifying.value = false
  }
}

onMounted(() => void loadChallenge())
onBeforeUnmount(() => {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  if (reloadTimer) clearTimeout(reloadTimer)
})
</script>

<template>
  <div class="captcha-mask" role="dialog" aria-modal="true" aria-label="滑动验证">
    <div class="captcha-card">
      <div class="captcha-head">
        <span>安全验证</span>
        <button type="button" class="captcha-close" aria-label="关闭" @click="emit('done', false)">×</button>
      </div>
      <p class="captcha-tip">{{ message }}</p>
      <div class="captcha-puzzle" :style="{ width: `${WIDTH}px`, height: `${HEIGHT}px` }">
        <img v-if="bgImage" :src="bgImage" alt="验证背景" class="captcha-bg" />
        <img
          v-if="pieceImage && bgImage"
          :src="pieceImage"
          alt="滑块拼图"
          class="captcha-piece"
          :style="{ left: `${offset}px` }"
        />
        <div v-if="loading" class="captcha-loading">加载中…</div>
      </div>
      <div class="captcha-track" :style="{ width: `${WIDTH}px` }">
        <div class="captcha-track-fill" :style="{ width: `${offset + 44}px` }" />
        <span class="captcha-track-label">向右拖动完成拼图</span>
        <button
          type="button"
          class="captcha-handle"
          :style="{ left: `${offset}px` }"
          @pointerdown.prevent="onPointerDown"
        >
          ≫
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.captcha-mask {
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgb(0 0 0 / 45%);
}

.captcha-card {
  padding: 18px 20px 20px;
  border-radius: 10px;
  background: #fff;
  box-shadow: 0 12px 40px rgb(0 0 0 / 22%);
  color: #1f2329;
  user-select: none;
}

.captcha-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 15px;
  font-weight: 600;
}

.captcha-close {
  border: none;
  background: transparent;
  color: #646a73;
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
}

.captcha-tip {
  margin: 8px 0 10px;
  font-size: 12px;
  color: #646a73;
}

.captcha-puzzle {
  position: relative;
  overflow: hidden;
  border-radius: 6px;
  background: #eef0f3;
}

.captcha-bg,
.captcha-piece {
  position: absolute;
  top: 0;
  display: block;
  pointer-events: none;
}

.captcha-piece {
  width: 54px;
  height: 150px;
}

.captcha-loading {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  color: #646a73;
  background: rgb(255 255 255 / 70%);
}

.captcha-track {
  position: relative;
  height: 44px;
  margin-top: 12px;
  border: 1px solid #dcdfe6;
  border-radius: 6px;
  background: #f5f7fa;
  overflow: hidden;
}

.captcha-track-fill {
  position: absolute;
  top: 0;
  left: 0;
  height: 100%;
  background: #d6e9ff;
}

.captcha-track-label {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  color: #8f959e;
  pointer-events: none;
}

.captcha-handle {
  position: absolute;
  top: 0;
  width: 44px;
  height: 42px;
  border: none;
  border-radius: 5px;
  background: #3370ff;
  color: #fff;
  font-size: 18px;
  cursor: grab;
  touch-action: none;
}
</style>
