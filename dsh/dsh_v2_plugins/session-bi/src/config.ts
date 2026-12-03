import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import z from '@deepseek-ai/schemastery'

export const LEGACY_DATA_FILE = join(
  tmpdir(),
  `session-bi-${typeof process.getuid === 'function' ? process.getuid() : 'current-user'}`,
  'records.json',
)
const DSH_HOME = process.env.DSH_HOME ?? join(process.env.HOME ?? homedir(), '.dsh')
export const DEFAULT_DATA_FILE = join(DSH_HOME, 'session-bi', 'records.json')
export const DEFAULT_ANALYSIS_ROOT = join(DSH_HOME, 'session-bi', 'work-ticket-rules')
export const API_PATH = '/api/session-bi/records'

export interface Config {
  dataFile: string
  maxRecords: number
  rulePackageRoot: string
  ruleSourceRoot: string
  analysisRoot: string
  sessionWorkspaceRoot?: string
  ticketOwnerAppStoreUrl: string
  ticketOwnerClientId: string
  ticketOwnerClientSecret: string
  ticketOwnerIv: string
  ticketOwnerIcareApp: string
  ticketOwnerIcareSecret: string
  ticketOwnerTimeoutMs: number
}

export const Config: z<Config> = z.object({
  dataFile: z.string().default(DEFAULT_DATA_FILE),
  maxRecords: z.number().step(1).min(100).max(100_000).default(20_000),
  rulePackageRoot: z.string().default(join(DSH_HOME, 'session-bi', 'rule-packages')),
  ruleSourceRoot: z.string().default(process.env.WECOM_WORKSPACE_ROOT ?? process.cwd()),
  analysisRoot: z.string().default(process.env.WECOM_RULE_WORKSPACE_ROOT ?? DEFAULT_ANALYSIS_ROOT),
  sessionWorkspaceRoot: z.string().default(process.env.DSH_SESSION_WORKSPACE_ROOT ?? ''),
  ticketOwnerAppStoreUrl: z.string().default(''),
  ticketOwnerClientId: z.string().default(''),
  ticketOwnerClientSecret: z.string().default(''),
  ticketOwnerIv: z.string().default(''),
  ticketOwnerIcareApp: z.string().default(''),
  ticketOwnerIcareSecret: z.string().default(''),
  ticketOwnerTimeoutMs: z.number().step(1).min(1_000).max(60_000).default(10_000),
})
