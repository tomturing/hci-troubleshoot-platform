import test from 'node:test'
import assert from 'node:assert/strict'
import { containsProtectedIpv4, SessionAliasMap, SessionAliasStore } from '../redaction.ts'

test('redacts valid IPv4, preserves exact localhost and surrounding syntax', () => {
  const aliases = new SessionAliasMap()
  const result = aliases.redact('http://10.0.0.1:8080 8.8.8.8 127.0.0.1 999.1.1.1 v1.2.3.4')
  assert.equal(result.text, 'http://*.*.*.1#IP0001:8080 *.*.*.8#IP0002 127.0.0.1 999.1.1.1 v*.*.*.4#IP0003')
  assert.equal(result.replacements, 3)
  assert.equal(aliases.restoreAliases('grep *.*.*.1#IP0001; ping *.*.*.9#IP9999'), 'grep 10.0.0.1; ping *.*.*.9#IP9999')
  assert.equal(
    aliases.restoreAliases('stat sp_*.*.*.1#IP0001; ls sp_*.*.*.1#IP0001/'),
    'stat sp_10.0.0.1; ls sp_10.0.0.1/',
  )
})

test('keeps aliases stable within a session and isolated across sessions', () => {
  const store = new SessionAliasStore(2)
  assert.equal(store.get('a').redact('10.0.0.2 10.0.0.2').text, '*.*.*.2#IP0001 *.*.*.2#IP0001')
  assert.equal(store.get('a').redact('10.0.0.3').text, '*.*.*.3#IP0002')
  assert.equal(store.get('b').redact('10.0.0.3').text, '*.*.*.3#IP0001')
  store.get('c')
  assert.equal(store.get('a').redact('10.0.0.2').text, '*.*.*.2#IP0001')
})

test('detects protected addresses for the fail-closed check', () => {
  assert.equal(containsProtectedIpv4('{"host":"192.168.1.5"}'), true)
  assert.equal(containsProtectedIpv4('{"host":"127.0.0.1"}'), false)
  assert.equal(containsProtectedIpv4('version 999.1.1.1'), false)
})
