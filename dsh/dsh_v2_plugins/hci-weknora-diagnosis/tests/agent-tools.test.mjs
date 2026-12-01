import assert from 'node:assert/strict'
import test from 'node:test'
import { definition } from '../integration/agent-tools.mjs'

test('fixed agent tool exposes only query and continuation session', () => {
  const tool = definition({
    baseUrl: 'http://127.0.0.1:8080/api/v1',
    apiKey: 'test',
    agentId: 'agent-hci',
    knowledgeBaseIds: ['kb-test'],
    toolPrefix: 'hci_quick',
    tools: { listKnowledgeBases: false, search: false, readDocument: false, ask: true },
  })
  assert.equal(tool.name, 'hci_quick_ask')
  assert.deepEqual(Object.keys(tool.parameters.properties).sort(), ['query', 'session_id'])
  assert.equal(tool.parameters.additionalProperties, false)
})
