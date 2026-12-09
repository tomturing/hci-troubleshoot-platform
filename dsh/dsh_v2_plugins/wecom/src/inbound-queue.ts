import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { BaseMessage, WsFrame } from '@wecom/aibot-node-sdk'

interface PendingFrame {
  readonly msgid: string
  readonly frame: WsFrame<BaseMessage>
  readonly queuedAt: number
}

/** 把企微入站帧先落盘，避免发布窗口中消息只存在内存。 */
export class PendingInboundQueue {
  private readonly filePath: string
  private pending = new Map<string, PendingFrame>()
  private writeChain: Promise<void> = Promise.resolve()

  constructor(filePath = join(process.env.DSH_HOME ?? '/tmp', 'wecom', 'pending-messages.json')) {
    this.filePath = filePath
  }

  async initialize(): Promise<void> {
    try {
      const parsed = JSON.parse(await readFile(this.filePath, 'utf8')) as unknown
      if (!Array.isArray(parsed)) return
      for (const item of parsed) {
        if (typeof item?.msgid === 'string' && item.frame?.body !== undefined) this.pending.set(item.msgid, item)
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }

  /** 入队；同 msgid 已在队列中时返回 false，调用方据此跳过重复投递。 */
  async enqueue(frame: WsFrame<BaseMessage>): Promise<boolean> {
    const msgid = frame.body?.msgid
    if (!msgid || this.pending.has(msgid)) return false
    this.pending.set(msgid, { msgid, frame, queuedAt: Date.now() })
    await this.persist()
    return true
  }

  async remove(msgid: string): Promise<void> {
    if (!this.pending.delete(msgid)) return
    await this.persist()
  }

  frames(): WsFrame<BaseMessage>[] {
    return [...this.pending.values()].sort((a, b) => a.queuedAt - b.queuedAt).map(item => item.frame)
  }

  private persist(): Promise<void> {
    const write = this.writeChain.then(async () => {
      await mkdir(dirname(this.filePath), { recursive: true })
      const temp = this.filePath + '.' + process.pid + '.tmp'
      await writeFile(temp, JSON.stringify([...this.pending.values()]), { mode: 0o600 })
      await rename(temp, this.filePath)
    }).catch(error => {
      return rm(this.filePath + '.' + process.pid + '.tmp', { force: true }).then(() => { throw error })
    })
    this.writeChain = write.catch(() => undefined)
    return write
  }
}
