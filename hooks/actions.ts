import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Choice, Now, Prefs, View } from '../types'
import { fetchCovers, forgetCovers } from './covers'
import type { Kind } from './dj'
import { addToQueue, loadChoices, playTracks, suggestMix, pickDevice, readyDevice, start, volumeToSet } from './dj'
import { networkId } from './place'
import { Plain } from './plain'
import { changePrefs, DEFAULTS, MAX_STYLES, readPrefs, withStyle } from './prefs'
import { previewOf, quickNow, quickSeek, quickOpen, quickReady, quickSearch, quickTell, quickVolume, uriOfLink } from './quick'
import {
  CALLBACK_PORT, codeFromAddress, finishSignIn, getDevices, getNow, loadLogin, newSecrets, newSignIn,
  isTrackSaved, pauseTrack, playOn, previousTrack, saveTrack, seekTo, signOut, skipTrack, transfer,
} from './spotify'
import type { SignIn } from './spotify'
import { cleanRequest, isClientId } from './text'

const ASKED = 'asked-at'
const ASK_SHOWS_FOR = 10 * 60_000
const FRESH_FOR = 60_000

const FIRST: View = {
  isLoaded: false,
  isDemo: false,
  isMac: false,
  isSignedIn: false,
  prefs: DEFAULTS,
  now: null,
  isAsking: false,
  busy: null,
  error: null,
  notice: null,
  choices: [],
  devices: [],
  deviceId: null,
  request: null,
  ideas: [],
  isHome: null,
  signInUrl: null,
  isLoginEncrypted: true,
  drawer: 'closed',
  step: 0,
  isConfirmingDelete: false,
  liked: null,
  covers: 0,
}

const view = atom({ plugin: 'auxcord', key: 'view' } as const, FIRST, { shape: 'view-2' })

/** Read while drawing, it redraws on every change. */
export async function current($: EngineInterface): Promise<View> {
  return read($, view)
}
function patch($: EngineInterface, change: Partial<View>) {
  return update($, view, v => ({ ...v, ...change }))
}

export const isReady = (v: View) => v.prefs.mode === 'quick' || (v.prefs.mode === 'full' && v.isSignedIn)

// What the last action came to, in words, for /dj to answer with. Only the
// person's own words go in: a /dj answer may be read into Claude's context.
let outcome: string | null = null
export function takeOutcome(): string | null {
  const said = outcome
  outcome = null
  return said
}

const playing = (kind: Kind | null, words: string) =>
  kind === 'artist'
    ? `▶ Playing ${words}.`
    : kind === 'track'
      ? `▶ Playing “${words}”, then more by the same artist.`
      : kind === 'playlist'
        ? `▶ Playing the playlist “${words}”.`
        : kind === 'style'
          ? `▶ Playing a ${words} mix.`
          : `▶ Playing Spotify’s best match for “${words}”, then more by the same artist.`

async function fail($: EngineInterface, error: unknown) {
  const isPlain = error instanceof Plain
  if (!isPlain) $.ui.log(`unexpected ${error instanceof Error ? error.name : 'error'}`, { to: 'debug' })
  const message = isPlain ? error.message : 'Something went wrong. Check your connection and try again.'
  outcome = `✗ ${message}`
  const { drawer, prefs } = await read($, view)
  // Outside the setup a notification says it: a line in the drawer made it jump.
  if (drawer !== 'setup') $.ui.toast(message)
  // A login that ends goes back to Connect; after Disconnect there is no Client ID
  // left, and a request still waiting on the old login must not skip the first choice.
  const step = prefs.mode === 'full' && prefs.clientId !== '' ? 3 : 0
  await patch($, {
    error: drawer === 'setup' ? message : null,
    ...(isPlain && error.kind === 'signed-out' ? { isSignedIn: false, now: null, isAsking: false, drawer: 'setup', step } : {}),
  })
}

/** Runs what the person started, showing that it runs and, if it fails, why. One at a time. */
let isRunning = false
async function run($: EngineInterface, busy: string, work: () => Promise<void>): Promise<boolean> {
  if (isRunning) return false
  isRunning = true
  try {
    await patch($, { busy, error: null, notice: null })
    await work()
    return true
  } catch (error) {
    await fail($, error)
    return false
  } finally {
    isRunning = false
    await patch($, { busy: null })
  }
}

// Settings and login as they are now: another session may have changed either.
async function sync($: EngineInterface): Promise<View> {
  const prefs = await readPrefs($)
  let isSignedIn = (await read($, view)).isSignedIn
  let isLoginEncrypted = (await read($, view)).isLoginEncrypted
  if (prefs.mode === 'full' && !isSignedIn) {
    const kept = await loadLogin($)
    isSignedIn = kept !== null
    isLoginEncrypted = kept?.isEncrypted ?? true
  }
  await patch($, { prefs, isSignedIn, isLoginEncrypted })
  return read($, view)
}

// --- What is playing ---

let checkedAt = 0
let timer: { cancel: () => void } | null = null

function lookAgain($: EngineInterface, ms: number) {
  timer?.cancel()
  timer = $.clock.after(ms, () => {
    void look($).catch(() => {})
  })
}

let ticker: { cancel: () => void } | null = null
const TICK = 2_000

function tick($: EngineInterface) {
  ticker?.cancel()
  ticker = $.clock.after(TICK, () => {
    ticker = null
    void update($, view, v =>
      v.now?.isPlaying === true && v.now.durationMs > 0
        ? { ...v, now: { ...v.now, progressMs: Math.min(v.now.progressMs + TICK, v.now.durationMs) } }
        : v,
    ).then(() => read($, view)).then(v => {
      if (v.now?.isPlaying === true) tick($)
    })
  })
}

async function look($: EngineInterface): Promise<Now | null> {
  const v = await read($, view)
  if (!isReady(v)) return null
  checkedAt = await $.clock.now()
  const isQuick = v.prefs.mode === 'quick'
  let now: Now | null
  try {
    now = isQuick ? await quickNow($) : await getNow($)
  } catch (error) {
    // One failed look must not freeze the player on an old track.
    if (v.now?.isPlaying === true && !(error instanceof Plain && error.kind === 'signed-out')) lookAgain($, 60_000)
    throw error
  }
  await update($, view, w => ({ ...w, now, isAsking: w.isAsking && now?.isPlaying !== true }))
  timer?.cancel()
  timer = null
  if (now?.isPlaying === true) {
    // At the end of the track, and now and then for what was changed elsewhere.
    const left = now.durationMs > 0 ? Math.max(now.durationMs - now.progressMs, 0) + 1_500 : 30_000
    lookAgain($, Math.min(left, isQuick ? 10_000 : 30_000))
  }
  void showCovers($, [now?.cover ?? null])
  void checkLiked($, now).catch(() => {})
  if (now?.isPlaying === true) tick($)
  else {
    ticker?.cancel()
    ticker = null
  }
  return now
}

/** Spotify reports the old state for a moment after a command. */
async function lookUntil($: EngineInterface, isDone: (now: Now | null) => boolean) {
  for (let tries = 0; tries < 4; tries++) {
    await $.clock.sleep(700)
    if (isDone(await look($))) return
  }
}

async function showCovers($: EngineInterface, urls: readonly (string | null)[]) {
  try {
    if (await fetchCovers($, urls)) await update($, view, v => ({ ...v, covers: v.covers + 1 }))
  } catch {
    // The drawn tiles stand in.
  }
}

// --- What can be picked ---

async function fill($: EngineInterface) {
  const { prefs } = await read($, view)
  const links = await Promise.all(prefs.links.map(uri => previewOf($, uri).catch(() => null)))
  const pasted = links.map((link, i): Choice => link ?? { kind: 'link', uri: prefs.links[i] ?? '', label: 'Saved link', cover: null })
  const choices = prefs.mode === 'full' ? [...pasted, ...(await loadChoices($))] : pasted
  await patch($, { choices })
  void showCovers($, choices.map(c => ('cover' in c ? c.cover : null)))
}

// --- When to ask ---

async function updatePlace($: EngineInterface, prefs: Prefs) {
  const id = await networkId($, prefs.salt)
  const isHome = id === null ? null : prefs.homes.includes(id)
  await patch($, { isHome })
  return isHome
}

async function isDue($: EngineInterface, everyHours: number) {
  const now = await $.clock.now()
  const { value, version } = await $.store.get(ASKED, { isVersioned: true })
  return { version, isDue: typeof value !== 'number' || value > now || now - value >= everyHours * 3_600_000 }
}

/** The person sent a prompt. Quiet on every failure: they did not ask for music. */
export async function onWork($: EngineInterface) {
  const v = await sync($)
  if (!isReady(v) || v.isAsking) return
  // Spare Spotify a look only when the last one, moments ago, saw music playing:
  // the look at startup must not keep the question away for the first minute.
  if ((await $.clock.now()) - checkedAt < FRESH_FOR && v.now?.isPlaying === true) return
  const { prefs } = v
  const mayAsk =
    prefs.popup !== 'never' &&
    (await isDue($, prefs.everyHours)).isDue &&
    (prefs.popup === 'everywhere' || (await updatePlace($, prefs)) === true)
  if (!mayAsk && !prefs.showPlayer) return

  const playing = await look($)
  if (!mayAsk || playing?.isPlaying === true) return
  if (v.choices.length === 0) await fill($)
  if (prefs.mode === 'full') await patch($, { devices: await getDevices($) })
  // Music may have been started while this was looking things up.
  const latest = await read($, view)
  if (isRunning || latest.now?.isPlaying === true || latest.drawer !== 'closed') return
  const due = await isDue($, prefs.everyHours)
  if (!due.isDue || !(await $.store.set(ASKED, await $.clock.now(), { ifVersion: due.version })).isSet) return
  await patch($, { isAsking: true, error: null })
  $.clock.after(ASK_SHOWS_FOR, () => {
    void patch($, { isAsking: false })
  })
}

export function notNow($: EngineInterface) {
  return patch($, { isAsking: false })
}

// --- Pausing while Claude waits for an answer ---

// Set only while the music is off because of this: what the person does themselves clears it.
let isPausedForWait = false
let waits = 0

export async function onState($: EngineInterface, status: 'busy' | 'waiting' | 'idle') {
  const turn = ++waits
  const { prefs, deviceId } = await read($, view)
  if (status === 'waiting' && prefs.pauseOnWait) {
    await $.clock.sleep(5_000)
    if (turn !== waits || isRunning || (await look($))?.isPlaying !== true || turn !== waits) return
    await (prefs.mode === 'quick' ? quickTell($, 'pause') : pauseTrack($))
    isPausedForWait = true
    await look($)
  } else if (status !== 'waiting' && isPausedForWait) {
    isPausedForWait = false
    if ((await look($))?.isPlaying !== false) return
    await (prefs.mode === 'quick' ? quickTell($, 'play') : playOn($, deviceId))
    await lookUntil($, now => now?.isPlaying === true)
  }
}

// --- Playing ---

async function openOnMac($: EngineInterface, uri: string, prefs: Prefs) {
  const { volume } = await quickReady($)
  const wanted = await volumeToSet($, 'this-mac', volume, prefs.startVolume)
  if (wanted !== null) await quickVolume($, wanted)
  await quickOpen($, uri)
}

export function choose($: EngineInterface, choice: Choice) {
  isPausedForWait = false
  return run($, choice.kind === 'style' ? `Finding ${choice.label}` : 'Starting music', async () => {
    const { prefs, deviceId } = await sync($)
    if (prefs.mode === 'quick') {
      if (!('uri' in choice)) {
        await quickSearch($, choice.label)
        outcome = `Opened Spotify’s search for “${choice.label}”. The quick start cannot pick a result itself.`
        await patch($, { isAsking: false })
        return
      }
      await openOnMac($, choice.uri, prefs)
      outcome = `▶ Playing ${choice.label}.`
    } else {
      const { kind } = await start($, choice, prefs, deviceId)
      outcome = choice.kind === 'style' ? playing(kind, choice.label) : `▶ Playing ${choice.label}.`
    }
    await patch($, { isAsking: false, request: choice.kind === 'style' ? choice.label : null })
    await lookUntil($, now => now?.isPlaying === true)
  })
}

/** Typed words: music to find, or a Spotify link to play and keep. */
export async function request($: EngineInterface, text: string): Promise<boolean> {
  const label = cleanRequest(text)
  if (label === '') return false
  const uri = uriOfLink(label)
  return uri === null ? choose($, { kind: 'style', label }) : addLink($, uri)
}

async function addLink($: EngineInterface, uri: string) {
  isPausedForWait = false
  return run($, 'Adding your link', async () => {
    const found = await previewOf($, uri)
    if (found === null) throw new Plain('Spotify does not show this link to others. Make the playlist public, or paste another one.')
    await save($, p => ({ ...p, links: [uri, ...p.links.filter(l => l !== uri)].slice(0, MAX_STYLES) }))
    await update($, view, v => ({ ...v, choices: [found, ...v.choices.filter(c => !('uri' in c) || c.uri !== uri)] }))
    if ('cover' in found) void showCovers($, [found.cover])
    const { prefs, deviceId } = await read($, view)
    if (prefs.mode === 'quick') await openOnMac($, uri, prefs)
    else if (uri.startsWith('spotify:track:')) await playOn($, (await readyDevice($, deviceId)).id, { uris: [uri] })
    else await start($, found, prefs, deviceId)
    outcome = '▶ Playing your link. It is kept as a tile in the drawer.'
    await patch($, { isAsking: false, request: null })
    await lookUntil($, now => now?.isPlaying === true)
  })
}

/** "Calmer" or "Harder": builds on the typed request, never on what Spotify says is playing. */
export async function shift($: EngineInterface, how: 'calmer' | 'harder') {
  const base = (await read($, view)).request
  if (base === null) return false
  const plain = base.replace(/(?:, (?:calmer|harder))+$/, '').slice(0, 170)
  const steps = base.match(/, (?:calmer|harder)(?=(?:, (?:calmer|harder))*$)/g)?.map(s => s.slice(2)) ?? []
  const opposite = how === 'calmer' ? 'harder' : 'calmer'
  const changed = steps.at(-1) === opposite ? steps.slice(0, -1) : [...steps, how].slice(-3)
  return choose($, { kind: 'style', label: [plain, ...changed].join(', ') })
}

export async function queue($: EngineInterface, text: string, count = 1) {
  const wanted = cleanRequest(text)
  if (wanted === '') {
    outcome = 'Type what to add after /dj add, for example: /dj add lekkerfaces'
    return
  }
  await run($, `Finding ${wanted}`, async () => {
    const { prefs, deviceId } = await sync($)
    if (prefs.mode === 'quick') throw new Plain('Adding to the queue needs the full version. You can connect it in settings.')
    const { tracks, kind } = await addToQueue($, wanted, deviceId, count)
    // Song names go in a notification, which only the person sees. The /dj
    // answer keeps to their own words, as it may be read into Claude's context.
    const [first] = tracks
    $.ui.toast(
      tracks.length === 1 && first !== undefined
        ? `Next up: ${first.title} · ${first.artists.join(', ')}`
        : `Next up: ${tracks.map(t => t.title).join(', ')}`,
    )
    const songs = tracks.length === 1 ? 'a song' : `${tracks.length} songs`
    const fewer = tracks.length < count ? ` Spotify found only ${tracks.length}.` : ''
    outcome =
      kind === 'track' && tracks.length === 1
        ? `✓ “${wanted}” plays after this song.`
        : kind === 'artist'
          ? `✓ Added ${songs} by ${wanted} to your queue, after this song; the notification says which.${fewer}`
          : `✓ Added ${songs} for “${wanted}” to your queue, after this song; the notification says which.${fewer}`
  })
}

export function control($: EngineInterface, what: 'play' | 'pause' | 'next' | 'previous') {
  isPausedForWait = false
  return run($, 'One moment', async () => {
    const { prefs, deviceId } = await read($, view)
    const before = await look($).catch(() => null)
    if ((what === 'play') === (before?.isPlaying === true) && (what === 'play' || what === 'pause')) return
    if (prefs.mode === 'quick') await quickTell($, what)
    else if (what === 'pause') await pauseTrack($)
    else if (what === 'next') await skipTrack($)
    else if (what === 'previous') await previousTrack($)
    else await playOn($, (await readyDevice($, deviceId)).id)
    await lookUntil($, now => (what === 'pause' ? now?.isPlaying !== true : what === 'play' ? now?.isPlaying === true : now?.uri !== before?.uri))
  })
}

/** A press on the wave: jumps to that point of the track. */
export function seek($: EngineInterface, part: number) {
  return run($, 'One moment', async () => {
    const { now, prefs } = await read($, view)
    if (now === null || now.durationMs <= 0) return
    const ms = Math.min(Math.max(part, 0), 0.99) * now.durationMs
    if (prefs.mode === 'quick') await quickSeek($, ms / 1000)
    else await seekTo($, ms)
    await patch($, { now: { ...now, progressMs: ms } })
    await lookUntil($, () => true)
  })
}

/** The heart: a second press takes the track out again, as in Spotify itself. */
export function like($: EngineInterface, uri: string) {
  return run($, 'One moment', async () => {
    const { liked } = await read($, view)
    const isSaved = !(liked?.uri === uri && liked.isLiked === true)
    await saveTrack($, uri, isSaved)
    await patch($, { liked: { uri, isLiked: isSaved } })
  })
}

let isLikeHintShown = false

async function checkLiked($: EngineInterface, now: Now | null) {
  const { prefs, liked } = await read($, view)
  if (prefs.mode !== 'full' || now === null || !now.uri.startsWith('spotify:track:') || liked?.uri === now.uri) return
  await patch($, { liked: { uri: now.uri, isLiked: null } })
  const isLiked = await isTrackSaved($, now.uri)
  if (isLiked === null && !isLikeHintShown) {
    // Logins from before auxcord asked to read Liked Songs cannot tell; a new sign-in can.
    isLikeHintShown = true
    $.ui.toast('To show which songs you already like, disconnect and connect Spotify again under ⚙.')
  }
  await update($, view, v => (v.liked?.uri === now.uri ? { ...v, liked: { uri: now.uri, isLiked } } : v))
}

export function moveTo($: EngineInterface, deviceId: string) {
  return run($, 'Switching device', async () => {
    const { now } = await read($, view)
    await patch($, { deviceId })
    if (now?.isPlaying === true) {
      await transfer($, deviceId)
      await lookUntil($, () => true)
    }
  })
}

let stopping: { cancel: () => void } | null = null
export function stopIn($: EngineInterface, minutes: number | null) {
  stopping?.cancel()
  stopping = null
  if (minutes === null) return
  stopping = $.clock.after(minutes * 60_000, () => {
    stopping = null
    void control($, 'pause')
  })
}

// --- The drawer ---

export async function open($: EngineInterface) {
  const v = await sync($)
  if (!isReady(v)) {
    await patch($, { drawer: 'setup', step: v.prefs.mode === 'full' ? 3 : 0, isAsking: false })
    return
  }
  await patch($, { drawer: 'music', isAsking: false })
  await refresh($)
}

export function refresh($: EngineInterface) {
  return run($, 'Getting your music', async () => {
    const { prefs } = await sync($)
    await updatePlace($, prefs)
    await Promise.all([look($), fill($)])
    if (prefs.mode !== 'full') return
    const devices = await getDevices($)
    await update($, view, v => ({ ...v, devices, deviceId: devices.some(d => d.id === v.deviceId) ? v.deviceId : null }))
  })
}

/** Shows the question now, whatever the hours and network say: to see or show what it looks like. */
export async function askNow($: EngineInterface): Promise<boolean> {
  const v = await sync($)
  if (!isReady(v)) return false
  if (v.choices.length === 0) await fill($).catch(() => {})
  await patch($, { isAsking: true, drawer: 'closed', error: null })
  return true
}

export async function toggleDemo($: EngineInterface): Promise<boolean> {
  const isDemo = !(await read($, view)).isDemo
  await patch($, { isDemo })
  return isDemo
}

export function show($: EngineInterface, drawer: View['drawer']) {
  return patch($, { drawer, error: null, isConfirmingDelete: false })
}
export function goTo($: EngineInterface, step: number) {
  return patch($, { drawer: 'setup', step, error: null })
}
export function confirmDelete($: EngineInterface, isConfirmingDelete: boolean) {
  return patch($, { isConfirmingDelete })
}

/** Plays a mix from the person's own most-played artists, and says which ones. */
export function suggest($: EngineInterface) {
  isPausedForWait = false
  return run($, 'Picking something for you', async () => {
    const { prefs, deviceId } = await sync($)
    if (prefs.mode !== 'full') throw new Plain('Suggestions need the full version. You can set it up in settings.')
    const { tracks, basis } = await suggestMix($)
    await playTracks($, tracks, prefs, deviceId)
    await patch($, { isAsking: false, request: null })
    $.ui.toast(`A mix of ${basis.join(', ')}, from the artists you play most.`)
    await lookUntil($, now => now?.isPlaying === true)
  })
}

async function save($: EngineInterface, change: (p: Prefs) => Prefs) {
  return patch($, { prefs: await changePrefs($, change) })
}
export function setPrefs($: EngineInterface, change: Partial<Prefs>) {
  return save($, p => ({ ...p, ...change }))
}
export async function addStyle($: EngineInterface, text: string) {
  const style = cleanRequest(text)
  if (style === '') return
  await save($, p => ({ ...p, styles: withStyle(p.styles, style) }))
  await update($, view, v => ({ ...v, ideas: v.ideas.filter(i => i !== style) }))
}
export async function remove($: EngineInterface, choice: Choice) {
  await save($, p => ({
    ...p,
    styles: choice.kind === 'style' ? p.styles.filter(s => s !== choice.label) : p.styles,
    links: choice.kind === 'link' ? p.links.filter(l => l !== choice.uri) : p.links,
  }))
  if (choice.kind === 'link') {
    await update($, view, v => ({ ...v, choices: v.choices.filter(c => c.kind !== 'link' || c.uri !== choice.uri) }))
  }
}

/** Marks the network this computer is on. Resolves what is true afterwards, in words. */
export async function setHome($: EngineInterface, isHome: boolean): Promise<string> {
  const prefs = await readPrefs($)
  const id = await networkId($, prefs.salt)
  if (id === null) {
    await patch($, { isHome: null })
    return '✗ This network cannot be recognized, so nothing changed. A VPN can cause that.'
  }
  // "Everywhere" and "never" would make the answer below untrue.
  await save($, p => ({
    ...p,
    popup: isHome || p.popup === 'everywhere' ? 'home' : p.popup,
    homes: [...p.homes.filter(h => h !== id), ...(isHome ? [id] : [])],
  }))
  await patch($, { isHome, ...(isHome ? {} : { isAsking: false }) })
  return isHome
    ? '✓ Marked as home. When you start working here and nothing plays, you get the question “Music while you work?” (at most once every few hours). Other networks stay quiet.'
    : '✓ Quiet here. The question only shows on networks you marked as home.'
}

// --- Starting and connecting ---

export async function load($: EngineInterface) {
  const isMac = (await $.session.machine()).sysname === 'Darwin'
  // Timers and covers did not survive a reload, so what they kept up to date starts over.
  await patch($, { isMac, busy: null, error: null, isAsking: false, now: null, signInUrl: null, isSignedIn: false, isConfirmingDelete: false })
  const v = await sync($)
  await patch($, { isLoaded: true, ...(v.step === 4 ? { step: 3 } : {}) })
  // The drawer may still be open from before the reload, with its covers gone.
  if (isReady(v)) {
    void showCovers($, v.choices.map(c => ('cover' in c ? c.cover : null)))
    void look($).catch(() => {})
  }
}

export async function startQuick($: EngineInterface) {
  await save($, p => ({ ...p, mode: 'quick' }))
  await patch($, { drawer: 'music', error: null })
  await refresh($)
}

let pending: SignIn | null = null
let stopListening: (() => void) | null = null

function endListening() {
  pending = null
  stopListening?.()
  stopListening = null
}

async function openInBrowser($: EngineInterface, url: string) {
  const { sysname } = await $.session.machine()
  const argv =
    sysname === 'Darwin'
      ? ['/usr/bin/open', url]
      : sysname === 'Linux'
        ? ['xdg-open', url]
        : ['C:\\Windows\\System32\\rundll32.exe', 'url.dll,FileProtocolHandler', url]
  try {
    await $.process.run(argv, { cwd: $.plugin.root, timeoutMs: 8_000 })
  } catch {
    // The drawer shows the link too.
  }
}

async function finish($: EngineInterface, signIn: SignIn, code: string) {
  if (pending?.state !== signIn.state) return
  endListening()
  const isDone = await run($, 'Connecting', async () => {
    const isLoginEncrypted = await finishSignIn($, signIn, code)
    await save($, p => ({ ...p, mode: 'full' }))
    await patch($, { isSignedIn: true, isLoginEncrypted, signInUrl: null, drawer: 'music', step: 0 })
  })
  if (isDone) await refresh($)
  else await patch($, { step: 3, signInUrl: null })
}

async function offer($: EngineInterface, signIn: SignIn) {
  pending = signIn
  await patch($, { drawer: 'setup', step: 4, signInUrl: signIn.url, error: null })
  await openInBrowser($, signIn.url)
}

export async function connect($: EngineInterface, text: string) {
  const clientId = text.trim()
  if (!isClientId(clientId)) {
    await patch($, { error: 'A Client ID is 32 letters and digits. Copy it from your app’s page at Spotify.' })
    return
  }
  endListening()
  await save($, p => ({ ...p, clientId }))
  const secrets = newSecrets()
  const { runtimes } = await $.session.machine()
  const runtime = runtimes.includes('node') ? 'node' : runtimes.includes('bun') ? 'bun' : null
  // Without Node or Bun nothing can receive the redirect: the person pastes the address.
  if (runtime === null) await offer($, await newSignIn(clientId, secrets, CALLBACK_PORT))
  else void receive($, runtime, clientId, secrets)
}

async function receive($: EngineInterface, runtime: string, clientId: string, secrets: { state: string; verifier: string }) {
  let signIn: SignIn | null = null
  let rest = ''
  const argv = [runtime, `${$.plugin.root}/scripts/callback.mjs`, secrets.state, String(CALLBACK_PORT)]
  // In the mod's own folder: Bun runs what a bunfig.toml in the current one names.
  const child = $.process.spawn({ argv, cwd: $.plugin.root })
  const stop = () => {
    void child.return?.(undefined as never)
  }
  stopListening = stop
  try {
    for await (const piece of child) {
      if (piece.stream !== 'stdout') continue
      rest += piece.text
      const lines = rest.split('\n')
      rest = lines.pop() ?? ''
      for (const line of lines) {
        const said = JSON.parse(line) as { port?: number; code?: string; error?: string }
        if (said.port !== undefined) {
          signIn = await newSignIn(clientId, secrets, said.port)
          await offer($, signIn)
        } else if (signIn !== null && pending?.state === signIn.state) {
          if (said.code !== undefined) await finish($, signIn, said.code)
          else {
            endListening()
            await patch($, { step: 3, signInUrl: null, error: 'Spotify was not connected, because access was not given.' })
          }
          return
        }
      }
    }
  } catch {
    // Handled below: pasting the address still works.
  }
  if (stopListening !== stop) return
  stopListening = null
  if (signIn === null) {
    await offer($, await newSignIn(clientId, secrets, CALLBACK_PORT))
  } else if (pending?.state === signIn.state) {
    pending = null
    await patch($, { step: 3, signInUrl: null, error: 'That took too long, so auxcord stopped waiting. Connect again.' })
  }
}

export async function pasteAddress($: EngineInterface, address: string) {
  const signIn = pending
  const code = signIn === null ? null : codeFromAddress(address, signIn.state)
  if (signIn === null || code === null) {
    await patch($, { error: 'That is not the address from this sign-in. Copy the whole address, or start again.' })
    return
  }
  await finish($, signIn, code)
}

export async function cancelConnect($: EngineInterface) {
  endListening()
  await patch($, { step: 3, signInUrl: null, error: null })
}

/** Removes the login and everything auxcord kept. */
export async function disconnect($: EngineInterface) {
  timer?.cancel()
  timer = null
  stopIn($, null)
  endListening()
  isPausedForWait = false
  const isGone = await signOut($)
  // The mark stays: it tells other sessions that the login they hold is no longer theirs to use.
  for (const key of await $.store.keys()) if (key !== 'login-mark') await $.store.delete(key)
  forgetCovers()
  const { isMac } = await read($, view)
  await update($, view, () => ({ ...FIRST, isMac, isLoaded: true, drawer: 'setup' as const }))
  await sync($)
  if (!isGone) {
    await patch($, { error: 'Your settings are gone, but the login may still be in your password store. Unlock it and delete “auxcord-claude-mod”.' })
  }
}

