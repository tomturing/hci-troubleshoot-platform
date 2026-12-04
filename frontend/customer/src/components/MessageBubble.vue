<script setup lang="ts">
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import { ElMessage } from 'element-plus'
// 气泡内图标统一使用 Element Plus 图标组件（内联 SVG），不依赖终端用户系统 emoji 字体
import {
  Aim,
  ArrowDown,
  ArrowRight,
  Document,
  EditPen,
  InfoFilled,
  Monitor,
  QuestionFilled,
  Search,
  Select,
  Setting,
  Tools,
  Warning,
} from '@element-plus/icons-vue'
import type { ChatMessage } from '@/stores/chat'
import { useChatStore } from '@/stores/chat'
import { renderMarkdown, isCommandLanguage } from '@/utils/markdown'
import { inferRiskLevel } from '@/utils/commandRisk'
import { normalizeToolEvent } from '@/utils/toolEvent'
import CommandBlock from './CommandBlock.vue'
import InteractiveOptions from './InteractiveOptions.vue'

const props = defineProps<{ message: ChatMessage }>()

const chatStore = useChatStore()

// ─── qkv_vm_console 结果卡辅助 ─────────────────────────────────────────
const vmConsoleThumbnails = ref<Record<string, string>>({})
const thumbnailController = new AbortController()

/** 授权加载截图缩略图（会话鉴权 + 服务端审计），不暴露公网固定 URL。 */
function loadVmConsoleThumbnail(artifactId: string) {
  if (!artifactId || vmConsoleThumbnails.value[artifactId] !== undefined) return
  vmConsoleThumbnails.value[artifactId] = ''
  const convId = chatStore.conversationId
  if (!convId) return
  // 身份靠服务端签发的 HttpOnly Cookie（同源自动携带），网关 require_user 校验后签名注入 X-Client-ID，
  // 下游 conversation-service 做工单归属校验；不再使用 MVP 阶段的占位符 token。
  fetch(`/api/conversations/${convId}/vm-console-artifacts/${artifactId}`, {
    credentials: 'same-origin',
    signal: thumbnailController.signal,
  })
    .then(async (resp) => {
      if (!resp.ok) return
      const blob = await resp.blob()
      if (thumbnailController.signal.aborted) return
      vmConsoleThumbnails.value[artifactId] = URL.createObjectURL(blob)
    })
    .catch(() => { /* 缩略图加载失败不影响结果卡元数据展示 */ })
}

function vmConsoleThumbnail(artifactId: string): string {
  if (!artifactId) return ''
  if (!(artifactId in vmConsoleThumbnails.value)) loadVmConsoleThumbnail(artifactId)
  return vmConsoleThumbnails.value[artifactId] || ''
}

function vmConsoleStateTagType(state: string): 'success' | 'warning' | 'danger' | 'info' {
  if (state === 'desktop' || state === 'login_prompt') return 'success'
  if (state === 'kernel_panic' || state === 'bsod' || state === 'black_screen') return 'danger'
  if (state === 'booting' || state === 'installer_error' || state === 'application_error') return 'warning'
  return 'info'
}

/** qkv_effect 三态判定词表（effect-verdict-v1）：禁止向两侧坍缩的展示口径。 */
function effectVerdictTagType(verdict: string): 'success' | 'warning' | 'danger' | 'info' {
  if (verdict === 'achieved') return 'success'
  if (verdict === 'not_achieved') return 'danger'
  return 'warning' // inconclusive：观察不足，不是失败也不是成功
}
function effectVerdictLabel(verdict: string): string {
  if (verdict === 'achieved') return '已达预期'
  if (verdict === 'not_achieved') return '未达预期'
  return '观察不足'
}

function effectProgressLabel(state: string): string {
  return {
    baseline: '已建立首个观测快照',
    in_progress: '观测输出仍在变化，任务仍在推进',
    stalled: '观测输出持续未变化，任务已停滞',
    achieved: '已达到预期效果',
  }[state] || ''
}

const isUser = computed(() => props.message.role === 'user')
const isSystem = computed(() => props.message.role === 'system')
const isAssistant = computed(() => props.message.role === 'assistant')
const isDivider = computed(() => isSystem.value && props.message.content.includes('────'))

interface SemanticEntryCandidate {
  kbd_id?: string
  support_id?: string
  title?: string
  diagnosis_capability?: string
  matched_positive_anchors?: string[]
  manual_evidence_fields?: Array<{
    id: string
    label: string
    required?: boolean
    input_type?: 'text' | 'textarea'
    placeholder?: string
  }>
  recommendation_conclusion?: string
  problem_excerpt?: string
  resource_revision?: { revision?: number }
  recommendation_solution?: string
  recommendation_facts?: Array<{ question: string; answer: string }>
}

interface SemanticEntryMetadata {
  decision?: string
  reason?: string
  candidates: SemanticEntryCandidate[]
  next_action?: { type: 'semantic_disambiguation'; question_id: string; question: string; choices: Array<{ id: string; label: string }> } | null
}

const semanticEntry = computed<SemanticEntryMetadata | null>(() => {
  const raw = props.message.metadata?.semantic_entry
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  const candidates = Array.isArray(value.candidates)
    ? value.candidates.filter((candidate): candidate is SemanticEntryCandidate => Boolean(candidate && typeof candidate === 'object'))
    : []
  return candidates.length > 0
    ? { decision: String(value.decision || ''), reason: String(value.reason || ''), candidates, next_action: value.next_action as SemanticEntryMetadata['next_action'] }
    : null
})

const semanticEvidenceInputs = ref<Record<string, string>>({})
const semanticEvidenceSubmitting = ref<string | null>(null)

function semanticEvidenceKey(candidate: SemanticEntryCandidate, fieldId: string): string {
  return `${candidate.kbd_id || candidate.support_id || candidate.title || 'semantic'}:${fieldId}`
}

async function submitSemanticEvidence(candidate: SemanticEntryCandidate) {
  const candidateId = candidate.kbd_id || candidate.support_id
  const fields = candidate.manual_evidence_fields || []
  if (!candidateId || fields.length === 0 || semanticEvidenceSubmitting.value) return
  const values = Object.fromEntries(
    fields
      .map(field => [field.id, (semanticEvidenceInputs.value[semanticEvidenceKey(candidate, field.id)] || '').trim()])
      .filter(([, value]) => Boolean(value)),
  )
  if (Object.keys(values).length === 0) return
  semanticEvidenceSubmitting.value = candidateId
  try {
    const summary = fields
      .filter(field => values[field.id])
      .map(field => `${field.label}：${values[field.id]}`)
      .join('；')
    await chatStore.sendMessage(`补充证据：${summary}`, {
      kind: 'semantic_evidence_response',
      candidateId,
      values,
      sourceMessageId: props.message.id,
    })
  } finally {
    semanticEvidenceSubmitting.value = null
  }
}

const semanticClarificationSubmitting = ref(false)
async function submitSemanticClarification(questionId: string, choiceId: string, label: string) {
  if (semanticClarificationSubmitting.value) return
  semanticClarificationSubmitting.value = true
  try {
    await chatStore.sendMessage(label, {
      kind: 'semantic_clarification_response',
      questionId,
      choiceId,
      sourceMessageId: props.message.id,
    })
  } finally {
    semanticClarificationSubmitting.value = false
  }
}

/** 已复制状态 */
const copiedMessage = ref(false)
async function copyContent() {
  const text = props.message.content
  const copied = await copyToClipboard(text)
  if (!copied) {
    return
  }
  copiedMessage.value = true
  setTimeout(() => (copiedMessage.value = false), 2000)
}

/** 复制到剪贴板（兼容非安全上下文） */
async function copyToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch (e) {
      console.warn('复制失败:', e)
      return false
    }
  } else {
    // 非安全上下文降级：使用 textarea + execCommand
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    try {
      document.execCommand('copy')
      return true
    } catch (e) {
      console.warn('复制失败:', e)
      return false
    }
    finally {
      document.body.removeChild(textarea)
    }
  }
}

/** 格式化时间 */
function formatTime(d: Date) {
  return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
}

/**
 * 提取消息中的命令块并拆分内容
 * 返回片段数组，每个片段可以是普通文本或命令块
 */
interface ContentSegment {
  id: string
  type: 'text' | 'command'
  content: string
  language?: string
  /** 命令风险等级（由 inferRiskLevel 计算） */
  riskLevel?: 'none' | 'readonly' | 'caution' | 'danger'
}

import { marked } from 'marked'

const reasoningContent = computed(() => {
  const content = props.message.content
  if (!content) return ''
  const startTag = '<reasoning>'
  const endTag = '</reasoning>'
  const startIndex = content.indexOf(startTag)
  const endIndex = content.indexOf(endTag)
  if (startIndex !== -1 && endIndex !== -1 && endIndex > startIndex) {
    return content.substring(startIndex + startTag.length, endIndex).trim()
  }
  if (startIndex !== -1 && endIndex === -1) {
    return content.substring(startIndex + startTag.length).trim()
  }
  return ''
})

const cleanContent = computed(() => {
  const content = props.message.content
  if (!content) return ''
  const startTag = '<reasoning>'
  const endTag = '</reasoning>'
  const startIndex = content.indexOf(startTag)
  const endIndex = content.indexOf(endTag)
  if (startIndex !== -1 && endIndex !== -1 && endIndex > startIndex) {
    return (content.substring(0, startIndex) + content.substring(endIndex + endTag.length)).trim()
  }
  if (startIndex !== -1 && endIndex === -1) {
    return content.substring(0, startIndex).trim()
  }
  return content
})

const contentSegments = computed<ContentSegment[]>(() => {
  const text = cleanContent.value
  if (!text) return []

  // 使用成熟的 Markdown Lexer 提取 AST（完美处理未闭合标签或代码块等情况）
  const tokens = marked.lexer(text)
  const segments: ContentSegment[] = []
  
  let textBuffer = ''
  function flushText() {
    if (textBuffer) {
      segments.push({
        id: `text-${segments.length}`,
        type: 'text',
        content: textBuffer,
      })
      textBuffer = ''
    }
  }

  for (const token of Object.values(tokens)) {
    // 判断是否为支持的命令块（需处理 parser 解析出的未定义语言以及各种边界）
    if (token.type === 'code' && isCommandLanguage(token.lang || '')) {
      // 遇到命令块，先把之前累积的普通文本作为一个 segment 冲刷掉
      flushText()
      
      const commands = splitCommands(token.text)
      for (const cmd of commands) {
        segments.push({
          id: `command-${segments.length}`,
          type: 'command',
          content: cmd,
          language: token.lang,
          riskLevel: inferRiskLevel(cmd),
        })
      }
    } else {
      // 不是命令块，把 raw 内容累积起来，后面统一交给 renderMarkdown 渲染
      // raw 是最原始未更改的 markdown 源码，从而 100% 保持 markdown 上下文不断裂
      textBuffer += ('raw' in token) ? (token.raw as string) : ''
    }
  }
  
  // 补上剩余未冲刷的文本
  flushText()

  return segments
})

/**
 * 拆分命令块
 * 为避免误拆分多行脚本，默认保持整块发送
 * @param code 原始代码内容
 * @returns 命令数组
 */
function splitCommands(code: string): string[] {
  const normalized = code.trimEnd()
  return normalized ? [normalized] : []
}

/**
 * 生成命令描述
 * 基于命令内容生成简单说明
 * @param command 命令内容
 * @returns 命令描述
 */
function generateDescription(command: string): string {
  const lowerCmd = command.toLowerCase().trim()
  const firstWord = lowerCmd.split(/\s+/)[0]

  // 常见命令描述映射
  const descriptions: Record<string, string> = {
    'ls': '列出目录内容',
    'cat': '查看文件内容',
    'ps': '查看进程状态',
    'top': '实时查看系统进程',
    'df': '查看磁盘空间使用情况',
    'du': '查看目录/文件大小',
    'free': '查看内存使用情况',
    'uptime': '查看系统运行时间',
    'dmesg': '查看内核消息',
    'journalctl': '查看系统日志',
    'systemctl': '管理系统服务',
    'service': '管理系统服务',
    'docker': '管理 Docker 容器/镜像',
    'kubectl': '管理 Kubernetes 资源',
    'ping': '测试网络连通性',
    'curl': '发送 HTTP 请求',
    'wget': '下载文件',
    'ssh': '远程登录',
    'scp': '安全复制文件',
    'tar': '打包/解包文件',
    'grep': '文本搜索',
    'awk': '文本处理',
    'sed': '流编辑器',
    'find': '查找文件',
    'chmod': '修改文件权限',
    'chown': '修改文件所有者',
    'rm': '删除文件/目录',
    'cp': '复制文件/目录',
    'mv': '移动/重命名文件',
    'mkdir': '创建目录',
    'rmdir': '删除空目录',
    'touch': '创建空文件/更新时间戳',
    'head': '查看文件开头',
    'tail': '查看文件末尾',
    'less': '分页查看文件',
    'more': '分页查看文件',
    'netstat': '查看网络连接',
    'ss': '查看 socket 统计',
    'lsof': '列出打开的文件',
    'iostat': '查看 IO 统计',
    'vmstat': '查看虚拟内存统计',
    'mpstat': '查看 CPU 统计',
    'sar': '系统活动报告',
  }

  return descriptions[firstWord] || ''
}

/**
 * 渲染普通文本片段
 * 将 Markdown 转换为 HTML
 * @param content 文本内容
 * @returns 渲染后的 HTML
 */
function renderTextSegment(content: string): string {
  return renderMarkdown(content)
}

// ============================================================
// 选项选择渲染（S0 候选故障 / S6 等需要用户点选的阶段）
// ============================================================

/** 圆圈数字字符集（①-⑨，覆盖常见多候选场景） */
const CIRCLED_DIGITS = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨']

interface ChoiceItem {
  label: string
  title: string
  optionId: string
  categoryCode?: string
  categoryName?: string
}

const choiceOptions = computed<ChoiceItem[]>(() => {
  const metadata = props.message.metadata as any
  if (metadata?.kind === 'choice_options') {
    return (metadata.options || []).map((opt: any, index: number) => {
      const optionId = String(opt.optionId || '')
      const title = String(opt.name || '')
      const titleMatch = title.trim().match(/^([\u4e00-\u9fa5A-Za-z0-9-]+-\d+)\s+(.+)$/)
      const stableOptionCode = optionId !== '__none__' && !/^\d+$/.test(optionId)
        ? optionId
        : undefined
      const categoryCode = String(opt.code || stableOptionCode || titleMatch?.[1] || '').trim() || undefined
      const categoryName = String(opt.categoryName || titleMatch?.[2] || '').trim() || undefined
      return {
        // 圆圈数字只是当前卡片的展示位置，不是业务身份。
        label: CIRCLED_DIGITS[index] || String(index + 1),
        title,
        optionId,
        categoryCode,
        categoryName,
      }
    })
  }
  return []
})

/** 已选选项（防止重复发送） */
const selectedChoice = ref<string | null>(null)

/**
 * 判断该消息的选项是否已经被交互过（页面刷新后仍有效）。
 * v2 优先按 sourceMessageId 和稳定 optionId 识别；旧消息兼容圆圈数字。
 */
const hasBeenInteracted = computed(() => {
  if (!choiceOptions.value.length) return false
  const msgIndex = chatStore.messages.findIndex(m => m.id === props.message.id)
  if (msgIndex === -1) return false
  const laterMessages = chatStore.messages.slice(msgIndex + 1)
  return laterMessages.some(m => {
    if (m.role !== 'user') return false
    if (m.metadata?.kind === 'intent_selection_response') {
      const sourceMessageId = String(m.metadata.sourceMessageId || '')
      return !sourceMessageId || sourceMessageId === props.message.id
    }
    return CIRCLED_DIGITS.some(d => m.content.startsWith(d))
  })
})

/** 历史交互中已选中的选项左签（用于刷新后继续高亮展示） */
const interactedChoice = computed(() => {
  if (!choiceOptions.value.length) return null
  const msgIndex = chatStore.messages.findIndex(m => m.id === props.message.id)
  if (msgIndex === -1) return null
  const laterMessages = chatStore.messages.slice(msgIndex + 1)
  const found = laterMessages.find(m => {
    if (m.role !== 'user') return false
    if (m.metadata?.kind === 'intent_selection_response') {
      const sourceMessageId = String(m.metadata.sourceMessageId || '')
      return !sourceMessageId || sourceMessageId === props.message.id
    }
    return CIRCLED_DIGITS.some(d => m.content.startsWith(d))
  })
  if (!found) return null
  if (found.metadata?.kind === 'intent_selection_response') {
    const selectedId = String(
      found.metadata.selectedCategoryCode || found.metadata.selectedOptionId || ''
    )
    return choiceOptions.value.find(
      choice => selectedId === choice.categoryCode || selectedId === choice.optionId
    )?.label ?? null
  }
  return CIRCLED_DIGITS.find(d => found.content.startsWith(d)) ?? null
})

/** 判断是否为“以上都不是”类型的选项（点击后需要正文输入） */
function isNoneOfAbove(choice: ChoiceItem): boolean {
  return choice.title.includes('以上都不是') || choice.title.includes('补充症状') || choice.title.includes('补充描述')
}

/** 待输入的选项（以上都不是流程） */
const pendingInputChoice = ref<ChoiceItem | null>(null)
/** 补充信息输入框内容 */
const freeInputText = ref('')

/** 点击选项：将选项标签作为用户消息发送 */
async function handleChoiceSelect(choice: ChoiceItem) {
  if (selectedChoice.value || hasBeenInteracted.value || chatStore.isLoading) return

  // 如果是“以上都不是”类型，展开输入框而不立即发送
  if (isNoneOfAbove(choice)) {
    pendingInputChoice.value = choice
    return
  }

  selectedChoice.value = choice.label
  await chatStore.sendMessage(choice.label, {
    kind: 'intent_selection_response',
    selectedOptionId: choice.optionId,
    selectedCategoryCode: choice.categoryCode,
    selectedCategoryName: choice.categoryName,
    isNoneOfAbove: false,
    sourceMessageId: props.message.id,
    sourceRequestId: (props.message.metadata as any)?.requestId,
  })
}

/** 提交“以上都不是”的补充描述 */
async function handleFreeInputSubmit() {
  if (!pendingInputChoice.value || !freeInputText.value.trim()) return
  const choice = pendingInputChoice.value
  const text = freeInputText.value.trim()
  selectedChoice.value = choice.label
  freeInputText.value = ''
  pendingInputChoice.value = null
  await chatStore.sendMessage(`${choice.label} ${text}`, {
    kind: 'intent_selection_response',
    selectedOptionId: choice.optionId || '__none__',
    isNoneOfAbove: true,
    freeText: text,
    sourceMessageId: props.message.id,
    sourceRequestId: (props.message.metadata as any)?.requestId,
  })
}

/** 取消补充输入 */
function cancelFreeInput() {
  pendingInputChoice.value = null
  freeInputText.value = ''
}

// ============================================================
// interactive_request 气泡渲染（ops-agent SOP 操作卡 / 信息确认卡）
// ============================================================

/** 提取 interactive_request metadata 中的 event 结构 */
const interactiveEvent = computed(() => {
  if (props.message.metadata?.kind !== 'interactive_request') return null
  return props.message.metadata.event as {
    requestId: string
    acpSessionId: string
    kind: string
    title: string
    prompt: string
    options: Array<{ optionId: string; name: string }>
    customInput: boolean
    metadata: Record<string, unknown>
    execId?: string
    inputHash?: string
    expiresAt?: string
    // vm_console_wake_confirm 专用字段
    captureId?: string
    wakeToken?: string
    message?: string
    hostNodeId?: string
    vmId?: string
    timeoutSeconds?: number
  } | null
})

/** 本地已提交标志：后端写入成功后置 true。
 * 不依赖“后续存在 interactive_response 消息”推断：流式期间
 * chatStore.sendMessage 会被 isStreaming 守卫静默吞掉（工单 Q2026101496655：
 * 用户提交 node_ip 后弹框不消失、清空输入框+已触控组合出假报错
 * 「请输入值（必填）」，导致反复重提 3 次） */
const interactiveLocalSubmitted = ref(false)

/** 当前 interactive 气泡之后是否已有用户响应（防止重复提交） */
const interactiveSubmitted = computed(() => {
  if (!interactiveEvent.value) return false
  if (interactiveLocalSubmitted.value) return true
  const msgIndex = chatStore.messages.findIndex(m => m.id === props.message.id)
  if (msgIndex === -1) return false
  return chatStore.messages.slice(msgIndex + 1).some(
    m => m.role === 'user' && m.metadata?.kind === 'interactive_response'
  )
})

/** 已选中的选项 ID（从响应消息 metadata 读取，支持刷新后恢复高亮） */
const selectedInteractiveOptionId = computed<string | null>(() => {
  if (!interactiveEvent.value) return null
  const msgIndex = chatStore.messages.findIndex(m => m.id === props.message.id)
  if (msgIndex === -1) return null
  const resp = chatStore.messages.slice(msgIndex + 1).find(
    m => m.role === 'user' && m.metadata?.kind === 'interactive_response'
  )
  return (resp?.metadata?.selectedOptionId as string) ?? null
})

const interactiveSubmitting = ref(false)
const interactiveFreeText = ref('')
const pendingInteractiveNoneChoice = ref<{ optionId: string; optionName: string } | null>(null)
const interactiveNoneSymptomText = ref('')
const submittedInteractiveIntentOptionId = ref<string | null>(null)

/** 点击选项提交 */
async function handleInteractiveOption(optionId: string, optionName: string) {
  if (interactiveSubmitting.value || interactiveSubmitted.value) return
  const ev = interactiveEvent.value
  if (!ev) return

  // ── 如果是 triage-agent 意图分类卡片（S0） ─────────────────────────
  if (ev.kind === 'intent_selection') {
    const optionIndex = ev.options.findIndex(option => option.optionId === optionId)
    const label = CIRCLED_DIGITS[optionIndex] || optionId
    if (optionId === '__none__') {
      pendingInteractiveNoneChoice.value = { optionId, optionName }
      interactiveNoneSymptomText.value = ''
      return
    }
    const categoryMatch = optionName.match(/^([\u4e00-\u9fa5A-Za-z0-9-]+-\d+)\s+(.+)$/)
    const categoryCode = !/^\d+$/.test(optionId)
      ? optionId
      : categoryMatch?.[1]

    submittedInteractiveIntentOptionId.value = optionId
    await chatStore.sendMessage(label, {
      kind: 'intent_selection_response',
      selectedOptionId: optionId,
      selectedCategoryCode: categoryCode,
      selectedCategoryName: categoryMatch?.[2],
      isNoneOfAbove: false,
      sourceMessageId: props.message.id,
      sourceRequestId: ev.requestId,
    })
    return
  }

  if (ev.kind === 'vm_console_wake_confirm') {
    // 虚拟机控制台近黑唤醒确认（sendkey down 是受控 Guest 交互，不是只读操作）。
    // 确认/拒绝都回传；超时由服务端按拒绝处理并继续基线识图。
    const confirmed = optionId === 'confirm'
    interactiveSubmitting.value = true
    try {
      const convId = chatStore.conversationId
      if (!convId) return
      const resp = await fetch(`/api/conversations/${convId}/interactive-response`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'vm_console_wake_confirm',
          request_id: ev.requestId || `vm-console-wake-${ev.captureId || Date.now()}`,
          acp_session_id: ev.acpSessionId || convId,
          outcome: { confirmed },
          metadata: {
            capture_id: ev.captureId || (ev.metadata?.capture_id as string | undefined),
            wake_token: ev.wakeToken || (ev.metadata?.wake_token as string | undefined),
          },
        }),
      })
      if (resp.ok) {
        chatStore.clearInteractiveRequest()
        chatStore.messages.push({
          id: `ir-resp-${Date.now()}`,
          role: 'user',
          content: confirmed ? '[控制台唤醒] 确认发送方向键并重新截图' : '[控制台唤醒] 拒绝唤醒，继续分析当前截图',
          timestamp: new Date(),
          metadata: { kind: 'interactive_response', selectedOptionId: optionId },
        })
      } else {
        console.warn('[interactive] 唤醒确认提交失败:', resp.status)
      }
    } finally {
      interactiveSubmitting.value = false
    }
    return
  }

  if (ev.kind === 'tool_confirm') {
    const confirmed = optionId === 'approved'
    interactiveSubmitting.value = true
    try {
      const convId = chatStore.conversationId
      if (!convId) return
      const resp = await fetch(`/api/conversations/${convId}/interactive-response`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'tool_confirm',
          request_id: ev.execId || ev.requestId,
          acp_session_id: ev.acpSessionId || convId,
          outcome: {
            confirmed,
            authorized_by: 'user',
            input_hash: ev.inputHash || (ev.metadata?.input_hash as string | undefined),
          },
          metadata: ev.metadata,
        }),
      })
      if (resp.ok) {
        chatStore.clearInteractiveRequest()
        chatStore.messages.push({
          id: `ir-resp-${Date.now()}`,
          role: 'user',
          content: confirmed ? '[工具授权] 确认执行' : '[工具授权] 取消执行',
          timestamp: new Date(),
          metadata: { kind: 'interactive_response', selectedOptionId: optionId },
        })
      } else {
        const errorMsg = `工具授权提交失败 (${resp.status})，请稍后重试`
        console.warn('[interactive]', errorMsg)
        ElMessage.error(errorMsg)
      }
    } finally {
      interactiveSubmitting.value = false
    }
    return
  }

  if (ev.kind === 'sop_fallback') {
    interactiveSubmitting.value = true
    try {
      chatStore.clearInteractiveRequest()
      const sent = await chatStore.sendMessage(optionName, {
        kind: 'interactive_response',
        interactiveKind: 'sop_fallback',
        selectedOptionId: optionId,
        sourceRequestId: ev.requestId,
        sourceMessageId: props.message.id,
      })
      // 流式期间被守卫吞掉时选择会丢失：不标记已提交，提示用户稍后重选。
      // sent===false 也可能来自"排障前置门禁未通过"（bridge/SSH 未就绪），
      // 那种情况由门禁弹框自己解释，不能再报"诊断仍在进行中"（事实相反的提示）。
      if (sent === false && !chatStore.troubleshootGateBlockedSend) {
        ElMessage.warning('当前诊断仍在进行中，请稍后再选择')
      }
    } finally {
      interactiveSubmitting.value = false
    }
    return
  }

  const isVariable = ['variable_input', 'variable_confirm'].includes(ev.kind)

  // ── 以下为 ops-agent 原有逻辑 / 变量确认逻辑 ──
  interactiveSubmitting.value = true
  try {
    const convId = chatStore.conversationId
    if (!convId) return
    const resp = await fetch(`/api/conversations/${convId}/interactive-response`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: ev.kind,
        request_id: ev.requestId,
        acp_session_id: ev.acpSessionId,
        outcome: { outcome: 'selected', optionId, optionLabel: optionName },
        metadata: ev.metadata,
      }),
    })
    if (resp.ok) {
      // 变量已写入后端变量池，立即进入已提交态，不再依赖后续触发消息是否存在
      interactiveLocalSubmitted.value = true
      chatStore.clearInteractiveRequest()
      if (isVariable) {
        // 对于 SOP 变量输入，提交变量库后，发送一条用户消息触发后续诊断
        const sent = await chatStore.sendMessage(optionName, {
          kind: 'interactive_response',
          selectedOptionId: optionId,
        })
        if (sent === false && !chatStore.troubleshootGateBlockedSend) {
          ElMessage.info('变量值已提交成功，当前诊断仍在进行中，系统将自动使用该值继续')
        }
      } else {
        // 追加用户响应气泡（selectedOptionId 用于恢复已选高亮）
        chatStore.messages.push({
          id: `ir-resp-${Date.now()}`,
          role: 'user',
          content: `[操作选择] ${optionName}`,
          timestamp: new Date(),
          metadata: { kind: 'interactive_response', selectedOptionId: optionId },
        })
        // 立即接收 ops-agent 对该 interactive_response 的续写内容
        chatStore.resumeOpsAgentStream()
      }
    } else {
      const errorMsg = `提交失败 (${resp.status})，请稍后重试`
      console.warn('[interactive]', errorMsg)
      ElMessage.error(errorMsg)
    }
  } finally {
    interactiveSubmitting.value = false
  }
}

function cancelInteractiveNoneInput() {
  pendingInteractiveNoneChoice.value = null
  interactiveNoneSymptomText.value = ''
}

async function submitInteractiveNoneInput() {
  const ev = interactiveEvent.value
  const choice = pendingInteractiveNoneChoice.value
  const text = interactiveNoneSymptomText.value.trim()
  if (!ev || ev.kind !== 'intent_selection' || !choice || !text || interactiveSubmitting.value || interactiveSubmitted.value) return

  const optionIndex = ev.options.findIndex(option => option.optionId === choice.optionId)
  const label = CIRCLED_DIGITS[optionIndex] || choice.optionId
  pendingInteractiveNoneChoice.value = null
  interactiveNoneSymptomText.value = ''
  submittedInteractiveIntentOptionId.value = choice.optionId
  await chatStore.sendMessage(`${label} ${text}`, {
    kind: 'intent_selection_response',
    selectedOptionId: choice.optionId,
    isNoneOfAbove: true,
    freeText: text,
    sourceMessageId: props.message.id,
    sourceRequestId: ev.requestId,
  })
}

/** 提交自由文本 */
/**
 * 等待当前流式轮次结束后再触发续跑。
 *
 * 背景（Q2026102600003）：变量卡片由 SSE 在流式过程中下发，用户提交时
 * `isStreaming` 往往仍为 true，`sendMessage` 会被守卫直接 return false 吞掉。
 * 此时变量值虽已写入变量池，但没有任何后续推理，界面表现为"填了还在问"。
 * 历史实现仅弹了一句"系统将自动使用该值继续"，而该机制并不存在。
 *
 * @returns 是否成功触发续跑
 */
async function resumeAfterStreamIdle(prompt: string, timeoutMs = 60_000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs
  while (chatStore.isStreaming && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
  if (chatStore.isStreaming) return false
  const sent = await chatStore.sendMessage(prompt, { kind: 'interactive_response' })
  return sent !== false
}

async function handleInteractiveFreeText() {
  const text = interactiveFreeText.value.trim()
  if (!text || interactiveSubmitting.value || interactiveSubmitted.value) return
  const ev = interactiveEvent.value
  if (!ev) return

  const isVariable = ['variable_input', 'variable_confirm'].includes(ev.kind)

  interactiveSubmitting.value = true
  try {
    const convId = chatStore.conversationId
    if (!convId) return
    const resp = await fetch(`/api/conversations/${convId}/interactive-response`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: ev.kind,
        request_id: ev.requestId,
        acp_session_id: ev.acpSessionId,
        outcome: { outcome: 'free_text', text },
        metadata: ev.metadata,
      }),
    })
    if (resp.ok) {
      // 变量已写入后端变量池：先置本地已提交态，再清空输入框。
      // 顺序不可颠倒：若先清空再等 sendMessage，流式期间 sendMessage
      // 被守卫吞掉时，表单会因「输入框已清空 + isTouched」弹出假报错（Q2026101496655）
      interactiveLocalSubmitted.value = true
      interactiveFreeText.value = ''
      chatStore.clearInteractiveRequest()
      if (isVariable) {
        // 对于 SOP 变量输入，提交变量库后，发送一条用户消息触发后续诊断
        const sent = await chatStore.sendMessage(text, {
          kind: 'interactive_response',
        })
        if (sent === false && !chatStore.troubleshootGateBlockedSend) {
          // 提交瞬间仍在流式收尾：不能只提示"系统会自动继续"，因为后端在
          // variable_input 路径上并不主动续跑（Q2026102600003 的直接成因）。
          ElMessage.info('变量值已提交，正在等待当前诊断轮次结束后自动继续…')
          const resumed = await resumeAfterStreamIdle(text)
          if (!resumed) {
            ElMessage.warning('变量已保存，但自动续跑未触发，请重新发送任意消息以继续诊断')
          }
        }
      } else {
        chatStore.messages.push({
          id: `ir-resp-${Date.now()}`,
          role: 'user',
          content: `[补充输入] ${text}`,
          timestamp: new Date(),
          metadata: { kind: 'interactive_response' },
        })
        // 立即接收 ops-agent 对该 interactive_response 的续写内容
        chatStore.resumeOpsAgentStream()
      }
    } else {
      const errorMsg = `提交失败 (${resp.status})，请稍后重试`
      console.warn('[interactive]', errorMsg)
      ElMessage.error(errorMsg)
    }
  } finally {
    interactiveSubmitting.value = false
  }
}

// ============================================================
// T-TOOL-18: exec_confirm 气泡渲染（命令执行确认卡片）
// ============================================================

/** 提取 exec_confirm metadata 中的 event 结构 */
const execConfirmEvent = computed(() => {
  if (props.message.metadata?.kind !== 'exec_confirm') return null
  return props.message.metadata.event as {
    execId: string
    command: string
    reason: string
    riskLevel: 1 | 2 | 3
    nodeIp: string
    caseId: string
    timestamp: number
  } | null
})

/** 当前 exec_confirm 气泡之后是否已有用户响应（防止重复提交） */
const execConfirmSubmitted = computed(() => {
  if (!execConfirmEvent.value) return false
  const msgIndex = chatStore.messages.findIndex(m => m.id === props.message.id)
  if (msgIndex === -1) return false
  return chatStore.messages.slice(msgIndex + 1).some(
    m => m.role === 'user' && (m.metadata?.kind === 'exec_confirmed' || m.metadata?.kind === 'exec_rejected' || m.metadata?.kind === 'exec_timeout')
  )
})

/** 已确认的执行结果（从响应消息 metadata 读取） */
const execConfirmResult = computed<'exec_confirmed' | 'exec_rejected' | 'exec_timeout' | null>(() => {
  if (!execConfirmEvent.value) return null
  const msgIndex = chatStore.messages.findIndex(m => m.id === props.message.id)
  if (msgIndex === -1) return null
  const resp = chatStore.messages.slice(msgIndex + 1).find(
    m => m.role === 'user' && (m.metadata?.kind === 'exec_confirmed' || m.metadata?.kind === 'exec_rejected' || m.metadata?.kind === 'exec_timeout')
  )
  if (!resp) return null
  return (resp.metadata?.kind as 'exec_confirmed' | 'exec_rejected' | 'exec_timeout') ?? null
})

const execConfirmSubmitting = ref(false)
const execConfirmCountdown = ref(600) // 10 分钟 = 600 秒
let execConfirmTimer: ReturnType<typeof setInterval> | null = null

/** 启动倒计时（组件挂载时） */
function startExecConfirmTimer() {
  if (!execConfirmEvent.value || execConfirmSubmitted.value) return

  const eventTimestamp = execConfirmEvent.value.timestamp
  const elapsedSeconds = Math.floor((Date.now() - eventTimestamp) / 1000)
  execConfirmCountdown.value = Math.max(0, 600 - elapsedSeconds)

  // 如果已经超时，自动拒绝
  if (execConfirmCountdown.value <= 0) {
    handleExecConfirmTimeout()
    return
  }

  execConfirmTimer = setInterval(() => {
    execConfirmCountdown.value--
    if (execConfirmCountdown.value <= 0) {
      handleExecConfirmTimeout()
    }
  }, 1000)
}

/** 停止倒计时 */
function stopExecConfirmTimer() {
  if (execConfirmTimer !== null) {
    clearInterval(execConfirmTimer)
    execConfirmTimer = null
  }
}

/** 用户确认执行 */
async function handleExecConfirmApprove() {
  if (execConfirmSubmitting.value || execConfirmSubmitted.value) return
  const ev = execConfirmEvent.value
  if (!ev) return

  stopExecConfirmTimer()
  execConfirmSubmitting.value = true

  try {
    // 追加用户响应气泡
    chatStore.messages.push({
      id: `exec-resp-${Date.now()}`,
      role: 'user',
      content: `[确认执行] \`${ev.command}\``,
      timestamp: new Date(),
      metadata: { kind: 'exec_confirmed', execId: ev.execId, caseId: ev.caseId },
    })

    // 修复 Q2026082095867：原为 TODO 空实现，命令从未发送到 bridge。
    // 改为调用 confirmAgentExec，对齐 risk=1 自动执行路径（chat.ts ssh_exec_process）。
    await chatStore.confirmAgentExec(ev.execId)
  } finally {
    execConfirmSubmitting.value = false
  }
}


/** 用户拒绝执行 */
async function handleExecConfirmReject() {
  if (execConfirmSubmitting.value || execConfirmSubmitted.value) return
  const ev = execConfirmEvent.value
  if (!ev) return

  stopExecConfirmTimer()
  execConfirmSubmitting.value = true

  try {
    const convId = chatStore.conversationId
    if (convId) {
      // POST 执行结果（拒绝）
      await fetch(`/api/conversations/${convId}/exec-result`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          exec_id: ev.execId,
          output: '',
          exit_code: -1,
          status: 'user_rejected',
        }),
      })
    }

    // 追加用户响应气泡
    chatStore.messages.push({
      id: `exec-resp-${Date.now()}`,
      role: 'user',
      content: `[拒绝执行] \`${ev.command}\``,
      timestamp: new Date(),
      metadata: { kind: 'exec_rejected', execId: ev.execId, caseId: ev.caseId },
    })
    chatStore.clearExecConfirm()

    // 触发 AI 继续处理
    chatStore.resumeOpsAgentStream()
  } finally {
    execConfirmSubmitting.value = false
  }
}

/** 超时自动拒绝 */
async function handleExecConfirmTimeout() {
  if (execConfirmSubmitted.value) return
  const ev = execConfirmEvent.value
  if (!ev) return

  stopExecConfirmTimer()
  execConfirmSubmitting.value = true

  try {
    const convId = chatStore.conversationId
    if (convId) {
      // POST 执行结果（超时）
      await fetch(`/api/conversations/${convId}/exec-result`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          exec_id: ev.execId,
          output: '',
          exit_code: -1,
          status: 'timeout',
        }),
      })
    }

    // 追加系统响应气泡
    chatStore.messages.push({
      id: `exec-resp-${Date.now()}`,
      role: 'user',
      content: `[超时自动拒绝] \`${ev.command}\``,
      timestamp: new Date(),
      metadata: { kind: 'exec_timeout', execId: ev.execId, caseId: ev.caseId },
    })
    chatStore.clearExecConfirm()

    // 触发 AI 继续处理
    chatStore.resumeOpsAgentStream()
  } finally {
    execConfirmSubmitting.value = false
  }
}

/** 组件挂载时启动倒计时 */
watch(execConfirmEvent, (ev) => {
  if (ev && !execConfirmSubmitted.value) {
    startExecConfirmTimer()
  } else {
    stopExecConfirmTimer()
  }
}, { immediate: true })

/** 组件卸载时清理定时器 */
onBeforeUnmount(() => {
  stopExecConfirmTimer()
  thumbnailController.abort()
  for (const url of Object.values(vmConsoleThumbnails.value)) {
    if (url) URL.revokeObjectURL(url)
  }
})

// ============================================================
// Tool Call & Variable validation / confirm logic
// ============================================================

const isTerminalCollapsed = ref(false)
const isParamsCollapsed = ref(true)
const isTouched = ref(false)
const toolCallSubmitting = ref(false)

const toolCallEvent = computed(() => {
  if (props.message.metadata?.kind !== 'tool_call') return null
  const raw = props.message.metadata.event as Record<string, any> | undefined
  if (!raw) return null
  return normalizeToolEvent(raw) as {
    exec_id: string
    tool_name: string
    args: Record<string, any>
    risk_level: number
    status: 'pending' | 'running' | 'success' | 'failed' | 'cancelled' | 'blocked'
    result?: string | Record<string, any>
    error?: string
    duration_ms?: number
    input_hash?: string
  } | null
})

/**
 * 变量卡片标题文案。
 *
 * 变量名受标识符约束（`^[a-z][a-z0-9_]{0,63}$`），像 `qemu_log_path` 直接
 * 展示给用户可读性很差。按以下优先级取最可读的一项：
 *   display_name（SOP 作者显式定义） -> description 首句 -> variable_name（兜底）
 *
 * 注意：这里只影响展示，不改变任何命名或提交语义。
 */
const interactiveVariableLabel = computed(() => {
  const meta = (interactiveEvent.value?.metadata ?? {}) as Record<string, unknown>

  const displayName = typeof meta.display_name === 'string' ? meta.display_name.trim() : ''
  if (displayName) return displayName

  const description = typeof meta.description === 'string' ? meta.description.trim() : ''
  if (description) {
    // 首句截断：按中文句号/分号/英文句点/换行切分，避免整段描述挤进标题
    const firstSentence = description.split(/[。；;\n]|\.(?=\s|$)/)[0]?.trim()
    if (firstSentence) return firstSentence
  }

  const variableName = typeof meta.variable_name === 'string' ? meta.variable_name.trim() : ''
  return variableName || '变量值'
})

const isInputValid = computed(() => {
  const text = interactiveFreeText.value.trim()
  const ev = interactiveEvent.value
  if (!ev) return true
  
  // Required check
  const required = ev.metadata?.required !== false
  if (required && !text) return false
  if (!required && !text) return true
  
  // Regex check
  const pattern = ev.metadata?.validation_pattern as string | undefined
  if (pattern) {
    try {
      const regex = new RegExp(pattern)
      return regex.test(text)
    } catch (e) {
      console.warn('Invalid regex pattern:', pattern)
      return true
    }
  }
  return true
})

// Initialize interactiveFreeText when event changes for variable_confirm
watch(() => interactiveEvent.value, (newEv) => {
  // 切换到新交互请求时重置本地已提交标志，避免新卡片误显示已提交
  interactiveLocalSubmitted.value = false
  if (newEv && newEv.kind === 'variable_confirm') {
    interactiveFreeText.value = (newEv.metadata?.current_value as string) || ''
    isTouched.value = false
  } else if (newEv && newEv.kind === 'variable_input') {
    interactiveFreeText.value = ''
    isTouched.value = false
  }
}, { immediate: true })

async function handleConfirmRecommendValue() {
  if (interactiveSubmitting.value || interactiveSubmitted.value) return
  const ev = interactiveEvent.value
  if (!ev) return
  const val = (ev.metadata?.current_value as string) || ''
  interactiveSubmitting.value = true
  try {
    const convId = chatStore.conversationId
    if (!convId) return
    const resp = await fetch(`/api/conversations/${convId}/interactive-response`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: ev.kind,
        request_id: ev.requestId,
        acp_session_id: ev.acpSessionId,
        outcome: { outcome: 'free_text', text: val },
        metadata: ev.metadata,
      }),
    })
    if (resp.ok) {
      // 推荐值已写入变量池，立即进入已提交态（同 handleInteractiveFreeText）
      interactiveLocalSubmitted.value = true
      chatStore.clearInteractiveRequest()
      const sent = await chatStore.sendMessage(val, {
        kind: 'interactive_response',
      })
      if (sent === false && !chatStore.troubleshootGateBlockedSend) {
        ElMessage.info('已确认推荐值，当前诊断仍在进行中，系统将自动使用该值继续')
      }
    } else {
      console.warn('[interactive] 推荐值确认提交失败:', resp.status)
      ElMessage.error('推荐值确认提交失败，请稍后重试')
    }
  } finally {
    interactiveSubmitting.value = false
  }
}

async function handleToolCallApprove() {
  const ev = toolCallEvent.value
  if (!ev || toolCallSubmitting.value) return
  toolCallSubmitting.value = true
  try {
    const convId = chatStore.conversationId
    if (!convId) return
    const resp = await fetch(`/api/conversations/${convId}/interactive-response`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'tool_confirm',
        request_id: ev.exec_id,
        acp_session_id: convId,
        outcome: { confirmed: true, authorized_by: 'user', input_hash: ev.input_hash },
      }),
    })
    if (!resp.ok) {
      console.warn('[tool_call] 提交确认执行失败:', resp.status)
    }
  } finally {
    toolCallSubmitting.value = false
  }
}

async function handleToolCallReject() {
  const ev = toolCallEvent.value
  if (!ev || toolCallSubmitting.value) return
  toolCallSubmitting.value = true
  try {
    const convId = chatStore.conversationId
    if (!convId) return
    const resp = await fetch(`/api/conversations/${convId}/interactive-response`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'tool_confirm',
        request_id: ev.exec_id,
        acp_session_id: convId,
        outcome: { confirmed: false, authorized_by: 'user', input_hash: ev.input_hash },
      }),
    })
    if (!resp.ok) {
      console.warn('[tool_call] 提交拒绝执行失败:', resp.status)
    }
  } finally {
    toolCallSubmitting.value = false
  }
}
</script>

<template>
  <div
    class="message-bubble"
    :class="{
      'is-user': isUser,
      'is-system': isSystem,
      'is-assistant': isAssistant,
      'is-streaming': message.isStreaming,
      'is-divider': isDivider,
    }"
  >
    <!-- 系统消息：居中小字 -->
    <div v-if="isSystem" class="system-msg">
      {{ message.content }}
    </div>

    <!-- 用户/AI消息 -->
    <template v-else>
      <div class="avatar">
        <span v-if="isUser">我</span>
        <span v-else>AI</span>
      </div>
      <div class="bubble-content">
        <div
          class="bubble-body"
          :class="{ 'is-command-available': !message.isStreaming && contentSegments.some(s => s.type === 'command') }"
        >
          <!-- interactive_request 气泡：不渲染普通 content，下方有专用区域 -->
          <template v-if="message.metadata?.kind === 'interactive_request'" />

          <!-- exec_confirm 气泡：不渲染普通 content，下方有专用区域 -->
          <template v-if="message.metadata?.kind === 'exec_confirm'" />

          <!-- tool_call 气泡：不渲染普通 content，下方有专用区域 -->
          <template v-if="message.metadata?.kind === 'tool_call'" />

          <section v-if="semanticEntry" class="semantic-entry-card">
            <div class="semantic-entry-card-title">
              <el-icon><Search /></el-icon>
              {{ semanticEntry.decision === 'case_recommendations' ? '相关历史案例' : '语义入口已命中' }}
            </div>
            <div class="semantic-entry-card-hint">以下案例仅供参考，尚未通过现场验证确认当前根因。</div>
            <div v-for="candidate in semanticEntry.candidates" :key="candidate.support_id || candidate.title" class="semantic-entry-candidate">
              <el-tag type="warning" effect="plain" size="small">案例 {{ candidate.support_id || '—' }}</el-tag>
              <span>{{ candidate.title || '语义候选' }}</span>
              <div v-if="['semantic_recommendation', 'case_recommendations'].includes(semanticEntry.decision || '')" class="semantic-recommendation-summary">
                <p v-if="candidate.problem_excerpt"><strong>案例问题描述</strong>：{{ candidate.problem_excerpt }}</p>
                <p v-if="candidate.resource_revision?.revision">发布修订：{{ candidate.resource_revision.revision }}</p>
                <p v-if="candidate.recommendation_facts?.length">澄清确认：{{ candidate.recommendation_facts.map(item => `${item.question}：${item.answer}`).join('；') }}</p>
                <p v-if="candidate.recommendation_conclusion"><strong>历史案例根因</strong>：{{ candidate.recommendation_conclusion }}</p>
                <p v-if="candidate.recommendation_solution"><strong>解决方案（原始文本）</strong>：{{ candidate.recommendation_solution }}</p>
                <p>请核对案例适用条件；文字相似不代表当前现场根因已确认。</p>
              </div>
              <div v-else-if="candidate.manual_evidence_fields?.length" class="semantic-evidence-form">
                <p>请按字段补充信息；未填写字段会在下一轮继续保留。</p>
                <el-input
                  v-for="field in candidate.manual_evidence_fields"
                  :key="field.id"
                  v-model="semanticEvidenceInputs[semanticEvidenceKey(candidate, field.id)]"
                  :type="field.input_type === 'textarea' ? 'textarea' : 'text'"
                  :rows="field.input_type === 'textarea' ? 2 : undefined"
                  :placeholder="field.placeholder || field.label"
                >
                  <template #prepend>{{ field.label }}{{ field.required === false ? '（可选）' : '' }}</template>
                </el-input>
                <el-button size="small" type="warning" :loading="semanticEvidenceSubmitting === (candidate.kbd_id || candidate.support_id)" @click="submitSemanticEvidence(candidate)">
                  提交已填写信息
                </el-button>
              </div>
            </div>
            <div v-if="semanticEntry.next_action?.type === 'semantic_disambiguation'" class="semantic-disambiguation">
              <p>{{ semanticEntry.next_action.question }}</p>
              <el-button
                v-for="choice in semanticEntry.next_action.choices"
                :key="choice.id"
                size="small"
                :loading="semanticClarificationSubmitting"
                @click="submitSemanticClarification(semanticEntry.next_action!.question_id, choice.id, choice.label)"
              >{{ choice.label }}</el-button>
            </div>
          </section>

          <!-- qkv_vm_console 结果卡：截图采集状态与视觉观察（不渲染普通 content） -->
          <template v-else-if="message.metadata?.kind === 'vm_console_result_card'">
            <div class="vm-console-card">
              <div class="vm-console-card-title">
                <el-icon><Monitor /></el-icon>
                控制台截图观察
              </div>
              <template v-if="message.metadata?.phase === 'completed'">
                <div class="vm-console-row">
                  <span class="vm-console-label">画面状态</span>
                  <el-tag :type="vmConsoleStateTagType(String(message.metadata?.displayState || 'unknown'))" size="small">
                    {{ message.metadata?.displayState || 'unknown' }}
                  </el-tag>
                  <span class="vm-console-muted">置信度 {{ message.metadata?.confidence ?? '—' }}</span>
                  <el-tag v-if="message.metadata?.wakeExecuted" type="warning" size="small">唤醒重截</el-tag>
                </div>
                <div v-if="message.metadata?.summary" class="vm-console-summary">
                  {{ message.metadata?.summary }}
                </div>
                <div v-if="message.metadata?.needsHumanReview" class="vm-console-review-hint">
                  <el-icon><Warning /></el-icon>
                  <span>视觉观察置信度不足或存在冲突，已标记人工复核；该观察不能单独作为根因结论。</span>
                </div>
                <div v-if="message.metadata?.errorCode" class="vm-console-error">
                  截图流程异常：{{ message.metadata?.errorCode }}
                </div>
                <img
                  v-if="vmConsoleThumbnail(String(message.metadata?.artifactId || ''))"
                  :src="vmConsoleThumbnail(String(message.metadata?.artifactId || ''))"
                  class="vm-console-thumbnail"
                  alt="控制台截图缩略图"
                />
              </template>
              <template v-else>
                <div class="vm-console-row">
                  <el-tag type="info" size="small">{{ message.metadata?.nearBlack ? '基线截图接近黑屏' : '基线截图已采集' }}</el-tag>
                  <span class="vm-console-muted">等待视觉分析…</span>
                </div>
              </template>
            </div>
          </template>

          <!-- qkv_effect 结果卡：效果验证三态判定（achieved/not_achieved/inconclusive） -->
          <template v-else-if="message.metadata?.kind === 'effect_result_card'">
            <div class="vm-console-card">
              <div class="vm-console-card-title">
                <el-icon><Aim /></el-icon>
                操作效果复核
              </div>
              <div class="vm-console-row">
                <span class="vm-console-label">复核判定</span>
                <el-tag :type="effectVerdictTagType(String(message.metadata?.verdict || 'inconclusive'))" size="small">
                  {{ effectVerdictLabel(String(message.metadata?.verdict || 'inconclusive')) }}
                </el-tag>
                <span class="vm-console-muted">复核 {{ message.metadata?.checkCount ?? 1 }} 次</span>
                <span v-if="effectProgressLabel(String(message.metadata?.progressState || ''))" class="vm-console-muted">
                  {{ effectProgressLabel(String(message.metadata?.progressState || '')) }}
                </span>
              </div>
              <div v-if="String(message.metadata?.verdict) === 'not_achieved'" class="vm-console-review-hint">
                <el-icon><Warning /></el-icon>
                <span>操作已执行但未达到预期效果：已生成显式事实，建议返回重新诊断定位原因。</span>
              </div>
              <div v-else-if="String(message.metadata?.verdict) === 'inconclusive'" class="vm-console-review-hint">
                <el-icon><Warning /></el-icon>
                <span>观察不足以确认效果（{{ message.metadata?.errorCode || '窗口耗尽或观测不可用' }}）：请人工核实，平台不代为断言。</span>
              </div>
              <div v-else class="vm-console-summary">复核窗口内观测到预期状态已达成；是否关闭工单仍由您确认。</div>
            </div>
          </template>

          <!-- 阶段1：Thinking 状态（流式中且内容为空） -->
          <template v-else-if="message.isStreaming && !message.content">
            <div class="thinking-indicator">
              <span class="thinking-dot" />
              <span class="thinking-dot" />
              <span class="thinking-dot" />
              <span class="thinking-label">思考中</span>
            </div>
          </template>

          <!-- 阶段2+3：统一渲染管道。流式与完成态完全共享相同的 DOM 结构与拆分策略 -->
          <template v-else-if="message.content">
            <!-- CoT 思考过程折叠展示 (T3-3) -->
            <div v-if="reasoningContent" class="reasoning-collapse-container mb-3 stage3-item">
              <el-collapse>
                <el-collapse-item name="reasoning">
                  <template #title>
                    <div class="reasoning-title-bar">
                      <el-icon class="reasoning-icon"><InfoFilled /></el-icon>
                      <span class="reasoning-label">诊断依据摘要</span>
                    </div>
                  </template>
                  <div class="reasoning-details-content" v-html="renderTextSegment(reasoningContent)" />
                </el-collapse-item>
              </el-collapse>
            </div>
            <div
              v-for="segment in contentSegments"
              :key="segment.id"
              class="segment-item"
            >
              <!-- 命令块 -->
              <template v-if="segment.type === 'command'">
                <!-- 流式输出期间，展示带有代码格式的普通语法高亮框（无交互功能占位） -->
                <div v-if="message.isStreaming" class="streaming-command-placeholder stage3-item">
                  <pre><code :class="['language-' + (segment.language || 'bash')]">{{ segment.content }}</code></pre>
                </div>
                <!-- 输出完成后，平滑升级为带有交互能力的 CommandBlock -->
                <CommandBlock
                  v-else
                  class="stage3-item"
                  :command="segment.content"
                  :language="segment.language || 'bash'"
                  :description="generateDescription(segment.content)"
                  :risk-level="segment.riskLevel || 'none'"
                />
              </template>

              <!-- 普通文本使用 Markdown 渲染 -->
              <div
                v-else
                class="text-segment stage3-item"
                v-html="renderTextSegment(segment.content)"
              />
            </div>
          </template>
        </div>

        <!-- interactive_request 气泡（ops-agent SOP 操作卡 / 信息确认卡） -->
        <div v-if="interactiveEvent" class="interactive-bubble">
          <!-- Branch 1: variable_input -->
          <template v-if="interactiveEvent.kind === 'variable_input'">
            <div class="interactive-title">
              <el-icon><EditPen /></el-icon>
              请输入变量值
            </div>
            <div class="ir-field">
              <span class="ir-label">变量名称</span>
              <code class="ir-route">{{ interactiveEvent.metadata?.variable_name }}</code>
            </div>
            <div class="ir-field">
              <span class="ir-label">变量描述</span>
              <p class="ir-question">{{ interactiveEvent.prompt }}</p>
            </div>
            
            <div v-if="!interactiveSubmitted" class="variable-input-form">
              <el-input
                v-model="interactiveFreeText"
                placeholder="请输入变量值"
                :class="{ 'input-error': isTouched && !isInputValid }"
                @blur="isTouched = true"
                @input="isTouched = true"
                :disabled="interactiveSubmitting"
              />
              <div v-if="isTouched && !isInputValid" class="input-error-msg">
                {{ interactiveEvent.metadata?.validation_pattern ? '格式不满足要求（匹配: ' + interactiveEvent.metadata.validation_pattern + '）' : '请输入值（必填）' }}
              </div>
              <el-button
                type="primary"
                size="default"
                class="mt-2"
                :disabled="!isInputValid || interactiveSubmitting"
                :loading="interactiveSubmitting"
                @click="handleInteractiveFreeText"
              >
                提交变量值
              </el-button>
            </div>
            <div v-else class="variable-confirmed-status">
              <el-tag type="success" size="small">已提交</el-tag>
            </div>
          </template>

          <!-- Branch 2: variable_confirm -->
          <template v-else-if="interactiveEvent.kind === 'variable_confirm'">
            <div class="interactive-title">
              <el-icon><Select /></el-icon>
              请确认：{{ interactiveVariableLabel }}
            </div>
            <div class="ir-field">
              <span class="ir-label">变量名称</span>
              <code class="ir-route">{{ interactiveEvent.metadata?.variable_name }}</code>
            </div>
            <div class="ir-field">
              <span class="ir-label">变量描述</span>
              <p class="ir-question">{{ interactiveEvent.prompt }}</p>
            </div>

            <div v-if="!interactiveSubmitted">
              <!-- 如果有候选选项，展示选项按钮，不展示分栏对比 -->
              <div v-if="interactiveEvent.options?.length" class="ir-options-wrapper">
                <InteractiveOptions
                  :options="interactiveEvent.options"
                  :selected-option-id="selectedInteractiveOptionId"
                  :force-disabled="interactiveSubmitted"
                  :submitting="interactiveSubmitting"
                  @select="handleInteractiveOption"
                />
              </div>
              <!-- 否则，展示左右分栏对比 -->
              <div v-else class="variable-split-panel">
                <!-- 左半部分：推荐值一键确认 -->
                <div class="split-col recommend-col">
                  <div class="col-title">系统推荐值</div>
                  <div class="recommend-value-box">
                    <code>{{ interactiveEvent.metadata?.current_value || '空' }}</code>
                  </div>
                  <el-button
                    type="success"
                    class="recommend-btn mt-2"
                    :disabled="interactiveSubmitting"
                    :loading="interactiveSubmitting"
                    @click="handleConfirmRecommendValue"
                  >
                    一键确认推荐值
                  </el-button>
                </div>

                <!-- 右半部分：微调修改区 -->
                <div class="split-col manual-col">
                  <div class="col-title">修改或手动输入</div>
                  <el-input
                    v-model="interactiveFreeText"
                    placeholder="修改推荐值"
                    :class="{ 'input-error': isTouched && !isInputValid }"
                    @blur="isTouched = true"
                    @input="isTouched = true"
                    :disabled="interactiveSubmitting"
                  />
                  <div v-if="isTouched && !isInputValid" class="input-error-msg">
                    {{ interactiveEvent.metadata?.validation_pattern ? '格式不满足要求（匹配: ' + interactiveEvent.metadata.validation_pattern + '）' : '请输入值（必填）' }}
                  </div>
                  <el-button
                    type="primary"
                    class="manual-btn mt-2"
                    :disabled="!isInputValid || interactiveSubmitting"
                    :loading="interactiveSubmitting"
                    @click="handleInteractiveFreeText"
                  >
                    提交修改值
                  </el-button>
                </div>
              </div>
            </div>
            <div v-else class="variable-confirmed-status">
              <el-tag type="success" size="small">已确认并提交</el-tag>
            </div>
          </template>

          <!-- Branch: vm_console_wake_confirm（控制台近黑唤醒确认卡） -->
          <template v-else-if="interactiveEvent.kind === 'vm_console_wake_confirm'">
            <div class="interactive-title">
              <el-icon><Monitor /></el-icon>
              控制台截图接近黑屏
            </div>
            <div class="ir-field">
              <p class="ir-question">
                {{ interactiveEvent.message || '首张控制台截图接近黑屏。是否向虚拟机发送一次"向下方向键"尝试唤醒后重新截图？此操作可能改变虚拟机当前界面的焦点或选择，但不会发送任意命令。' }}
              </p>
            </div>
            <div v-if="interactiveEvent.metadata?.host_node_id || interactiveEvent.hostNodeId" class="ir-field">
              <span class="ir-label">目标对象</span>
              <code class="ir-route">
                {{ interactiveEvent.hostNodeId || interactiveEvent.metadata?.host_node_id }} / VM {{ interactiveEvent.vmId || interactiveEvent.metadata?.vm_id }}
              </code>
            </div>
            <div v-if="!interactiveSubmitted" class="ir-options-wrapper" style="display:flex;gap:8px;margin-top:8px;">
              <el-button
                type="primary"
                :loading="interactiveSubmitting"
                :disabled="interactiveSubmitting"
                @click="handleInteractiveOption('confirm', '确认唤醒并重截')"
              >
                发送方向键并重新截图
              </el-button>
              <el-button
                :disabled="interactiveSubmitting"
                @click="handleInteractiveOption('decline', '拒绝唤醒')"
              >
                拒绝（继续分析当前截图）
              </el-button>
            </div>
            <div v-else class="variable-confirmed-status">
              <el-tag type="success" size="small">已提交决定</el-tag>
            </div>
          </template>

          <!-- Branch 3: default info_request/sop_step cards -->
          <template v-else>
            <!-- 标题 -->
            <div class="interactive-title">
              <el-icon v-if="interactiveEvent.kind === 'sop_step'"><Document /></el-icon>
              <el-icon v-else><QuestionFilled /></el-icon>
              {{ interactiveEvent.title || (interactiveEvent.kind === 'sop_step' ? 'SOP 操作步骤确认' : '信息确认') }}
            </div>

            <!-- SOP 卡：展示路径/目标/预期/操作指引 -->
            <template v-if="interactiveEvent.kind === 'sop_step'">
              <div v-if="interactiveEvent.metadata?.route" class="ir-field">
                <span class="ir-label">当前路径</span>
                <code class="ir-route">{{ interactiveEvent.metadata.route }}</code>
              </div>
              <div class="ir-grid">
                <div v-if="interactiveEvent.metadata?.operationGoal" class="ir-field">
                  <span class="ir-label">操作目标</span>
                  <p>{{ interactiveEvent.metadata.operationGoal }}</p>
                </div>
                <div v-if="interactiveEvent.metadata?.expectedResult" class="ir-field">
                  <span class="ir-label">预期结果</span>
                  <p>{{ interactiveEvent.metadata.expectedResult }}</p>
                </div>
              </div>
              <div v-if="interactiveEvent.metadata?.executionGuidance" class="ir-field">
                <span class="ir-label">操作指引</span>
                <p>{{ interactiveEvent.metadata.executionGuidance }}</p>
              </div>
              <div v-if="interactiveEvent.metadata?.feedbackRequest || interactiveEvent.prompt" class="ir-field">
                <span class="ir-label">请反馈</span>
                <p>{{ interactiveEvent.metadata?.feedbackRequest || interactiveEvent.prompt }}</p>
              </div>
            </template>

            <!-- 其他信息确认卡 -->
            <template v-else>
              <div class="ir-field">
                <span class="ir-label">核心问题</span>
                <p class="ir-question">{{ (interactiveEvent.metadata?.question as string) || interactiveEvent.prompt }}</p>
              </div>
              <div v-if="interactiveEvent.metadata?.context" class="ir-field">
                <span class="ir-label">背景说明</span>
                <p>{{ interactiveEvent.metadata.context }}</p>
              </div>
            </template>

            <!-- 选项按钮 -->
            <InteractiveOptions
              v-if="interactiveEvent.options?.length"
              :options="interactiveEvent.options"
              :selected-option-id="selectedInteractiveOptionId || submittedInteractiveIntentOptionId"
              :force-disabled="interactiveSubmitted || !!pendingInteractiveNoneChoice || !!submittedInteractiveIntentOptionId"
              :submitting="interactiveSubmitting"
              @select="handleInteractiveOption"
            />

            <div v-if="pendingInteractiveNoneChoice && !interactiveSubmitted" class="ir-free-input">
              <span class="ir-label">请补充具体症状</span>
              <el-input
                v-model="interactiveNoneSymptomText"
                type="textarea"
                :rows="2"
                placeholder="请输入具体症状描述..."
                autofocus
              />
              <div class="ir-none-actions">
                <el-button size="small" @click="cancelInteractiveNoneInput">取消</el-button>
                <el-button
                  size="small"
                  type="primary"
                  :disabled="!interactiveNoneSymptomText.trim() || interactiveSubmitting"
                  @click="submitInteractiveNoneInput"
                >提交</el-button>
              </div>
            </div>

            <!-- 自由文本输入 -->
            <div v-if="interactiveEvent.customInput && !interactiveSubmitted" class="ir-free-input">
              <span class="ir-label">补充信息（可选）</span>
              <el-input
                v-model="interactiveFreeText"
                type="textarea"
                :rows="2"
                placeholder="输入更准确的现场信息或执行结果。"
                :disabled="interactiveSubmitting"
              />
              <el-button
                class="mt-2"
                size="small"
                :disabled="!interactiveFreeText.trim() || interactiveSubmitting"
                :loading="interactiveSubmitting"
                @click="handleInteractiveFreeText"
              >
                提交补充信息
              </el-button>
            </div>
          </template>
        </div>

        <!-- Tool Call 气泡 (工具调用与执行反馈) -->
        <div v-if="toolCallEvent" class="tool-call-bubble">
          <!-- Card Header -->
          <div class="tool-call-header">
            <div class="tool-call-header-title">
              <el-icon class="tool-call-icon"><Setting /></el-icon>
              <span class="tool-name">{{ toolCallEvent.tool_name }}</span>
              <span class="exec-id-label">({{ toolCallEvent.exec_id.substring(0, 8) }})</span>
            </div>
            <div class="tool-call-status-tag">
              <span v-if="toolCallEvent.status === 'pending'" class="status-badge pending">等待授权</span>
              <span v-else-if="toolCallEvent.status === 'running'" class="status-badge running">执行中</span>
              <span v-else-if="toolCallEvent.status === 'success'" class="status-badge success">执行成功</span>
              <span v-else-if="toolCallEvent.status === 'failed'" class="status-badge failed">执行失败</span>
              <span v-else-if="toolCallEvent.status === 'cancelled'" class="status-badge cancelled">已取消</span>
              <span v-else-if="toolCallEvent.status === 'blocked'" class="status-badge blocked">已拦截</span>
            </div>
          </div>

          <!-- Card Body -->
          <div class="tool-call-body">
            <!-- Reasoning / Command preview if applicable -->
            <div class="tool-meta-info" v-if="toolCallEvent.args?.command || toolCallEvent.args?.reason">
              <div v-if="toolCallEvent.args.reason" class="meta-item">
                <span class="meta-label">原因:</span>
                <span class="meta-value">{{ toolCallEvent.args.reason }}</span>
              </div>
              <div v-if="toolCallEvent.args.command" class="meta-item command-preview">
                <span class="meta-label">命令:</span>
                <code class="meta-value">{{ toolCallEvent.args.command }}</code>
              </div>
            </div>

            <!-- Parameters Collapsible Panel -->
            <div class="collapsible-section">
              <div class="collapsible-header" @click="isParamsCollapsed = !isParamsCollapsed">
                <span class="collapse-title">
                  <el-icon><Tools /></el-icon>
                  参数列表
                </span>
                <el-icon class="collapse-arrow">
                  <ArrowRight v-if="isParamsCollapsed" />
                  <ArrowDown v-else />
                </el-icon>
              </div>
              <div v-show="!isParamsCollapsed" class="collapsible-content params-json">
                <pre><code>{{ JSON.stringify(toolCallEvent.args, null, 2) }}</code></pre>
              </div>
            </div>

            <!-- Terminal Output Panel (Only show if running, success, or failed) -->
            <div class="collapsible-section" v-if="['running', 'success', 'failed'].includes(toolCallEvent.status)">
              <div class="collapsible-header" @click="isTerminalCollapsed = !isTerminalCollapsed">
                <span class="collapse-title">
                  <el-icon><Monitor /></el-icon>
                  执行日志 / 终端回显
                </span>
                <el-icon class="collapse-arrow">
                  <ArrowRight v-if="isTerminalCollapsed" />
                  <ArrowDown v-else />
                </el-icon>
              </div>
              <div v-show="!isTerminalCollapsed" class="collapsible-content terminal-console">
                <template v-if="toolCallEvent.result">
                  <template v-if="typeof toolCallEvent.result === 'object' && ('stdout' in toolCallEvent.result || 'stderr' in toolCallEvent.result)">
                    <pre v-if="toolCallEvent.result.stdout" class="terminal-stdout"><code>{{ toolCallEvent.result.stdout }}</code></pre>
                    <pre v-if="toolCallEvent.result.stderr" class="terminal-stderr"><code>{{ toolCallEvent.result.stderr }}</code></pre>
                    <pre v-if="!toolCallEvent.result.stdout && !toolCallEvent.result.stderr && toolCallEvent.result.exit_code !== 0" class="terminal-stderr"><code>exit code: {{ toolCallEvent.result.exit_code }}</code></pre>
                  </template>
                  <pre v-else><code>{{ typeof toolCallEvent.result === 'object' ? JSON.stringify(toolCallEvent.result, null, 2) : toolCallEvent.result }}</code></pre>
                </template>
                <pre v-else-if="toolCallEvent.error" class="terminal-error"><code>{{ toolCallEvent.error }}</code></pre>
                <pre v-else class="terminal-running"><code>正在等待输出...</code></pre>
              </div>
            </div>

            <!-- Duration display if success/failed -->
            <div class="tool-duration" v-if="toolCallEvent.duration_ms !== undefined">
              耗时: <code>{{ (toolCallEvent.duration_ms / 1000).toFixed(2) }}s</code>
            </div>

            <!-- Action buttons if pending -->
            <div class="tool-call-actions" v-if="toolCallEvent.status === 'pending'">
              <el-button
                type="danger"
                size="small"
                :disabled="toolCallSubmitting"
                @click="handleToolCallReject"
              >
                拒绝执行
              </el-button>
              <el-button
                type="success"
                size="small"
                :disabled="toolCallSubmitting"
                :loading="toolCallSubmitting"
                @click="handleToolCallApprove"
              >
                确认执行
              </el-button>
            </div>
          </div>
        </div>

        <!-- T-TOOL-18: exec_confirm 气泡（命令执行确认卡片） -->
        <div v-if="execConfirmEvent" class="exec-confirm-bubble">
          <!-- 标题 -->
          <div class="exec-confirm-title">
            <el-icon class="exec-confirm-icon"><Warning /></el-icon>
            Agent 请求执行以下命令
          </div>

          <!-- 目标节点 -->
          <div v-if="execConfirmEvent.nodeIp" class="exec-confirm-field">
            <span class="exec-confirm-label">目标节点</span>
            <code class="exec-confirm-node">{{ execConfirmEvent.nodeIp }}</code>
          </div>

          <!-- 执行原因 -->
          <div v-if="execConfirmEvent.reason" class="exec-confirm-field">
            <span class="exec-confirm-label">执行原因</span>
            <p>{{ execConfirmEvent.reason }}</p>
          </div>

          <!-- 命令内容（代码块） -->
          <div class="exec-confirm-command-block">
            <pre class="exec-confirm-code"><code>{{ execConfirmEvent.command }}</code></pre>
          </div>

          <!-- 倒计时 -->
          <div class="exec-confirm-countdown">
            <span :class="{ 'countdown-warning': execConfirmCountdown < 60 }">
              {{ execConfirmCountdown }}s 后自动拒绝
            </span>
          </div>

          <!-- 操作按钮 -->
          <div v-if="!execConfirmSubmitted" class="exec-confirm-actions">
            <el-button
              type="danger"
              size="default"
              :disabled="execConfirmSubmitting"
              @click="handleExecConfirmReject"
            >
              拒绝
            </el-button>
            <el-button
              type="success"
              size="default"
              :disabled="execConfirmSubmitting"
              :loading="execConfirmSubmitting"
              @click="handleExecConfirmApprove"
            >
              确认执行
            </el-button>
          </div>

          <!-- 已响应状态提示 -->
          <div v-else class="exec-confirm-result">
            <el-tag v-if="execConfirmResult === 'exec_confirmed'" type="success" size="small">
              已确认
            </el-tag>
            <el-tag v-else-if="execConfirmResult === 'exec_rejected'" type="danger" size="small">
              已拒绝
            </el-tag>
            <el-tag v-else-if="execConfirmResult === 'exec_timeout'" type="warning" size="small">
              已超时
            </el-tag>
          </div>
        </div>

        <!-- 可点击选项区（S0候选故障选择 / S6等交互阶段） -->
        <div v-if="choiceOptions.length > 0" class="choice-selector">
          <div class="choice-hint">
            <template v-if="hasBeenInteracted || selectedChoice">已选择：</template>
            <template v-else>点击选择：</template>
          </div>
          <div class="choice-buttons">
            <el-button
              v-for="choice in choiceOptions"
              :key="choice.label"
              size="small"
              :type="(selectedChoice === choice.label || interactedChoice === choice.label) ? 'primary' : 'default'"
              :disabled="!!selectedChoice || hasBeenInteracted || chatStore.isLoading"
              class="choice-btn"
              :class="{ 'choice-btn--interacted': hasBeenInteracted && interactedChoice !== choice.label }"
              @click="handleChoiceSelect(choice)"
            >
              {{ choice.label }} {{ choice.title }}
            </el-button>
          </div>
          <!-- “以上都不是”补充输入框 -->
          <div v-if="pendingInputChoice" class="free-input-area">
            <div class="free-input-hint">{{ pendingInputChoice.label }} {{ pendingInputChoice.title }}，请补充具体症状：</div>
            <el-input
              v-model="freeInputText"
              type="textarea"
              :autosize="{ minRows: 2, maxRows: 5 }"
              placeholder="请输入具体症状描述..."
              autofocus
            />
            <div class="free-input-actions">
              <el-button size="small" @click="cancelFreeInput">取消</el-button>
              <el-button
                size="small"
                type="primary"
                :disabled="!freeInputText.trim() || chatStore.isLoading"
                @click="handleFreeInputSubmit"
              >提交</el-button>
            </div>
          </div>
        </div>

        <div class="bubble-meta">
          <span class="bubble-time">{{ formatTime(message.timestamp) }}</span>
          <el-button
            v-if="isAssistant && message.content"
            size="small"
            text
            @click="copyContent"
          >
            {{ copiedMessage ? '已复制' : '复制' }}
          </el-button>
        </div>
        <!-- 流式输出光标 -->
        <span v-if="message.isStreaming && message.content" class="streaming-cursor">▊</span>
      </div>
    </template>
  </div>
</template>

<style scoped>
.vm-console-card {
  padding: 8px 0;
}
.vm-console-card-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
  margin-bottom: 6px;
}
.vm-console-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}
.vm-console-label {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.vm-console-muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.vm-console-summary {
  font-size: 13px;
  margin: 4px 0;
}
.vm-console-review-hint {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 12px;
  color: var(--el-color-warning);
  margin: 4px 0;
}
.vm-console-error {
  font-size: 12px;
  color: var(--el-color-danger);
  margin: 4px 0;
}
.vm-console-thumbnail {
  max-width: 320px;
  max-height: 200px;
  border: 1px solid var(--el-border-color);
  border-radius: 4px;
  margin-top: 6px;
}
.semantic-entry-card {
  margin: 0 0 10px;
  padding: 10px 12px;
  border: 1px solid var(--el-color-warning-light-5);
  border-radius: 8px;
  background: var(--el-color-warning-light-9);
}
.semantic-entry-card-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
  color: var(--el-color-warning-dark-2);
}
.semantic-entry-card-hint {
  margin: 4px 0 7px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.semantic-entry-candidate {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  font-size: 13px;
  line-height: 1.5;
}
.semantic-evidence-form {
  display: grid;
  gap: 8px;
  width: 100%;
  margin-top: 8px;
}
.semantic-evidence-form p {
  margin: 0;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.semantic-disambiguation { margin-top: 10px; display: flex; flex-wrap: wrap; gap: 8px; }
.semantic-disambiguation p { flex-basis: 100%; margin: 0; font-size: 13px; }
.semantic-recommendation-summary { width: 100%; margin-top: 8px; font-size: 13px; }
.semantic-recommendation-summary p { margin: 4px 0; }
.message-bubble {
  display: flex;
  gap: 10px;
  max-width: 85%;
}

.message-bubble.is-user {
  align-self: flex-end;
  flex-direction: row-reverse;
}

.message-bubble.is-system {
  align-self: center;
  max-width: 100%;
}

.system-msg {
  font-size: 12px;
  color: #909399;
  background: rgba(0, 0, 0, 0.04);
  padding: 6px 16px;
  border-radius: 12px;
  text-align: center;
}

/* 工单分割线样式 */
.message-bubble.is-divider {
  max-width: 100%;
  width: 100%;
}

.message-bubble.is-divider .system-msg {
  background: transparent;
  border-radius: 0;
  padding: 12px 0;
  margin: 4px 0;
  color: #c0c4cc;
  font-size: 12px;
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
}

.message-bubble.is-divider .system-msg::before,
.message-bubble.is-divider .system-msg::after {
  content: '';
  flex: 1;
  height: 1px;
  background: #dcdfe6;
}

.avatar {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  font-weight: 600;
  flex-shrink: 0;
}

.is-user .avatar {
  background: #409eff;
  color: #fff;
}

.is-assistant .avatar {
  background: #67c23a;
  color: #fff;
}

.bubble-content {
  background: #fff;
  border-radius: 12px;
  padding: 12px 16px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
  position: relative;
  line-height: 1.7;
  font-size: 14px;
  overflow: hidden;
  max-width: 100%;
}

.is-user .bubble-content {
  background: #409eff;
  color: #fff;
}

.bubble-meta {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  margin-top: 6px;
}

.bubble-time {
  font-size: 11px;
  color: #c0c4cc;
}

.is-user .bubble-time {
  color: rgba(255, 255, 255, 0.6);
}

.streaming-cursor {
  animation: blink 1s infinite;
  color: #409eff;
}

@keyframes blink {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0;
  }
}

/* ========================================
   Thinking 动画
   ======================================== */
.thinking-indicator {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 4px 2px;
}

.thinking-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #409eff;
  opacity: 0.3;
  animation: thinking-pulse 1.4s ease-in-out infinite;
}

.thinking-dot:nth-child(1) { animation-delay: 0s; }
.thinking-dot:nth-child(2) { animation-delay: 0.22s; }
.thinking-dot:nth-child(3) { animation-delay: 0.44s; }

@keyframes thinking-pulse {
  0%, 80%, 100% {
    opacity: 0.2;
    transform: scale(0.85);
  }
  40% {
    opacity: 1;
    transform: scale(1.15);
  }
}

.thinking-label {
  font-size: 12px;
  color: #909399;
  margin-left: 4px;
  letter-spacing: 0.5px;
}

/* ========================================
   阶段3 升级渲染：每个 segment 用单根 div.segment-item 包裹
   display: contents 让包裹层对布局透明不影响内部元素排列
   动画加在内部实际元素上（避免 display:contents 动画兼容性问题）
   ======================================== */
.segment-item {
  display: contents;
}

/* 动画施加在阶段3的实际内容元素上 */
.stage3-item {
  animation: segment-enter 0.35s ease both;
}

@keyframes segment-enter {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* ========================================
   文本片段样式（Markdown 渲染）
   ======================================== */

.bubble-body {
  word-break: break-word;
}

.text-segment {
  word-break: break-word;
}

/* 标题样式 */
.text-segment :deep(h1) {
  font-size: 1.5em;
  font-weight: 600;
  margin: 16px 0 8px 0;
  padding-bottom: 6px;
  border-bottom: 1px solid #ebeef5;
  line-height: 1.4;
}

.text-segment :deep(h2) {
  font-size: 1.3em;
  font-weight: 600;
  margin: 14px 0 6px 0;
  line-height: 1.4;
}

.text-segment :deep(h3) {
  font-size: 1.15em;
  font-weight: 600;
  margin: 12px 0 4px 0;
  line-height: 1.4;
}

.text-segment :deep(h4),
.text-segment :deep(h5),
.text-segment :deep(h6) {
  font-size: 1em;
  font-weight: 600;
  margin: 10px 0 4px 0;
  line-height: 1.4;
}

/* 段落样式 */
.text-segment :deep(p) {
  margin: 8px 0;
  line-height: 1.7;
}

.text-segment :deep(p:first-child) {
  margin-top: 0;
}

.text-segment :deep(p:last-child) {
  margin-bottom: 0;
}

/* 列表样式 */
.text-segment :deep(ul),
.text-segment :deep(ol) {
  margin: 8px 0;
  padding-left: 24px;
}

.text-segment :deep(li) {
  margin: 4px 0;
  line-height: 1.6;
}

.text-segment :deep(ul) {
  list-style-type: disc;
}

.text-segment :deep(ol) {
  list-style-type: decimal;
}

/* 引用样式 */
.text-segment :deep(blockquote) {
  margin: 10px 0;
  padding: 8px 16px;
  border-left: 4px solid #409eff;
  background: #f5f7fa;
  color: #606266;
  border-radius: 0 4px 4px 0;
}

.text-segment :deep(blockquote p) {
  margin: 4px 0;
}

.is-user .text-segment :deep(blockquote) {
  border-left-color: rgba(255, 255, 255, 0.6);
  background: rgba(255, 255, 255, 0.1);
  color: rgba(255, 255, 255, 0.9);
}

/* 粗体和斜体 */
.text-segment :deep(strong),
.text-segment :deep(b) {
  font-weight: 600;
}

.text-segment :deep(em),
.text-segment :deep(i) {
  font-style: italic;
}

/* 链接样式 */
.text-segment :deep(a) {
  color: #409eff;
  text-decoration: none;
  border-bottom: 1px solid transparent;
  transition: border-color 0.2s;
}

.text-segment :deep(a:hover) {
  border-bottom-color: #409eff;
}

.is-user .text-segment :deep(a) {
  color: rgba(255, 255, 255, 0.9);
  border-bottom-color: rgba(255, 255, 255, 0.3);
}

.is-user .text-segment :deep(a:hover) {
  border-bottom-color: rgba(255, 255, 255, 0.9);
}

/* 分隔线 */
.text-segment :deep(hr) {
  border: none;
  border-top: 1px solid #ebeef5;
  margin: 16px 0;
}

/* 表格样式 */
.text-segment :deep(table) {
  width: 100%;
  border-collapse: collapse;
  margin: 10px 0;
  font-size: 13px;
}

.text-segment :deep(th),
.text-segment :deep(td) {
  border: 1px solid #ebeef5;
  padding: 8px 12px;
  text-align: left;
}

.text-segment :deep(th) {
  background: #f5f7fa;
  font-weight: 600;
}

/* ========================================
   非命令代码块样式
   ======================================== */

.text-segment :deep(pre) {
  background: #1e1e1e;
  color: #d4d4d4;
  padding: 12px 16px;
  border-radius: 6px;
  overflow-x: auto;
  margin: 10px 0;
  font-size: 13px;
  line-height: 1.5;
  font-family: 'Consolas', 'Monaco', 'Courier New', monospace;
}

.text-segment :deep(code) {
  font-family: 'Consolas', 'Monaco', 'Courier New', monospace;
}

/* 行内代码 */
.text-segment :deep(code:not(pre code)) {
  background: rgba(0, 0, 0, 0.06);
  color: #e6a23c;
  padding: 2px 6px;
  border-radius: 3px;
  font-size: 13px;
}

.is-user .text-segment :deep(code:not(pre code)) {
  background: rgba(255, 255, 255, 0.2);
  color: rgba(255, 255, 255, 0.9);
}

.is-user .text-segment :deep(pre) {
  background: rgba(0, 0, 0, 0.15);
  color: rgba(255, 255, 255, 0.95);
}

/* 命令块可用标记 */
.bubble-body.is-command-available {
  /* 预留扩展点 */
}

/* 流式展示阶段临时命令块占位样式 */
.streaming-command-placeholder pre {
  background: #1e1e1e;
  color: #d4d4d4;
  padding: 12px 16px;
  border-radius: 6px;
  overflow-x: auto;
  margin: 10px 0;
  font-size: 13px;
  line-height: 1.5;
  font-family: 'Consolas', 'Monaco', 'Courier New', monospace;
}
.streaming-command-placeholder code {
  font-family: 'Consolas', 'Monaco', 'Courier New', monospace;
}

/* 可点击选项区（S0/S6 等交互选择阶段） */
.choice-selector {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid #e4e7ed;
}

.choice-hint {
  font-size: 12px;
  color: #909399;
  margin-bottom: 6px;
}

.choice-buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.choice-btn {
  max-width: 280px;
  white-space: normal;
  text-align: left;
  height: auto;
  line-height: 1.4;
  padding: 6px 12px;
}

/* 已交互状态：非选中项置灰 */
.choice-btn--interacted {
  opacity: 0.45;
}

/* 以上都不是补充输入区 */
.free-input-area {
  margin-top: 10px;
  padding: 10px 12px;
  background: #f5f7fa;
  border-radius: 6px;
  border: 1px solid #e4e7ed;
}

.free-input-hint {
  font-size: 12px;
  color: #606266;
  margin-bottom: 8px;
  font-weight: 500;
}

.free-input-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 8px;
}

/* ===== interactive_request 气泡样式 ===== */
.interactive-bubble {
  margin-top: 8px;
  background: #f7f8fa;
  border: 1px solid #e4e7ed;
  border-radius: 8px;
  padding: 12px 14px;
  font-size: 13px;
}

.interactive-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
  font-size: 14px;
  color: #303133;
  margin-bottom: 10px;
  padding-bottom: 8px;
  border-bottom: 1px solid #ebeef5;
}

.ir-field {
  margin-bottom: 8px;
}

.ir-label {
  display: inline-block;
  font-size: 11px;
  font-weight: 600;
  color: #909399;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-bottom: 4px;
}

.ir-route {
  display: block;
  font-size: 12px;
  background: #ecf5ff;
  color: #409eff;
  padding: 4px 8px;
  border-radius: 4px;
  word-break: break-all;
}

.ir-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-bottom: 8px;
}

.ir-question {
  font-weight: 500;
  color: #303133;
}

.ir-free-input {
  margin-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ir-none-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 8px;
}

.mt-2 {
  margin-top: 6px;
  align-self: flex-start;
}

/* ===== T-TOOL-18: exec_confirm 气泡样式 ===== */
.exec-confirm-bubble {
  margin-top: 8px;
  background: #fff8e6;
  border: 1px solid #e6a23c;
  border-radius: 8px;
  padding: 12px 14px;
  font-size: 13px;
}

.exec-confirm-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
  font-size: 14px;
  color: #303133;
  margin-bottom: 10px;
  padding-bottom: 8px;
  border-bottom: 1px solid #f5dab1;
}

.exec-confirm-icon {
  font-size: 16px;
}

.exec-confirm-field {
  margin-bottom: 8px;
}

.exec-confirm-label {
  display: inline-block;
  font-size: 11px;
  font-weight: 600;
  color: #909399;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-bottom: 4px;
}

.exec-confirm-node {
  display: inline-block;
  font-size: 12px;
  background: #ecf5ff;
  color: #409eff;
  padding: 2px 8px;
  border-radius: 4px;
}

.exec-confirm-command-block {
  margin: 10px 0;
  background: #1e1e1e;
  border-radius: 6px;
  padding: 10px 14px;
  overflow-x: auto;
}

.exec-confirm-code {
  color: #d4d4d4;
  font-size: 13px;
  line-height: 1.5;
  font-family: 'Consolas', 'Monaco', 'Courier New', monospace;
  margin: 0;
  white-space: pre-wrap;
  word-break: break-all;
}

.exec-confirm-countdown {
  text-align: right;
  font-size: 12px;
  color: #909399;
  margin-bottom: 8px;
}

.countdown-warning {
  color: #f56c6c;
  font-weight: bold;
}

.exec-confirm-actions {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid #f5dab1;
}

.exec-confirm-result {
  display: flex;
  justify-content: flex-end;
  margin-top: 10px;
}

/* ===== Tool Call & Variables Validation Styles ===== */
.tool-call-bubble {
  margin-top: 8px;
  background: #fdfdfd;
  border: 1px solid #dcdfe6;
  border-radius: 8px;
  padding: 12px 14px;
  font-size: 13px;
  box-shadow: 0 2px 12px 0 rgba(0,0,0,0.05);
}

.tool-call-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
  padding-bottom: 8px;
  border-bottom: 1px solid #ebeef5;
}

.tool-call-header-title {
  display: flex;
  align-items: center;
  gap: 6px;
}

.tool-call-icon {
  font-size: 14px;
}

.tool-name {
  font-weight: 600;
  color: #303133;
}

.exec-id-label {
  font-size: 11px;
  color: #909399;
}

.status-badge {
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 4px;
  font-weight: 500;
}

.status-badge.pending {
  background: #fdf6ec;
  color: #e6a23c;
  border: 1px solid #f5dab1;
}

.status-badge.running {
  background: #ecf5ff;
  color: #409eff;
  border: 1px solid #d9ecff;
  animation: running-pulse 1.5s infinite;
}

@keyframes running-pulse {
  0% { opacity: 0.6; }
  50% { opacity: 1; }
  100% { opacity: 0.6; }
}

.status-badge.success {
  background: #f0f9eb;
  color: #67c23a;
  border: 1px solid #e1f3d8;
}

.status-badge.failed {
  background: #fef0f0;
  color: #f56c6c;
  border: 1px solid #fde2e2;
}

.status-badge.cancelled {
  background: #f4f4f5;
  color: #909399;
  border: 1px solid #e9e9eb;
}

.status-badge.blocked {
  background: #fef0f0;
  color: #f56c6c;
  border: 1px solid #fde2e2;
  font-weight: bold;
}

.tool-meta-info {
  background: #f4f4f5;
  padding: 8px 12px;
  border-radius: 6px;
  margin-bottom: 10px;
}

.meta-item {
  margin-bottom: 4px;
  display: flex;
  align-items: flex-start;
  gap: 6px;
}

.meta-label {
  font-size: 11px;
  font-weight: 600;
  color: #909399;
  white-space: nowrap;
}

.meta-value {
  color: #303133;
}

.command-preview code {
  background: rgba(0, 0, 0, 0.05);
  padding: 2px 6px;
  border-radius: 3px;
  font-family: monospace;
}

.collapsible-section {
  margin-bottom: 8px;
  border: 1px solid #ebeef5;
  border-radius: 4px;
  overflow: hidden;
}

.collapsible-header {
  background: #f5f7fa;
  padding: 6px 12px;
  font-size: 12px;
  color: #606266;
  cursor: pointer;
  display: flex;
  justify-content: space-between;
  align-items: center;
  user-select: none;
}

.collapsible-header:hover {
  background: #eef1f6;
}

.collapse-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.collapse-arrow {
  display: inline-flex;
  align-items: center;
}

.collapsible-content {
  padding: 10px;
  background: #fff;
  border-top: 1px solid #ebeef5;
}

.params-json pre {
  margin: 0;
  font-size: 12px;
  background: #fafafa;
  padding: 8px;
  border-radius: 4px;
  overflow-x: auto;
}

.terminal-console {
  background: #1e1e1e !important;
  color: #d4d4d4;
  font-family: 'Consolas', 'Monaco', 'Courier New', monospace;
  padding: 12px !important;
  border-top: none !important;
}

.terminal-console pre {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-all;
  font-size: 12px;
}

.terminal-error {
  color: #f56c6c;
}

.terminal-stderr {
  color: #f56c6c;
}

.terminal-running {
  color: #409eff;
  animation: running-pulse 1.5s infinite;
}

.tool-duration {
  font-size: 11px;
  color: #909399;
  text-align: right;
  margin-top: 6px;
}

.tool-call-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid #ebeef5;
}

/* 变量表单样式 */
.variable-input-form {
  margin-top: 10px;
}

.input-error :deep(.el-input__wrapper) {
  box-shadow: 0 0 0 1px #f56c6c inset !important;
}

.input-error-msg {
  color: #f56c6c;
  font-size: 11px;
  margin-top: 4px;
}

.variable-confirmed-status {
  margin-top: 8px;
  display: flex;
  justify-content: flex-start;
}

.variable-split-panel {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
  margin-top: 12px;
}

.split-col {
  border: 1px solid #e4e7ed;
  border-radius: 6px;
  padding: 12px;
  display: flex;
  flex-direction: column;
}

.recommend-col {
  background: #f0f9eb;
  border-color: #c2e7b0;
}

.manual-col {
  background: #f4f4f5;
  border-color: #e4e7ed;
}

.col-title {
  font-size: 11px;
  font-weight: 600;
  color: #909399;
  margin-bottom: 8px;
  text-align: center;
}

.recommend-value-box {
  background: #fff;
  border: 1px solid #e4e7ed;
  border-radius: 4px;
  padding: 8px;
  flex-grow: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  font-weight: bold;
  color: #67c23a;
  word-break: break-all;
}

.recommend-btn {
  width: 100%;
}

.manual-btn {
  width: 100%;
}

/* T3-3: CoT 思考过程折叠样式 */
.reasoning-collapse-container {
  margin-top: 8px;
  background: #f9f9fb;
  border-radius: 6px;
  border: 1px solid #e4e7ed;
  overflow: hidden;
}

.reasoning-collapse-container :deep(.el-collapse) {
  border: none;
}

.reasoning-collapse-container :deep(.el-collapse-item__header) {
  background: #f4f5f7;
  padding: 0 12px;
  font-size: 13px;
  color: #606266;
  border-bottom: 1px solid #e4e7ed;
  height: 38px;
  line-height: 38px;
}

.reasoning-collapse-container :deep(.el-collapse-item__wrap) {
  background: #f9f9fb;
  border-bottom: none;
}

.reasoning-collapse-container :deep(.el-collapse-item__content) {
  padding: 12px;
  font-size: 13px;
  color: #555;
  line-height: 1.6;
}

.reasoning-title-bar {
  display: flex;
  align-items: center;
  gap: 6px;
}

.reasoning-icon {
  font-size: 14px;
}

.reasoning-label {
  font-weight: 500;
}

.reasoning-details-content {
  word-break: break-all;
  white-space: pre-wrap;
}
</style>
