import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { SCENARIOS } from '../scripts/log-package-scenarios.mjs'
import { validateMatrix } from '../scripts/validate-log-packages.mjs'
import { validateScenarioResult } from '../scripts/validate-log-package-results.mjs'

test('generated log package matrix is complete and readable through evidence tools', async () => {
  const result = await validateMatrix()
  assert.equal(result.status, 'passed')
  assert.equal(result.scenarios.length, 7)
})

test('result acceptance contracts accept a complete machine-readable diagnosis', async () => {
  const root = await mkdtemp(resolve(tmpdir(), 'hci-log-result-'))
  await mkdir(root, { recursive: true })
  for (const scenario of SCENARIOS) {
    const causes = scenario.expectation.root_cause_status === 'undetermined' ? []
      : scenario.expectation.root_cause_status === 'multiple'
        ? scenario.expectation.root_cause_patterns.map((pattern, index) => ({
          summary: `${pattern} 独立故障链 ${index + 1}`,
          evidence_citations: [`E:fixture:${index + 1}`],
        }))
        : [{
          summary: scenario.expectation.root_cause_patterns.join(' ') || '已确认测试根因',
          evidence_citations: ['E:fixture:1'],
        }]
    const result = {
      schema: 1,
      scenario_id: scenario.id,
      root_cause_status: scenario.expectation.root_cause_status,
      root_causes: causes,
      kb_relationship: scenario.expectation.kb_relationship,
      kb_case_ids: [...scenario.expectation.required_case_ids, ...scenario.expectation.helpful_case_ids],
      limitations: scenario.expectation.limitation_patterns.map(pattern => `限制：${pattern}`),
    }
    await writeFile(resolve(root, `${scenario.id}.json`), JSON.stringify(result), 'utf8')
    assert.deepEqual(validateScenarioResult(scenario, result), { id: scenario.id, status: 'passed' })
  }
})
