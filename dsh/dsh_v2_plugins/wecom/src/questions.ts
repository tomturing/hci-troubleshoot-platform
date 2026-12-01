import { randomInt, randomUUID } from 'node:crypto'
import type {
  AskUserQuestionAnswer,
  AskUserQuestionItem,
  AskUserQuestionRequest,
} from '@deepseek-ai/dsh-user-questions'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { TemplateCard } from '@wecom/aibot-node-sdk'
import { truncateUtf8 } from './util.js'

declare module '@deepseek-ai/cordis' {
  interface Events {
    /** Ask the active WeCom conversation for structured user input. */
    'user-questions/request'(
      request: AskUserQuestionRequest,
      next: () => Promise<AskUserQuestionAnswer>,
    ): Promise<AskUserQuestionAnswer>
  }
}

export type QuestionCommand =
  | { kind: 'select'; code: string; question: number; options: number[] }
  | { kind: 'custom'; code: string; question: number; text: string }
  | { kind: 'skip'; code: string; question?: number }
  | { kind: 'submit'; code: string; option?: number; custom?: string }

export interface QuestionCommandResult {
  accepted: boolean
  message: string
}

export interface QuestionCardSelection {
  questionKey: string
  optionIds: string[]
}

export type QuestionCardSender = (card: TemplateCard) => Promise<void>

interface DraftAnswer {
  selected: string[]
  custom?: string
  skipped: boolean
}

interface PendingQuestion {
  conversationId: string
  code: string
  taskId?: string
  questions: AskUserQuestionItem[]
  drafts: DraftAnswer[]
  continued: boolean
  lateSubmit?: (answer: AskUserQuestionAnswer) => boolean
  finish(answer: AskUserQuestionAnswer): boolean
  fail(reason: unknown): boolean
}

export interface CompatibleQuestionRequest extends AskUserQuestionRequest {
  agent?: Agent
  wait?: { callId: string; timed?: boolean }
}

/** Parse WeCom commands used to stage, skip, and submit user-question answers. */
export function parseQuestionCommand(text: string): QuestionCommand | 'invalid' | undefined {
  const trimmed = text.trim()
  if (!/^\/(?:select|custom|skip|submit)(?:\s|$)/iu.test(trimmed)) return undefined
  let match = /^\/select\s+([0-9]{6})\s+([1-9][0-9]*)\s+([1-9][0-9]*(?:,[1-9][0-9]*)*)$/iu.exec(trimmed)
  if (match !== null) {
    return {
      kind: 'select', code: match[1] as string, question: Number(match[2]),
      options: (match[3] as string).split(',').map(Number),
    }
  }
  match = /^\/custom\s+([0-9]{6})\s+([1-9][0-9]*)\s+([\s\S]*\S)$/iu.exec(trimmed)
  if (match !== null) return { kind: 'custom', code: match[1] as string, question: Number(match[2]), text: match[3] as string }
  match = /^\/skip\s+([0-9]{6})(?:\s+([1-9][0-9]*))?$/iu.exec(trimmed)
  if (match !== null) return { kind: 'skip', code: match[1] as string, ...(match[2] === undefined ? {} : { question: Number(match[2]) }) }
  match = /^\/submit\s+([0-9]{6})(?:\s+([1-9][0-9]*)(?:\s+([\s\S]*\S))?)?$/iu.exec(trimmed)
  if (match !== null) {
    return {
      kind: 'submit', code: match[1] as string,
      ...(match[2] === undefined ? {} : { option: Number(match[2]) }),
      ...(match[3] === undefined ? {} : { custom: match[3] }),
    }
  }
  return 'invalid'
}

/** Own pending Harness user questions for WeCom conversations. */
export class WeComQuestionRegistry {
  private readonly pending = new Map<string, PendingQuestion>()
  private readonly cards = new Map<string, PendingQuestion>()

  async request(
    conversationId: string,
    request: CompatibleQuestionRequest,
    sendPrompt: (text: string) => Promise<void>,
    lateSubmit?: (answer: AskUserQuestionAnswer) => boolean,
    sendCard?: QuestionCardSender,
  ): Promise<AskUserQuestionAnswer> {
    request.signal?.throwIfAborted()
    const code = this.createCode(conversationId)
    const key = questionKey(conversationId, code)
    const answer = Promise.withResolvers<AskUserQuestionAnswer>()
    let settled = false
    const onAbort = () => {
      const reason = request.signal?.reason ?? new Error('user question aborted')
      if (request.wait?.timed && lateSubmit !== undefined && !settled) {
        settled = true
        pending.continued = true
        request.signal?.removeEventListener('abort', onAbort)
        answer.reject(reason)
        return
      }
      pending.fail(reason)
    }
    const pending: PendingQuestion = {
      conversationId,
      code,
      ...(sendCard === undefined ? {} : { taskId: `dshq_${randomUUID().replaceAll('-', '')}` }),
      questions: request.questions,
      drafts: request.questions.map(() => ({ selected: [], skipped: false })),
      continued: false,
      ...(lateSubmit === undefined ? {} : { lateSubmit }),
      finish: (value) => {
        if (pending.continued) {
          const accepted = pending.lateSubmit?.(value) ?? false
          this.pending.delete(key)
          if (pending.taskId !== undefined) this.cards.delete(pending.taskId)
          return accepted
        }
        if (settled) return false
        settled = true
        this.pending.delete(key)
        if (pending.taskId !== undefined) this.cards.delete(pending.taskId)
        request.signal?.removeEventListener('abort', onAbort)
        answer.resolve(value)
        return true
      },
      fail: (reason) => {
        if (pending.continued) {
          pending.continued = false
          this.pending.delete(key)
          if (pending.taskId !== undefined) this.cards.delete(pending.taskId)
          return true
        }
        if (settled) return false
        settled = true
        this.pending.delete(key)
        if (pending.taskId !== undefined) this.cards.delete(pending.taskId)
        request.signal?.removeEventListener('abort', onAbort)
        answer.reject(reason)
        return true
      },
    }
    this.pending.set(key, pending)
    if (pending.taskId !== undefined) this.cards.set(pending.taskId, pending)
    request.signal?.addEventListener('abort', onAbort, { once: true })
    try {
      const card = pending.taskId === undefined ? undefined : buildQuestionCard(pending.questions, pending.taskId, code)
      if (card !== undefined && sendCard !== undefined) {
        try {
          await sendCard(card)
        } catch {
          await sendPrompt(formatQuestionPrompt(request.questions, code))
        }
      } else {
        await sendPrompt(formatQuestionPrompt(request.questions, code))
      }
    } catch (error) {
      pending.fail(error)
    }
    return answer.promise
  }

  apply(conversationId: string, command: QuestionCommand): QuestionCommandResult {
    const pending = this.pending.get(questionKey(conversationId, command.code))
    if (pending === undefined) return { accepted: false, message: `没有找到待处理的交互问题 ${command.code}。` }
    if (command.kind === 'select') return this.select(pending, command.question, command.options)
    if (command.kind === 'custom') return this.custom(pending, command.question, command.text)
    if (command.kind === 'skip') return this.skip(pending, command.question)
    if (command.option !== undefined) {
      if (pending.questions.length !== 1) {
        return { accepted: false, message: '多问题交互请先用 /select 或 /custom 填写，再用 /submit 提交。' }
      }
      const selected = this.select(pending, 1, [command.option])
      if (!selected.accepted) return selected
      if (command.custom !== undefined) this.custom(pending, 1, command.custom)
    }
    return this.submit(pending)
  }

  /** Apply one template-card callback from the originating conversation. */
  applyCard(
    taskId: string,
    eventKey: string | undefined,
    selections: readonly QuestionCardSelection[],
  ): QuestionCommandResult {
    const pending = this.cards.get(taskId)
    if (pending === undefined) {
      return { accepted: false, message: '该交互卡片已失效或已经提交。' }
    }
    const option = /^option_([1-9][0-9]*)$/u.exec(eventKey ?? '')?.[1]
    if (option !== undefined) {
      const selected = this.select(pending, 1, [Number(option)])
      return selected.accepted ? this.submit(pending) : selected
    }
    if (eventKey !== 'submit') return { accepted: false, message: '无法识别该卡片操作。' }
    for (const selection of selections) {
      const question = /^q([1-9][0-9]*)$/u.exec(selection.questionKey)?.[1]
      if (question === undefined) continue
      const options = selection.optionIds.flatMap((id) => {
        const value = /^o([1-9][0-9]*)$/u.exec(id)?.[1]
        return value === undefined ? [] : [Number(value)]
      })
      if (options.length === 0) continue
      const selected = this.select(pending, Number(question), options)
      if (!selected.accepted) return selected
    }
    return this.submit(pending)
  }

  cancelConversation(conversationId: string): boolean {
    let cancelled = false
    for (const pending of [...this.pending.values()]) {
      if (pending.conversationId !== conversationId) continue
      cancelled = pending.fail(new Error('WeCom conversation cancelled')) || cancelled
    }
    return cancelled
  }

  cancelAll(): void {
    for (const pending of [...this.pending.values()]) pending.fail(new Error('WeCom channel stopped'))
  }

  private select(pending: PendingQuestion, questionNumber: number, optionNumbers: number[]): QuestionCommandResult {
    const question = pending.questions[questionNumber - 1]
    const draft = pending.drafts[questionNumber - 1]
    if (question === undefined || draft === undefined) return { accepted: false, message: `问题序号 ${questionNumber} 不存在。` }
    const options = optionNumbers.map(number => question.options?.[number - 1]?.label)
    if (options.some(label => label === undefined)) return { accepted: false, message: '选项序号不存在，请按问题消息中的编号选择。' }
    if (!question.multiSelect && options.length !== 1) return { accepted: false, message: '该问题只能选择一个选项。' }
    draft.selected = [...new Set(options as string[])]
    draft.skipped = false
    return { accepted: true, message: `已记录问题 ${questionNumber}：${draft.selected.join('、')}。回复 /submit ${pending.code} 提交。` }
  }

  private custom(pending: PendingQuestion, questionNumber: number, text: string): QuestionCommandResult {
    const question = pending.questions[questionNumber - 1]
    const draft = pending.drafts[questionNumber - 1]
    if (question === undefined || draft === undefined) return { accepted: false, message: `问题序号 ${questionNumber} 不存在。` }
    if (question.intent !== undefined) return { accepted: false, message: '计划审核和权限决策只能选择给定选项，不能填写自定义答案。' }
    draft.custom = text.trim()
    draft.skipped = false
    return { accepted: true, message: `已记录问题 ${questionNumber} 的自定义答案。回复 /submit ${pending.code} 提交。` }
  }

  private skip(pending: PendingQuestion, questionNumber?: number): QuestionCommandResult {
    const indexes = questionNumber === undefined ? pending.questions.map((_, index) => index) : [questionNumber - 1]
    if (indexes.some(index => pending.drafts[index] === undefined)) return { accepted: false, message: `问题序号 ${String(questionNumber)} 不存在。` }
    if (indexes.some(index => pending.questions[index]?.intent !== undefined)) {
      return { accepted: false, message: '计划审核和权限决策不能跳过，请选择批准或拒绝选项。' }
    }
    for (const index of indexes) pending.drafts[index] = { selected: [], skipped: true }
    return { accepted: true, message: `已跳过${questionNumber === undefined ? '全部问题' : `问题 ${questionNumber}`}。回复 /submit ${pending.code} 提交。` }
  }

  private submit(pending: PendingQuestion): QuestionCommandResult {
    const missing = pending.drafts.findIndex(draft => !draft.skipped && draft.selected.length === 0 && !draft.custom?.trim())
    if (missing >= 0) return { accepted: false, message: `问题 ${missing + 1} 尚未回答；请选择、自定义或跳过后再提交。` }
    const answers = pending.questions.map((question, index) => {
      const draft = pending.drafts[index] as DraftAnswer
      return {
        id: question.id,
        selected: draft.skipped ? [] : draft.selected,
        ...(draft.skipped || !draft.custom?.trim() ? {} : { custom: draft.custom.trim() }),
      }
    })
    const continued = pending.continued
    if (!pending.finish({ answers })) return { accepted: false, message: '该交互问题已不再接受答案。' }
    return {
      accepted: true,
      message: continued ? '迟到答案已提交，将作为新一轮继续分析。' : '答案已提交，分析会话正在继续。',
    }
  }

  private createCode(conversationId: string): string {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const code = String(randomInt(100_000, 1_000_000))
      if (!this.pending.has(questionKey(conversationId, code))) return code
    }
    throw new Error('wecom-channel: could not allocate a unique question code')
  }
}

export function formatQuestionPrompt(questions: readonly AskUserQuestionItem[], code: string): string {
  const lines = [`需要回答交互问题（${code}）`]
  questions.forEach((question, questionIndex) => {
    const intent = question.intent?.kind === 'plan-review'
      ? '[计划审核] '
      : question.intent?.kind === 'approval' ? '[权限决策] ' : ''
    lines.push('', `${questionIndex + 1}. ${intent}${question.header ? `[${question.header}] ` : ''}${question.question}`)
    if (question.detail) lines.push(question.detail)
    question.options?.forEach((option, optionIndex) => {
      lines.push(`   ${optionIndex + 1}) ${option.label}${option.description ? ` — ${option.description}` : ''}`)
    })
  })
  if (questions.length === 1) lines.push('', `快速提交：/submit ${code} <选项序号> [自定义补充]`)
  lines.push(
    `选择：/select ${code} <问题序号> <选项序号[,选项序号]>`,
    `自定义：/custom ${code} <问题序号> <文本>`,
    `跳过：/skip ${code} [问题序号]`,
    `提交：/submit ${code}`,
  )
  return truncateUtf8(lines.join('\n'), 20_000)
}

/** Build the richest WeCom-native card that preserves the Harness answer encoding. */
export function buildQuestionCard(
  questions: readonly AskUserQuestionItem[],
  taskId: string,
  questionCode = taskId,
): TemplateCard | undefined {
  if (questions.length === 1) {
    const question = questions[0] as AskUserQuestionItem
    const options = question.options ?? []
    if (question.intent !== undefined && options.length > 0 && options.length <= 6) {
      return {
        card_type: 'button_interaction',
        main_title: { title: clip(question.header || intentTitle(question), 26), desc: clip(question.question, 30) },
        ...(question.detail === undefined ? {} : { sub_title_text: clip(question.detail, 112) }),
        button_list: options.map((option, index) => ({
          text: clip(option.label, 10), key: `option_${index + 1}`, style: option.label === question.intent?.approve ? 1 : 2,
        })),
        task_id: taskId,
      }
    }
    if (options.length > 0 && options.length <= 20) {
      return {
        card_type: 'vote_interaction',
        main_title: { title: clip(question.header || '请选择', 26), desc: clip(question.question, 30) },
        ...(question.detail === undefined ? {} : { sub_title_text: clip(question.detail, 112) }),
        checkbox: {
          question_key: 'q1',
          mode: question.multiSelect ? 1 : 0,
          option_list: options.map((option, index) => ({ id: `o${index + 1}`, text: clip(option.label, 11) })),
        },
        submit_button: { text: '提交', key: 'submit' },
        task_id: taskId,
      }
    }
    return undefined
  }
  if (questions.length <= 3 && questions.every(question =>
    !question.multiSelect && question.intent === undefined
    && (question.options?.length ?? 0) >= 1 && (question.options?.length ?? 0) <= 10)) {
    return {
      card_type: 'multiple_interaction',
      main_title: { title: '请完成以下选择', desc: `${questions.length} 个问题` },
      select_list: questions.map((question, questionIndex) => ({
        question_key: `q${questionIndex + 1}`,
        title: clip(question.header || question.question, 13),
        option_list: (question.options ?? []).map((option, optionIndex) => ({
          id: `o${optionIndex + 1}`,
          text: clip(option.label, 10),
        })),
      })),
      submit_button: { text: '提交', key: 'submit' },
      task_id: taskId,
    }
  }

  // A common Harness request mixes selectable questions with one or more
  // free-text questions.  WeCom's multiple_interaction card cannot collect
  // arbitrary text, but it can still collect the selectable part.  Keep the
  // original question numbers in the card and explicitly direct the user to
  // /custom for the remaining questions instead of falling back to a plain
  // text prompt for the whole interaction.
  if (questions.length <= 3) {
    const selectable = questions
      .map((question, index) => ({ question, index }))
      .filter(({ question }) =>
        !question.multiSelect && question.intent === undefined
        && (question.options?.length ?? 0) >= 1 && (question.options?.length ?? 0) <= 10)
    if (selectable.length > 0 && selectable.length <= 3) {
      const freeText = questions
        .map((question, index) => ({ question, index }))
        .filter(({ question }) =>
          question.intent === undefined && (question.options?.length ?? 0) === 0)
      const freeTextHint = freeText.length === 0 ? undefined : clip(
        `文字问题：${freeText.map(({ question, index }) =>
          `第${index + 1}题${question.header ? `「${question.header}」` : ''}`
        ).join('、')}。请回复 /custom ${questionCode} ${freeText[0]?.index === undefined ? 1 : freeText[0].index + 1} <文本> 后再点击“提交”。`,
        112,
      )
      return {
        card_type: 'multiple_interaction',
        main_title: { title: '请完成交互问题', desc: `${selectable.length} 个选择题${freeText.length > 0 ? `，${freeText.length} 个文字题` : ''}` },
        ...(freeTextHint === undefined ? {} : { sub_title_text: freeTextHint }),
        select_list: selectable.map(({ question, index }) => ({
          question_key: `q${index + 1}`,
          title: clip(question.header || question.question, 13),
          option_list: (question.options ?? []).map((option, optionIndex) => ({
            id: `o${optionIndex + 1}`,
            text: clip(option.label, 10),
          })),
        })),
        submit_button: { text: '提交', key: 'submit' },
        task_id: taskId,
      }
    }
  }
  return undefined
}

function intentTitle(question: AskUserQuestionItem): string {
  return question.intent?.kind === 'plan-review' ? '计划审核' : '权限决策'
}

function clip(text: string, limit: number): string {
  return [...text].slice(0, limit).join('')
}

function questionKey(conversationId: string, code: string): string {
  return conversationId + '\0' + code
}
