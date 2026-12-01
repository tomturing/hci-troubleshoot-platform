// 强制加载 DSH Agent 与 Session 的 Cordis 类型扩展，避免独立插件工程遗漏上下文声明。
import type {} from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-session'
