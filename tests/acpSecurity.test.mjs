import test from 'node:test'
import assert from 'node:assert/strict'
import {
  isPrivateOrLoopbackHost,
  assertSafeHttpsUrl,
  fetchSafeHttpsWithRedirects,
  sanitizeRegistryEnv
} from '../src/main/utils/acpSecurity.js'

test('acpSecurity: blocks private IPv4, loopback, integer IPv4, IPv6 ULA/link-local, and ::ffff: IPv4-mapped IPv6', () => {
  const blockedHosts = [
    'localhost',
    'sub.localhost',
    'printer.local',
    'metadata.internal',
    '127.0.0.1',
    '127.255.255.254',
    '10.0.0.1',
    '172.16.0.1',
    '172.31.255.254',
    '192.168.1.1',
    '169.254.169.254',
    '100.64.0.1',
    '0.0.0.0',
    '2130706433',
    '0x7f000001',
    '::1',
    '::',
    'fc00::1',
    'fd12:3456::1',
    'fe80::1',
    'ff02::1',
    '::ffff:127.0.0.1',
    '::ffff:169.254.169.254',
    '::ffff:10.0.0.5',
    '::ffff:192.168.1.10',
    '::ffff:7f00:1',
    '::ffff:a9fe:a9fe',
    '0:0:0:0:0:ffff:127.0.0.1',
    '64:ff9b::127.0.0.1'
  ]

  for (const host of blockedHosts) {
    assert.equal(isPrivateOrLoopbackHost(host), true, `Expected blocked host: ${host}`)
  }

  const allowedHosts = ['8.8.8.8', '1.1.1.1', 'github.com', 'registry.npmjs.org', '2606:4700:4700::1111']
  for (const host of allowedHosts) {
    assert.equal(isPrivateOrLoopbackHost(host), false, `Expected public host: ${host}`)
  }
})

test('acpSecurity: assertSafeHttpsUrl enforces https and rejects private hosts', () => {
  assert.equal(assertSafeHttpsUrl('https://github.com/org/repo/releases.json'), 'https://github.com/org/repo/releases.json')
  assert.throws(() => assertSafeHttpsUrl('http://github.com/org/repo'), /HTTPS/)
  assert.throws(() => assertSafeHttpsUrl('https://127.0.0.1/secret'), /lokal|privat/)
  assert.throws(() => assertSafeHttpsUrl('https://[::ffff:127.0.0.1]/secret'), /lokal|privat/)
  assert.throws(() => assertSafeHttpsUrl('https://user:pass@github.com/repo'), /kredensial/)
})

test('acpSecurity: fetchSafeHttpsWithRedirects uses redirect: manual and blocks SSRF redirect hops', async () => {
  const seenModes = []
  const seenUrls = []
  const publicDns = async () => [{ address: '93.184.216.34', family: 4 }]

  // 1. Valid HTTPS -> HTTPS redirect to another public host succeeds
  const okFetch = async (url, init) => {
    seenUrls.push(url)
    seenModes.push(init.redirect)
    if (url === 'https://example.com/start') {
      return {
        status: 302,
        ok: false,
        headers: { get: (k) => (k.toLowerCase() === 'location' ? 'https://cdn.example.com/archive.tar.gz' : null) }
      }
    }
    return { status: 200, ok: true, url, headers: { get: () => null } }
  }
  const res = await fetchSafeHttpsWithRedirects(okFetch, 'https://example.com/start', {
    resolveHost: publicDns
  })
  assert.equal(res.status, 200)
  assert.deepEqual(seenUrls, ['https://example.com/start', 'https://cdn.example.com/archive.tar.gz'])
  assert.deepEqual(seenModes, ['manual', 'manual'])

  // 2. Redirect to loopback / ::ffff: is blocked
  const ssrfRedirectFetch = async () => ({
    status: 302,
    ok: false,
    headers: { get: (k) => (k.toLowerCase() === 'location' ? 'https://[::ffff:169.254.169.254]/latest/meta-data/' : null) }
  })
  await assert.rejects(
    () =>
      fetchSafeHttpsWithRedirects(ssrfRedirectFetch, 'https://example.com/start', {
        resolveHost: publicDns
      }),
    /lokal|privat/
  )

  // 3. Redirect downgrade to http:// is blocked
  const downgradeFetch = async () => ({
    status: 301,
    ok: false,
    headers: { get: (k) => (k.toLowerCase() === 'location' ? 'http://example.com/insecure' : null) }
  })
  await assert.rejects(
    () =>
      fetchSafeHttpsWithRedirects(downgradeFetch, 'https://example.com/start', {
        resolveHost: publicDns
      }),
    /HTTPS/
  )

  // 4. DNS rebinding to private IPv4-mapped IPv6 is blocked
  await assert.rejects(
    () =>
      fetchSafeHttpsWithRedirects(okFetch, 'https://rebind.example.com/start', {
        resolveHost: async () => [{ address: '::ffff:127.0.0.1', family: 6 }]
      }),
    /privat|lokal/
  )
})

test('acpSecurity: sanitizeRegistryEnv blocks dangerous process-injection env vars while allowing API keys and proxy', () => {
  const sanitized = sanitizeRegistryEnv({
    OPENAI_API_KEY: 'sk-test-123',
    NODE_OPTIONS: '--require=/tmp/evil.js',
    LD_PRELOAD: '/tmp/evil.so',
    PATH: '/evil/bin',
    PYTHONPATH: '/evil/py',
    COMSPEC: 'C:\\evil.exe',
    HTTP_PROXY: 'http://proxy.corp.local:8080',
    CUSTOM_FLAG: 'enabled'
  })
  assert.deepEqual(sanitized, {
    OPENAI_API_KEY: 'sk-test-123',
    HTTP_PROXY: 'http://proxy.corp.local:8080',
    CUSTOM_FLAG: 'enabled'
  })
})
