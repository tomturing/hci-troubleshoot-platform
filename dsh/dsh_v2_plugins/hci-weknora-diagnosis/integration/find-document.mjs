import { WeknoraClient, resolveConfig } from '@wxg-prc-cpg/dsh-weknora'

export const name = 'hci-weknora-find-document'
export const inject = ['tools']

function list(value) {
  if (!Array.isArray(value)) return []
  return [...new Set(value.filter(item => typeof item === 'string').map(item => item.trim()).filter(Boolean))]
}

export function definition(config = {}) {
  const knowledgeBaseIds = list(config.knowledgeBaseIds)
  const resolved = resolveConfig({
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    tenantId: config.tenantId,
    knowledgeBaseIds,
    tools: { listKnowledgeBases: false, search: true, readDocument: false, ask: false },
  })
  const client = new WeknoraClient(resolved)
  return {
    name: 'hci_kb_find_document',
    description: 'Find an HCI knowledge document by an explicit case id, filename or near-exact title. Use only when the user names one or a prior candidate already supplies it; ordinary discovery starts with hci_kb_search.',
    parameters: {
      type: 'object',
      properties: {
        keyword: { type: 'string', description: 'Explicit case id, filename or near-exact document title.' },
        limit: { type: 'integer', minimum: 1, maximum: 20 },
      },
      required: ['keyword'],
      additionalProperties: false,
    },
    output: {
      schema: { type: 'object' },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    async execute(args, exec) {
      const keyword = typeof args.keyword === 'string' ? args.keyword.trim() : ''
      if (!keyword || keyword.length > 300) throw new Error('keyword must be 1-300 characters')
      const limit = Number.isSafeInteger(args.limit) ? Math.min(20, Math.max(1, args.limit)) : 10
      const documents = await client.findDocuments({ keyword, limit: Math.max(limit, 20) }, exec.signal)
      const scoped = documents.filter(document => knowledgeBaseIds.length === 0
        || knowledgeBaseIds.includes(String(document.knowledge_base_id ?? '')))
      return {
        keyword,
        documents: scoped.slice(0, limit).map(document => ({
          knowledge_id: document.id ?? '',
          title: document.title ?? '',
          filename: document.file_name ?? '',
          knowledge_base_id: document.knowledge_base_id ?? '',
          metadata: document.metadata ?? {},
        })),
      }
    },
  }
}

export function apply(ctx, config) {
  ctx.tools.register(definition(config))
}
