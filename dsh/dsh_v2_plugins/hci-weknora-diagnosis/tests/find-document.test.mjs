import assert from 'node:assert/strict'
import test from 'node:test'
import { definition } from '../integration/find-document.mjs'

test('exact document lookup filters the tenant-wide result to the configured HCI KB', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response(JSON.stringify({ data: [
    { id: 'wanted', title: '案例 32050', file_name: '32050.html', knowledge_base_id: 'kb-hci', metadata: { case_id: '32050' } },
    { id: 'foreign', title: '案例 32050', file_name: '32050.html', knowledge_base_id: 'kb-other' },
  ] }), { status: 200, headers: { 'content-type': 'application/json' } })
  try {
    const tool = definition({ baseUrl: 'https://example.test/api/v1', apiKey: 'test', knowledgeBaseIds: ['kb-hci'] })
    const result = await tool.execute({ keyword: '32050' }, { signal: new AbortController().signal })
    assert.deepEqual(result.documents.map(item => item.knowledge_id), ['wanted'])
  } finally {
    globalThis.fetch = originalFetch
  }
})
