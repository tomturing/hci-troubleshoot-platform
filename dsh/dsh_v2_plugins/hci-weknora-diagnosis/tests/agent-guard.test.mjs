import assert from 'node:assert/strict'
import test from 'node:test'
import { apply } from '../integration/agent-guard.mjs'

test('root can orchestrate while direct children only use HCI read tools', () => {
  const guards = []
  const denied = []
  const sections = []
  const prompt = {
    getSectionOrder: name => { assert.equal(name, 'TOOL_WORKFLOW'); return 200 },
    section: value => sections.push(value),
  }
  const listeners = new Map()
  const ctx = { on: (event, listener) => listeners.set(event, listener), systemPrompt: prompt, tools: {
    presentAs: value => assert.equal(value, 'native'),
    schemas: () => [{ name: 'subagent' }, { name: 'workflow' }, { name: 'bash' }],
    restrict: value => denied.push(...value.deny),
    guard: value => guards.push(value),
  } }
  apply(ctx)
  listeners.get('agent/created')({ agent: { ctx: { systemPrompt: prompt } } })
  assert.equal(sections[0].name, 'tool:workflow')
  assert.match(sections[0].text, /independent read-only evidence/)
  assert.deepEqual(denied.sort(), ['bash', 'subagent'])
  assert.equal(guards[0]({ name: 'workflow', agent: { session: { header: {} } } }), undefined)
  assert.match(guards[0]({ name: 'subagent' }), /bounded workflow/)
  const child = { session: { header: { origin: 'subagent', delegationDepth: 1, parentSession: 'root' } } }
  assert.equal(guards[0]({ name: 'mcp__hci_weknora__support_read', agent: child }), undefined)
  assert.equal(guards[0]({ name: 'structured_output', agent: child }), undefined)
  assert.match(guards[0]({ name: 'workflow', agent: child }), /read-only/)
  assert.match(guards[0]({ name: 'hci_finalize', agent: child }), /read-only/)
  assert.match(guards[0]({ name: 'mcp__hci_weknora__support_read', agent: { session: { header: { origin: 'subagent', delegationDepth: 2, parentSession: 'child' } } } }), /direct workflow children/)
  assert.match(guards[0]({ name: 'bash', agent: { session: { header: {} } } }), /support tools/)
})
