export const IPV4_TOKEN = /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/g
// Aliases commonly appear inside filenames such as `sp_*.*.*.1#IP0001`.
// The map lookup below remains the authority: unknown tokens are untouched.
export const ALIAS_TOKEN = /\*\.\*\.\*\.\d{1,3}#IP\d{4,}/g

export function isProtectedIpv4(candidate: string): boolean {
  if (candidate === '127.0.0.1') return false
  const parts = candidate.split('.')
  return parts.length === 4 && parts.every(part => /^\d{1,3}$/.test(part) && Number(part) <= 255)
}

export class SessionAliasMap {
  readonly #ipToAlias = new Map<string, string>()
  readonly #aliasToIp = new Map<string, string>()

  get size(): number { return this.#ipToAlias.size }

  redact(text: string): { text: string; replacements: number } {
    let replacements = 0
    const redacted = text.replace(IPV4_TOKEN, candidate => {
      if (!isProtectedIpv4(candidate)) return candidate
      let alias = this.#ipToAlias.get(candidate)
      if (alias === undefined) {
        const lastOctet = candidate.slice(candidate.lastIndexOf('.') + 1)
        alias = `*.*.*.${lastOctet}#IP${String(this.#ipToAlias.size + 1).padStart(4, '0')}`
        this.#ipToAlias.set(candidate, alias)
        this.#aliasToIp.set(alias, candidate)
      }
      replacements += 1
      return alias
    })
    return { text: redacted, replacements }
  }

  restoreAliases(text: string): string {
    return text.replace(ALIAS_TOKEN, (alias: string) => this.#aliasToIp.get(alias) ?? alias)
  }

  clear(): void {
    this.#ipToAlias.clear()
    this.#aliasToIp.clear()
  }
}

export class SessionAliasStore {
  readonly #sessions = new Map<string, SessionAliasMap>()
  constructor(readonly maxSessions: number) {
    if (!Number.isInteger(maxSessions) || maxSessions < 1) throw new Error('maxSessions must be a positive integer')
  }

  get(sessionId: string): SessionAliasMap {
    const existing = this.#sessions.get(sessionId)
    if (existing !== undefined) {
      this.#sessions.delete(sessionId)
      this.#sessions.set(sessionId, existing)
      return existing
    }
    while (this.#sessions.size >= this.maxSessions) {
      const oldest = this.#sessions.keys().next().value as string | undefined
      if (oldest === undefined) break
      this.delete(oldest)
    }
    const created = new SessionAliasMap()
    this.#sessions.set(sessionId, created)
    return created
  }

  delete(sessionId: string): void {
    this.#sessions.get(sessionId)?.clear()
    this.#sessions.delete(sessionId)
  }

  clear(): void {
    for (const aliases of this.#sessions.values()) aliases.clear()
    this.#sessions.clear()
  }
}

export function redactJson(value: unknown, aliases: SessionAliasMap): { value: unknown; replacements: number } {
  let replacements = 0
  const visit = (current: unknown): unknown => {
    if (typeof current === 'string') {
      const result = aliases.redact(current)
      replacements += result.replacements
      return result.text
    }
    if (Array.isArray(current)) return current.map(visit)
    if (current !== null && typeof current === 'object') {
      return Object.fromEntries(Object.entries(current).map(([key, member]) => [key, visit(member)]))
    }
    return current
  }
  return { value: visit(value), replacements }
}

export function containsProtectedIpv4(text: string): boolean {
  IPV4_TOKEN.lastIndex = 0
  for (const match of text.matchAll(IPV4_TOKEN)) if (isProtectedIpv4(match[0])) return true
  return false
}
