import assert from 'node:assert/strict'
import test from 'node:test'
import { resolvePreset } from '../integration/preset.mjs'

const plugins = [
  { id: 'hci-weknora-agent-guard', name: './agent-guard.mjs' },
  { id: 'hci-weknora-evidence-tools', name: './evidence-tools.mjs' },
  { id: 'hci-weknora-flow-gate', name: './flow-gate.mjs' },
  { id: 'hci-weknora-find-document', name: './find-document.mjs' },
  { id: 'persona', name: '@deepseek-ai/dsh-persona', config: { prefix: 'base. ' } },
  { id: 'weknora-hci-knowledge', name: '@wxg-prc-cpg/dsh-weknora' },
  { id: 'weknora-hci-quick-agent', name: '@wxg-prc-cpg/dsh-weknora' },
  { id: 'weknora-hci-reasoning-agent', name: '@wxg-prc-cpg/dsh-weknora' },
]

test('preset mounts local guards and the official WeKnora plugin', () => {
  const preset = resolvePreset({
    id: 'hci-weknora', plugins,
    workspaceRoot: '/tmp/workspace', fallbackSupportRoot: '',
    baseUrl: 'http://127.0.0.1:8080/api/v1', apiKey: 'secret',
    caseKnowledgeBaseIds: ['kb-cases'], playbookKnowledgeBaseIds: ['kb-playbooks'],
    agentKnowledgeBaseIds: ['kb-test'], quickAgentId: 'agent-quick', reasoningAgentId: 'agent-reasoning',
    investigationKbSearchEnabled: false,
  })
  const knowledge = preset.plugins.find(item => item.id === 'weknora-hci-knowledge')
  assert.match(knowledge.name, /dsh-weknora\/dist\/index\.js$/)
  assert.deepEqual(knowledge.config.knowledgeBaseIds, ['kb-cases', 'kb-playbooks'])
  assert.equal(knowledge.config.tools.ask, false)
  assert.equal(knowledge.config.toolPrefix, 'hci_kb')
  const persona = preset.plugins.find(item => item.id === 'persona')
  assert.match(persona.config.prefix, /kb-cases/)
  assert.match(persona.config.prefix, /kb-playbooks/)
  const gate = preset.plugins.find(item => item.id === 'hci-weknora-flow-gate')
  assert.deepEqual(gate.config.caseKnowledgeBaseIds, ['kb-cases'])
  assert.equal(gate.config.investigationKbSearchEnabled, false)
  assert.equal(preset.plugins.find(item => item.id === 'hci-weknora-agent-guard').config.investigationKbSearchEnabled, false)
  assert.match(persona.config.prefix, /默认关闭/)
  const find = preset.plugins.find(item => item.id === 'hci-weknora-find-document')
  assert.match(find.name, /integration\/find-document\.mjs$/)
  assert.deepEqual(find.config.knowledgeBaseIds, ['kb-cases', 'kb-playbooks'])
  const evidence = preset.plugins.find(item => item.id === 'hci-weknora-evidence-tools')
  assert.equal(evidence.config.allowFallbackSupportRoot, false)
  assert.equal(evidence.config.vdiRoot, undefined)
  assert.equal(evidence.config.windumpRoot, '/opt/dsh-offline-tools/windump-linux')
  assert.equal(evidence.config.pythonPath, '/opt/windump-venv/bin/python')
  assert.equal(evidence.config.windowsToolsRoot, '/opt/dsh-offline-tools/windows-log-tools')
  assert.equal(evidence.config.windowsToolsPythonPath, '/opt/windows-log-venv/bin/python')
  const quick = preset.plugins.find(item => item.id === 'weknora-hci-quick-agent')
  assert.match(quick.name, /integration\/agent-tools\.mjs$/)
  assert.equal(quick.config.agentId, 'agent-quick')
  assert.equal(quick.config.toolPrefix, 'hci_quick')
  assert.deepEqual(quick.config.knowledgeBaseIds, ['kb-test'])
  assert.deepEqual(quick.config.tools, {
    listKnowledgeBases: false, search: false, readDocument: false, ask: true,
  })
  const reasoning = preset.plugins.find(item => item.id === 'weknora-hci-reasoning-agent')
  assert.match(reasoning.name, /integration\/agent-tools\.mjs$/)
  assert.equal(reasoning.config.agentId, 'agent-reasoning')
  assert.equal(reasoning.config.toolPrefix, 'hci_reasoning')
})

test('preset requires a support-package source', () => {
  assert.throws(() => resolvePreset({ plugins, workspaceRoot: '', fallbackSupportRoot: '' }), /WECOM_WORKSPACE_ROOT/)
})
