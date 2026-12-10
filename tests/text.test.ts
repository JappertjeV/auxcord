import { expect, test } from 'claude-code/testing'

import { uriOfLink } from '../hooks/quick'
import { codeFromAddress, newSignIn } from '../hooks/spotify'
import { cleanName, cleanRequest, isClientId, parseCommand } from '../hooks/text'

test('a request is one short line', () => {
  expect(cleanRequest('  a\n\u0007b ')).toBe('a b')
  expect(cleanRequest('x'.repeat(999)).length).toBe(200)
})

test('only an address from this sign-in gives a code', () => {
  expect(codeFromAddress('http://127.0.0.1:43117/callback?code=c&state=s', 's')).toBe('c')
  expect(codeFromAddress('http://127.0.0.1:43117/callback?code=c&state=other', 's')).toBe(null)
  expect(codeFromAddress('https://example.com/callback?code=c&state=s', 's')).toBe(null)
  expect(codeFromAddress('nonsense', 's')).toBe(null)
})

test('the sign-in address follows PKCE and holds no verifier', async () => {
  // The example pair of RFC 7636, appendix B.
  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'
  const { url } = await newSignIn('a'.repeat(32), { state: 's', verifier }, 43117)
  expect(url).toContain('code_challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')
  expect(url.includes(verifier)).toBe(false)
  expect(isClientId('a'.repeat(31))).toBe(false)
})

test('only Spotify links are taken as links', () => {
  const id = 'A'.repeat(22)
  expect(uriOfLink(` https://open.spotify.com/intl-nl/playlist/${id}?si=x `)).toBe(`spotify:playlist:${id}`)
  expect(uriOfLink(`spotify:album:${id}`)).toBe(`spotify:album:${id}`)
  expect(uriOfLink(`https://open.spotify.com.example.com/playlist/${id}`)).toBe(null)
  expect(uriOfLink('hardcore')).toBe(null)
})

test('a command word is a command, and "play" in front makes anything music', () => {
  expect(parseCommand('stop')).toEqual({ do: 'pause' })
  expect(parseCommand('stop 25')).toEqual({ do: 'stop-in', minutes: 25 })
  expect(parseCommand('play')).toEqual({ do: 'resume' })
  expect(parseCommand('play stop')).toEqual({ do: 'play', what: 'stop' })
  expect(parseCommand('add')).toEqual({ do: 'help' })
  expect(parseCommand('add 5 lekkerfaces')).toEqual({ do: 'add', what: 'lekkerfaces', count: 5 })
  expect(parseCommand('add lofi')).toEqual({ do: 'add', what: 'lofi', count: 1 })
  expect(parseCommand('constructor')).toEqual({ do: 'play', what: 'constructor' })
})

test('a name from outside is never blank or able to turn the text around', () => {
  expect(cleanName(' \u202e ', 'Untitled')).toBe('Untitled')
  expect(cleanName('a\u202eb', '').includes('\u202e')).toBe(false)
})
