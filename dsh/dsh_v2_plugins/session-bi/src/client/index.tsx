import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { SessionBiApp } from './app.js'

const PANEL_ID = 'session-bi'

function BiIcon({ size }: { size: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M4 19.5V5.8a1.8 1.8 0 0 1 1.8-1.8H18.2A1.8 1.8 0 0 1 20 5.8v13.7" />
    <path d="M7.5 16v-4M12 16V8.5M16.5 16v-7" />
  </svg>
}

export const inject = ['slots']

export function apply(ctx: Context): void {
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: PANEL_ID,
    inject: () => ({}),
  }, () => <SessionBiApp />))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    order: 30,
    label: () => '会话运营 BI',
  }, BiIcon))
}
