import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { HttpInit, On } from 'claude-code'

const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const
const NOW = 1_800_000_000_000
const ROUTER = '02:00:00:00:00:01'

const BAND = {
  plugin: 'auxcord',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 90, scroll: { offset: 0, bodyRows: 10 }, view: {} },
} as const
const LIST = 'A'.repeat(22)

type Sent = { method: string; path: string; body: string; url: string }
type World = {
  sent: Sent[]
  prompts: string[]
  opened: string[]
  secrets: Map<string, string>
  playing: boolean
  status: number
  headers: Record<string, string>
  tokenAnswer: { status: number; body: unknown }
  arp: string
  mac: { isRunning: boolean; isPlaying: boolean; volume: number; told: string[] }
  tokenWait: Promise<void> | null
  /** Settings another session wrote since this one started. */
  newPrefs: unknown
  toasts: string[]
  clock: ReturnType<typeof mock.clock>
}

const login = (expiresAt: number) => btoa(JSON.stringify({ clientId: 'a'.repeat(32), access: 'old-access', refresh: 'old-refresh', expiresAt }))
const track = (name: string, artist: string) => ({
  uri: `spotify:track:${name}`, name, duration_ms: 200_000, artists: [{ name: artist, uri: `spotify:artist:${artist}` }],
  external_urls: { spotify: 'https://open.spotify.com/track/x' },
})

/** A computer with a password store, a network and a Spotify that answers from memory. */
const world = (on: On, options: { store?: Record<string, unknown>; isSignedIn?: boolean; expiresAt?: number } = {}): World => {
  const w: World = {
    sent: [], prompts: [], opened: [], secrets: new Map(), playing: false, status: 200, headers: {},
    tokenAnswer: { status: 200, body: { access_token: 'new-access', refresh_token: 'new-refresh', expires_in: 3600 } },
    arp: `? (192.0.2.1) at ${ROUTER} on en0`, mac: { isRunning: true, isPlaying: false, volume: 100, told: [] }, tokenWait: null, newPrefs: null, toasts: [], clock: mock.clock(on, { now: NOW }),
  }
  if (options.isSignedIn !== false) w.secrets.set('login', login(options.expiresAt ?? NOW + 3_000_000))
  on('store.get', (_, e, next) => (e.key === 'prefs' && w.newPrefs !== null ? { value: w.newPrefs } : next(e)))
  mock.store(on, options.store ?? {})
  on('command.register', () => ({ value: { command: 'dj' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  on('session.machine', () => ({ value: { sysname: 'Darwin', release: '1', machine: 'arm64', packageManagers: [], runtimes: [] } }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('ui.toast', (_, e) => {
    w.toasts.push(e.text)
    return { value: undefined }
  })
  on('ui.log', () => ({ value: undefined }))
  on('process.hookEnv', () => ({ value: {} }))
  on('session.state', (_, e) => ({ status: e.status }))
  on('model.complete', (_, e) => {
    // Not one call is expected: auxcord does not use Claude.
    w.prompts.push(`${e.system ?? ''}\n${e.prompt}`)
    const usage = { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }
    const tracks = [1, 2, 3, 4].map(n => ({ artist: `Artist${n}`, title: `Song${n}` }))
    return { value: { isAnswered: true, text: JSON.stringify({ tracks: [...tracks, { artist: 'Nobody', title: 'Invented' }] }), usage } }
  })
  on('process.run', (_, e) => {
    const done = (stdout: string, exitCode = 0) => ({ value: { exitCode, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })
    const [cmd = '', sub = ''] = e.argv
    if (cmd.endsWith('security')) {
      if (sub === '-i') {
        w.secrets.set('login', /-w "([^"]+)"/.exec(e.init?.stdin ?? '')?.[1] ?? '')
        return done('')
      }
      if (sub === 'delete-generic-password') return done('', w.secrets.delete('login') ? 0 : 44)
      const kept = w.secrets.get('login')
      return kept === undefined ? done('', 44) : done(`${kept}\n`)
    }
    if (cmd.endsWith('osascript')) {
      const [what = '', value = ''] = e.argv.slice(5)
      if (what !== 'look') w.mac.told.push(`${what} ${value}`.trim())
      if (what === 'play' || what === 'open') w.mac.isPlaying = true
      if (what === 'pause') w.mac.isPlaying = false
      if (what === 'volume') w.mac.volume = Number(value)
      const item = { title: 'Local', by: 'Someone', uri: `spotify:track:${LIST}`, cover: null, durationMs: 200_000 }
      return done(w.mac.isRunning && what === 'look' ? JSON.stringify({ track: item, isPlaying: w.mac.isPlaying, progressMs: 1000, volume: w.mac.volume }) : 'null')
    }
    if (cmd.endsWith('route')) return done('    gateway: 192.0.2.1\n')
    if (cmd.endsWith('arp')) return done(w.arp)
    w.opened.push(e.argv.join(' '))
    return done('')
  })
  on('http.fetch', async (_, e) => {
    const init: HttpInit = e.init ?? {}
    const url = new URL(e.url)
    const answer = (status: number, body: unknown = '') => ({
      value: { status, ok: status >= 200 && status < 300, headers: w.headers, text: body === '' ? '' : JSON.stringify(body) },
    })
    w.sent.push({ method: init.method ?? 'GET', path: url.pathname, body: typeof init.body === 'string' ? init.body : '', url: e.url })
    if (url.hostname === 'open.spotify.com') return answer(200, { title: 'Pasted list', thumbnail_url: null })
    if (url.hostname === 'accounts.spotify.com' && w.tokenWait !== null) await w.tokenWait
    if (url.hostname === 'accounts.spotify.com') return answer(w.tokenAnswer.status, w.tokenAnswer.body)
    if (w.status !== 200) return answer(w.status, { error: { status: w.status } })
    const path = url.pathname.replace('/v1', '')
    if (path === '/me/player' && init.method !== 'PUT') {
      return w.playing ? answer(200, { is_playing: true, progress_ms: 1000, item: track('Now', 'Someone'), device: { name: 'Desk' } }) : answer(204)
    }
    if (path === '/me/player/devices') {
      return answer(200, { devices: [{ id: 'd1', name: 'Desk', type: 'Computer', is_active: false, is_restricted: false, volume_percent: 100, supports_volume: true }] })
    }
    if (path === '/me/top/artists') return answer(200, { items: [{ name: 'PrivateArtist', uri: 'spotify:artist:p' }] })
    if (path === '/me/top/tracks') return answer(200, { items: [track('Fav', 'PrivateArtist')] })
    if (path === '/me/playlists') return answer(200, { items: [{ name: 'PrivateList', uri: 'spotify:playlist:p' }, null] })
    if (path === '/search') {
      const q = url.searchParams.get('q') ?? ''
      const types = url.searchParams.get('type') ?? 'track'
      if (types.includes('artist')) {
        const artists = q === 'Dr. Peacock' ? [{ name: 'Dr. Peacock', uri: 'spotify:artist:peacock' }, { name: 'Daft Punk', uri: 'spotify:artist:daft' }] : []
        return answer(200, { artists: { items: artists }, tracks: { items: [track('Around the World', 'Daft Punk')] }, playlists: { items: [null] } })
      }
      const by = /^artist:"(.+)"$/.exec(q)?.[1]
      if (by !== undefined) return answer(200, { tracks: { items: [1, 2, 3].map(i => track(`More${i}`, by)) } })
      if (q.startsWith('genre:"lofi"')) return answer(200, { tracks: { items: [1, 2, 3, 4, 5, 6].map(i => track(`S${i}-${url.searchParams.get('offset')}`, `A${i}`)) } })
      // An unknown genre: Spotify answers with popular tracks.
      return answer(200, { tracks: { items: [1, 2, 3, 4, 5, 6].map(i => track(`Popular${i}`, 'Daft Punk')) } })
    }
    if (path === '/me/player/play') w.playing = true
    return answer(204)
  })
  return w
}

const begin = ($: Engine) => $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
const prompt = ($: Engine) => $.prompt.submit({ text: 'fix the bug', wait: true, origin: { kind: 'composer' } })
const dj = ($: Engine, args: string) =>
  $.command.run({ command: 'dj', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 80 } })
/** The command answers at once; its work goes on and waits on the mocked clock. */
const pass = async (w: World) => {
  for (let i = 0; i < 14; i++) await w.clock.advance(250)
}
/** The command waits up to 8 s of the mocked clock for its result, so the clock moves on meanwhile. */
const djDone = async ($: Engine, w: World, args: string) => {
  const ran = dj($, args)
  for (let i = 0; i < 40; i++) await w.clock.advance(250)
  return ran
}
const band = ($: Engine) => $.ui.mount({ ...BAND, surface: 'desktop' })
const full = { prefs: { mode: 'full', popup: 'everywhere', salt: 's', styles: ['typed style'] } }
const quick = { prefs: { mode: 'quick', popup: 'everywhere', salt: 's', links: [`spotify:playlist:${LIST}`] } }
const plays = (w: World) => w.sent.filter(s => s.path === '/v1/me/player/play').length

test('a new person is offered a start on every surface, and can hide it', async ($, on) => {
  const w = world(on, { isSignedIn: false })
  await begin($)
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...BAND, surface })
    await ui.press({ key: 'setup' })
    await w.clock.settle()
    expect(await ui.find({ key: 'quick' })).toBeDefined()
    expect(await ui.find({ key: 'full' })).toBeDefined()
    await ui.press({ key: 'close-setup' })
    await w.clock.settle()
    await ui.unmount()
  }
  const ui = await band($)
  await ui.press({ key: 'hide-intro' })
  await w.clock.settle()
  expect(await ui.find({ key: 'setup' })).toBe(undefined)
  await ui.unmount()
})

// --- Quick start ---

test('quick start needs no login: a pasted link plays in the app and stays as a tile', async ($, on) => {
  const w = world(on, { isSignedIn: false })
  await begin($)
  const ui = await band($)
  await ui.press({ key: 'setup' })
  await w.clock.settle()
  await ui.press({ key: 'quick' })
  await pass(w)
  await djDone($, w, `https://open.spotify.com/playlist/${LIST}?si=tracking`)
  expect(w.mac.told).toContain(`open spotify:playlist:${LIST}`)
  expect(await ui.find({ key: `link:spotify:playlist:${LIST}` })).toBeDefined()
  expect(w.sent.some(s => s.url.includes('tracking') || !s.url.startsWith('https://open.spotify.com/oembed'))).toBe(false)
  expect(w.prompts.length).toBe(0)
  await ui.unmount()
})

test('quick start asks too, and a tile starts the playlist', async ($, on) => {
  const w = world(on, { isSignedIn: false, store: quick })
  await begin($)
  const ui = await band($)
  await prompt($)
  await w.clock.settle()
  expect(w.mac.told).toEqual([])
  await ui.press({ key: `link:spotify:playlist:${LIST}` })
  await pass(w)
  expect(w.mac.told).toContain(`open spotify:playlist:${LIST}`)
  expect(await ui.find({ key: 'pause' })).toBeDefined()
  await ui.unmount()
})

test('music pauses while Claude waits and goes on after, only if asked for', async ($, on) => {
  const w = world(on, { isSignedIn: false, store: { prefs: { ...quick.prefs, pauseOnWait: true } } })
  w.mac.isPlaying = true
  await begin($)
  await $.session.state({ status: 'waiting', waitingFor: 'permission prompt' })
  await w.clock.advance(6_000)
  expect(w.mac.told).toEqual(['pause'])
  await $.session.state({ status: 'busy' })
  await pass(w)
  expect(w.mac.told).toEqual(['pause', 'play'])
})

// --- Asking ---

test('it asks once, then stays quiet until the hours have passed', async ($, on) => {
  const w = world(on, { store: full })
  await begin($)
  const ui = await band($)
  await prompt($)
  await w.clock.settle()
  expect(await ui.find({ key: 'style:typed style' })).toBeDefined()
  expect(plays(w)).toBe(0)
  await ui.press({ key: 'not-now' })
  await w.clock.advance(3_600_000)
  await prompt($)
  await w.clock.settle()
  expect(await ui.find({ key: 'not-now' })).toBe(undefined)
  await w.clock.advance(2 * 3_600_000)
  await prompt($)
  await w.clock.settle()
  expect(await ui.find({ key: 'not-now' })).toBeDefined()
  await ui.unmount()
})

test('it does not ask while music plays', async ($, on) => {
  const w = world(on, { store: full })
  w.playing = true
  await begin($)
  await prompt($)
  await w.clock.settle()
  const ui = await band($)
  expect(await ui.find({ key: 'not-now' })).toBe(undefined)
  expect(await ui.find({ key: 'pause' })).toBeDefined()
  await ui.unmount()
})

test('it asks only on a network marked as home, and quiet wins over everywhere', async ($, on) => {
  const w = world(on, { store: { prefs: { mode: 'full', salt: 's' } } })
  await begin($)
  const ui = await band($)
  await prompt($)
  await w.clock.settle()
  expect(await ui.find({ key: 'not-now' })).toBe(undefined)
  await dj($, 'home')
  await w.clock.advance(61_000)
  w.arp = '? (192.0.2.1) at 02:00:00:00:00:99 on en0'
  await prompt($)
  await w.clock.settle()
  expect(await ui.find({ key: 'not-now' })).toBe(undefined)
  await w.clock.advance(61_000)
  w.arp = `? (192.0.2.1) at ${ROUTER} on en0`
  await prompt($)
  await w.clock.settle()
  expect(await ui.find({ key: 'not-now' })).toBeDefined()
  await ui.unmount()
})

test('/dj quiet holds when it was set to ask everywhere', async ($, on) => {
  const w = world(on, { store: full })
  await begin($)
  await dj($, 'quiet')
  await prompt($)
  await w.clock.settle()
  const ui = await band($)
  expect(await ui.find({ key: 'not-now' })).toBe(undefined)
  await ui.unmount()
})

// --- Claude usage ---

test('nothing is ever sent to Claude', async ($, on) => {
  const w = world(on, { store: full })
  await begin($)
  await djDone($, w, 'lofi')
  await djDone($, w, 'add lofi')
  expect(w.prompts.length).toBe(0)
  expect(plays(w)).toBe(1)
})

test('a name of an artist plays that artist, not what Spotify finds popular', async ($, on) => {
  const w = world(on, { store: full })
  await begin($)
  await djDone($, w, 'Dr. Peacock')
  const body = w.sent.find(s => s.path === '/v1/me/player/play')?.body ?? ''
  expect(JSON.parse(body)).toEqual({ context_uri: 'spotify:artist:peacock' })
})

test('a genre Spotify does not know does not play its popular tracks', async ($, on) => {
  const w = world(on, { store: full })
  await begin($)
  await djDone($, w, 'zzz unknown words')
  const body = w.sent.find(s => s.path === '/v1/me/player/play')?.body ?? ''
  expect(body.includes('Popular')).toBe(false)
  expect(JSON.parse(body).uris[0]).toBe('spotify:track:Around the World')
})

// --- Controls ---

test('add puts one song in the queue, does not interrupt, and says which', async ($, on) => {
  const w = world(on, { store: full })
  await begin($)
  const ran = await djDone($, w, 'add lofi')
  expect(ran.text).toContain('Added a song')
  expect(w.toasts.some(t => t.startsWith('Next up: '))).toBe(true)
  expect(w.sent.filter(s => s.path === '/v1/me/player/queue').length).toBe(1)
  expect(plays(w)).toBe(0)
})

test('/dj play does not pause music that plays', async ($, on) => {
  const w = world(on, { store: full })
  w.playing = true
  await begin($)
  await djDone($, w, 'play')
  expect(w.sent.some(s => s.path === '/v1/me/player/pause')).toBe(false)
})

test('a failed command says why in a notification', async ($, on) => {
  const w = world(on, { store: full })
  w.status = 500
  await begin($)
  const ui = await band($)
  await djDone($, w, 'lofi')
  expect(w.toasts.some(t => t.includes('error 500'))).toBe(true)
  await ui.unmount()
})

// --- The login ---

test('an old login is renewed once and the new one kept', async ($, on) => {
  const w = world(on, { store: full, expiresAt: NOW - 1 })
  await begin($)
  await djDone($, w, 'lofi')
  expect(w.sent.filter(s => s.path === '/api/token').length).toBe(1)
  expect(atob(w.secrets.get('login') ?? '')).toContain('new-refresh')
})

test('a login Spotify ended is removed, one it could not check is kept', async ($, on) => {
  const w = world(on, { store: full, expiresAt: NOW - 1 })
  w.tokenAnswer = { status: 503, body: '' }
  await begin($)
  await djDone($, w, 'lofi')
  expect(w.secrets.has('login')).toBe(true)
  w.tokenAnswer = { status: 400, body: { error: 'invalid_grant' } }
  await djDone($, w, 'lofi')
  expect(w.secrets.has('login')).toBe(false)
})

test('disconnecting during a renewal does not bring the login back', async ($, on) => {
  const w = world(on, { store: full, expiresAt: NOW - 1 })
  let answer = () => {}
  w.tokenWait = new Promise(resolve => { answer = resolve })
  await begin($)
  const ui = await band($)
  await dj($, '')
  await w.clock.settle()
  await ui.press({ key: 'settings' })
  await ui.press({ key: 'disconnect' })
  expect(w.secrets.has('login')).toBe(true)
  await ui.press({ key: 'delete' })
  await w.clock.settle()
  answer()
  await pass(w)
  expect(w.secrets.has('login')).toBe(false)
  expect(await ui.find({ key: 'full' })).toBeDefined()
  await ui.unmount()
})

test('when Spotify asks for a break, nothing more is sent until it is over', async ($, on) => {
  const w = world(on, { store: full })
  w.status = 429
  w.headers = { 'retry-after': '600' }
  await begin($)
  await djDone($, w, 'lofi')
  const count = w.sent.length
  await djDone($, w, 'lofi')
  expect(w.sent.length).toBe(count)
})

test('the guided setup ends in a sign-in, also without Node', async ($, on) => {
  const w = world(on, { isSignedIn: false })
  await begin($)
  const ui = await band($)
  await ui.press({ key: 'setup' })
  await w.clock.settle()
  for (const key of ['full', 'to-2', 'to-3']) {
    await ui.press({ key })
    await w.clock.settle()
  }
  await ui.input({ key: 'client-id', text: 'nope' })
  await w.clock.settle()
  expect(w.opened.length).toBe(0)
  await ui.input({ key: 'client-id', text: 'b'.repeat(32) })
  await w.clock.settle()
  const state = /state=([^&]+)/.exec(w.opened[0] ?? '')?.[1] ?? ''
  await ui.input({ key: 'address', text: 'http://127.0.0.1:43117/callback?code=c&state=wrong' })
  await w.clock.settle()
  expect(w.secrets.has('login')).toBe(false)
  await ui.input({ key: 'address', text: `http://127.0.0.1:43117/callback?code=c&state=${state}` })
  await pass(w)
  expect(atob(w.secrets.get('login') ?? '')).toContain('new-access')
  expect(await ui.find({ key: 'search' })).toBeDefined()
  await ui.unmount()
})

test('the drawer draws on every surface', async ($, on) => {
  const w = world(on, { store: { prefs: { mode: 'full', salt: 's', styles: ['typed style'] } } })
  w.playing = true
  await begin($)
  await dj($, '')
  await w.clock.settle()
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ key: 'playlist:spotify:playlist:p' })).toBeDefined()
    await ui.press({ key: 'settings' })
    expect(await ui.find({ key: 'disconnect' })).toBeDefined()
    await ui.press({ key: 'back' })
    await ui.unmount()
  }
})
