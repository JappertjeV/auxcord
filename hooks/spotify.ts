import type { EngineInterface } from 'claude-code'

import type { Device, Now } from '../types'
import { Plain } from './plain'
import { cleanName, form, randomText, sha256 } from './text'
import { deleteLogin, readLogin, writeLogin } from './vault'
import type { Login } from './vault'

const API = 'https://api.spotify.com/v1'
const TOKEN_URL = 'https://accounts.spotify.com/api/token'
const LOCK = 'refresh-lock'
const PAUSE = 'paused-until'

export const CALLBACK_PORT = 43117

const SCOPES = [
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-top-read',
  'playlist-read-private',
  'user-library-modify',
  'user-library-read',
].join(' ')

// --- Signing in (PKCE: there is no client secret anywhere) ---

export type SignIn = { url: string; state: string; verifier: string; redirect: string; clientId: string }

export const newSignIn = async (clientId: string, secrets: { state: string; verifier: string }, port: number): Promise<SignIn> => {
  const redirect = `http://127.0.0.1:${port}/callback`
  const query = form({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirect,
    scope: SCOPES,
    state: secrets.state,
    code_challenge_method: 'S256',
    code_challenge: await sha256(secrets.verifier),
  })
  return { ...secrets, redirect, clientId, url: `https://accounts.spotify.com/authorize?${query}` }
}

export const newSecrets = () => ({ state: randomText(24), verifier: randomText(64) })

/** The code in a pasted redirect address, only if it answers this sign-in. */
export const codeFromAddress = (address: string, state: string): string | null => {
  try {
    const url = new URL(address.trim())
    if (url.hostname !== '127.0.0.1' || url.pathname !== '/callback') return null
    return url.searchParams.get('state') === state ? url.searchParams.get('code') : null
  } catch {
    return null
  }
}

type TokenAnswer = { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown; error?: unknown }

async function askToken($: EngineInterface, fields: Record<string, string>) {
  const res = await $.http.fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: form(fields),
    redirect: 'manual',
    timeoutMs: 15_000,
  })
  let data: TokenAnswer = {}
  try {
    data = JSON.parse(res.text) as TokenAnswer
  } catch {}
  return { ok: res.ok, data }
}

async function toLogin($: EngineInterface, data: TokenAnswer, clientId: string, oldRefresh?: string): Promise<Login> {
  const refresh = typeof data.refresh_token === 'string' ? data.refresh_token : oldRefresh
  if (typeof data.access_token !== 'string' || refresh === undefined) {
    throw new Plain('Spotify sent an answer auxcord does not understand. Try again later.')
  }
  const seconds = typeof data.expires_in === 'number' ? data.expires_in : 3600
  return { clientId, access: data.access_token, refresh, expiresAt: (await $.clock.now()) + seconds * 1000 }
}

// The login in memory, and the mark it was read under. Every sign-in and sign-out
// sets a new mark, so other sessions drop the login they hold and a renewal under
// way does not bring back one that was deleted.
const MARK = 'login-mark'
let held: { login: Login; isEncrypted: boolean; mark: unknown } | null = null
let renewing: Promise<Login> | null = null

async function newMark($: EngineInterface) {
  const mark = randomText(12)
  await $.store.set(MARK, mark)
  return mark
}

export async function finishSignIn($: EngineInterface, signIn: SignIn, code: string): Promise<boolean> {
  const { ok, data } = await askToken($, {
    grant_type: 'authorization_code',
    code,
    redirect_uri: signIn.redirect,
    client_id: signIn.clientId,
    code_verifier: signIn.verifier,
  })
  if (!ok) {
    throw new Plain(
      data.error === 'invalid_client'
        ? 'Spotify does not know this Client ID. Check it in your Spotify dashboard.'
        : 'Spotify refused the sign-in. Try connecting again.',
    )
  }
  const login = await toLogin($, data, signIn.clientId)
  return withLock($, async () => {
    const isEncrypted = (await writeLogin($, login, true)) === 'system'
    held = { login, isEncrypted, mark: await newMark($) }
    return isEncrypted
  })
}

/** Resolves whether the login is really gone from this computer. */
export async function signOut($: EngineInterface): Promise<boolean> {
  held = null
  // Before deleting: a renewal that ends after this sees the new mark and throws its login away.
  await newMark($)
  return deleteLogin($)
}

export async function loadLogin($: EngineInterface) {
  const mark = await $.store.get(MARK)
  const kept = await readLogin($)
  held = kept === null ? null : { ...kept, mark }
  return kept
}

// Spotify cancels the old refresh token when it hands out a new one. Two Claude
// sessions renewing at once would sign each other out, so one renews at a time.
async function withLock<T>($: EngineInterface, work: () => Promise<T>): Promise<T> {
  for (let tries = 0; tries < 40; tries++) {
    const now = await $.clock.now()
    const lock = await $.store.get(LOCK, { isVersioned: true })
    const until = typeof lock.value === 'number' ? lock.value : 0
    if (until < now || until > now + 120_000) {
      const taken = await $.store.set(LOCK, now + 90_000, { ifVersion: lock.version })
      if (taken.isSet) {
        try {
          return await work()
        } finally {
          await $.store.delete(LOCK, { ifVersion: taken.version })
        }
      }
    }
    await $.clock.sleep(500)
  }
  throw new Plain('Another Claude session is busy with your Spotify login. Try again in a moment.')
}

function renew($: EngineInterface, stale: string): Promise<Login> {
  renewing ??= withLock($, () => renewNow($, stale)).finally(() => {
    renewing = null
  })
  return renewing
}

async function renewNow($: EngineInterface, stale: string): Promise<Login> {
  const kept = await loadLogin($)
  const mark = held?.mark
  if (kept === null) throw new Plain('Connect Spotify first.', 'signed-out')
  // Another session already renewed it.
  if (kept.login.access !== stale && kept.login.expiresAt > (await $.clock.now()) + 60_000) return kept.login

  const { ok, data } = await askToken($, {
    grant_type: 'refresh_token',
    refresh_token: kept.login.refresh,
    client_id: kept.login.clientId,
  })
  if ((await $.store.get(MARK)) !== mark) {
    held = null
    throw new Plain('Connect Spotify first.', 'signed-out')
  }
  if (!ok) {
    if (data.error === 'invalid_grant' || data.error === 'invalid_client') {
      await signOut($)
      throw new Plain('Your Spotify login has ended. Connect again.', 'signed-out')
    }
    throw new Plain('Spotify is not answering right now. Try again in a moment.')
  }
  const login = await toLogin($, data, kept.login.clientId, kept.login.refresh)
  await writeLogin($, login, !kept.isEncrypted)
  if ((await $.store.get(MARK)) !== mark) {
    // Signed out while this was being written.
    await deleteLogin($)
    held = null
    throw new Plain('Connect Spotify first.', 'signed-out')
  }
  held = { login, isEncrypted: kept.isEncrypted, mark }
  return login
}

async function currentLogin($: EngineInterface): Promise<Login> {
  if (held === null || held.mark !== (await $.store.get(MARK))) await loadLogin($)
  if (held === null) throw new Plain('Connect Spotify first.', 'signed-out')
  const { login } = held
  return login.expiresAt > (await $.clock.now()) + 60_000 ? login : renew($, login.access)
}

// --- Calls ---

type Call = { method?: 'GET' | 'PUT' | 'POST' | 'DELETE'; query?: Record<string, string>; body?: unknown }

export async function call<T>($: EngineInterface, path: string, { method = 'GET', query, body }: Call = {}): Promise<T | null> {
  const until = Number((await $.store.get(PAUSE)) ?? 0)
  const now = await $.clock.now()
  if (until > now) {
    const minutes = Math.ceil((until - now) / 60_000)
    throw new Plain(`Spotify asked for a break. Try again in ${minutes} min.`, 'limit')
  }

  const send = (login: Login) =>
    $.http.fetch(`${API}${path}${query === undefined ? '' : `?${form(query)}`}`, {
      method,
      headers: {
        authorization: `Bearer ${login.access}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      // A redirect would carry the login to another address.
      redirect: 'manual',
      timeoutMs: 15_000,
    })

  const login = await currentLogin($)
  let res = await send(login)
  if (res.status === 401) res = await send(await renew($, login.access))

  if (res.ok) {
    if (res.status === 204 || res.text.trim() === '') return null
    try {
      return JSON.parse(res.text) as T
    } catch {
      // Player commands may answer 200 with plain text.
      return null
    }
  }

  if (res.status === 429) {
    const seconds = Math.min(Math.max(Number(res.headers['retry-after']) || 5, 1), 24 * 3600)
    await $.store.set(PAUSE, (await $.clock.now()) + seconds * 1000)
    throw new Plain(`Spotify asked for a break. Try again in ${Math.ceil(seconds / 60)} min.`, 'limit')
  }
  let reason = ''
  try {
    reason = String((JSON.parse(res.text) as { error?: { reason?: unknown } }).error?.reason ?? '')
  } catch {}
  if (res.status === 401) throw new Plain('Your Spotify login has ended. Connect again.', 'signed-out')
  if (reason === 'PREMIUM_REQUIRED') throw new Plain('Spotify only lets Premium accounts be controlled this way.')
  if (res.status === 404 && path.startsWith('/me/player')) {
    throw new Plain('Spotify is not open on any device. Open it and try again.', 'no-device')
  }
  if (res.status === 403 && path === '/me/library') throw new Plain('Spotify did not allow saving. Disconnect in settings and connect again.')
  if (res.status === 403) throw new Plain('Spotify refused that. The device or account may not allow it.')
  throw new Plain(`Spotify could not do that (error ${res.status}).`)
}

type ApiDevice = {
  id: string | null
  name: string
  type: string
  is_active: boolean
  is_restricted: boolean
  volume_percent: number | null
  supports_volume?: boolean
}
type ApiImage = { url: string; width: number | null }
type ApiTrack = {
  uri: string
  name: string
  duration_ms: number
  is_playable?: boolean
  artists?: { name: string; uri: string }[]
  album?: { images?: ApiImage[] }
  images?: ApiImage[]
  show?: { name: string }
  external_urls?: { spotify?: string }
}
type ApiPlayback = { device?: ApiDevice; is_playing: boolean; progress_ms: number | null; item: ApiTrack | null }

export type Track = { uri: string; title: string; artists: string[] }

/** The smallest picture that is still sharp on a tile. */
const coverUrl = (images: readonly ApiImage[] | null | undefined): string | null => {
  const list = [...(images ?? [])].sort((a, b) => (a.width ?? 640) - (b.width ?? 640))
  return (list.find(i => (i.width ?? 640) >= 160) ?? list.at(-1))?.url ?? null
}

const toTrack = (t: ApiTrack): Track => ({ uri: t.uri, title: t.name, artists: (t.artists ?? []).map(a => a.name) })

export async function getNow($: EngineInterface): Promise<Now | null> {
  const playback = await call<ApiPlayback>($, '/me/player', { query: { additional_types: 'track,episode' } })
  if (playback === null) return null
  const item = playback.item ?? null
  const device = cleanName(playback.device?.name ?? '', 'Spotify')
  if (item === null) {
    // An ad or something Spotify does not name. It still plays, so nothing should be asked.
    return playback.is_playing
      ? { uri: '', title: 'Spotify is playing', by: '', url: null, cover: null, isPlaying: true, progressMs: 0, durationMs: 0, device }
      : null
  }
  const url = item.external_urls?.spotify
  return {
    uri: item.uri,
    title: cleanName(item.name, 'Untitled'),
    by: cleanName(item.artists?.map(a => a.name).join(', ') ?? item.show?.name ?? '', ''),
    cover: coverUrl(item.album?.images ?? item.images),
    url: url?.startsWith('https://open.spotify.com/') === true ? url : null,
    isPlaying: playback.is_playing,
    progressMs: playback.progress_ms ?? 0,
    durationMs: item.duration_ms,
    device,
  }
}

export async function getDevices($: EngineInterface): Promise<Device[]> {
  const data = await call<{ devices?: ApiDevice[] }>($, '/me/player/devices')
  return (data?.devices ?? [])
    .filter((d): d is ApiDevice & { id: string } => d.id !== null && !d.is_restricted)
    .map(d => ({
      id: d.id,
      name: cleanName(d.name, 'Device'),
      type: d.type,
      isActive: d.is_active,
      volume: d.supports_volume === false ? null : d.volume_percent,
    }))
}

export async function searchTracks($: EngineInterface, q: string, limit = 10, offset = 0): Promise<Track[]> {
  const data = await call<{ tracks?: { items?: (ApiTrack | null)[] } }>($, '/search', {
    query: { q: q.slice(0, 250), type: 'track', limit: String(limit), offset: String(offset) },
  })
  return (data?.tracks?.items ?? [])
    .filter((t): t is ApiTrack => t !== null && t.is_playable !== false)
    .map(toTrack)
}

export type Found = { artists: { name: string; uri: string }[]; tracks: Track[]; playlists: { name: string; uri: string }[] }

export async function searchAll($: EngineInterface, q: string): Promise<Found> {
  type Named = { name: string; uri: string } | null
  const data = await call<{ artists?: { items?: Named[] }; tracks?: { items?: (ApiTrack | null)[] }; playlists?: { items?: Named[] } }>(
    $,
    '/search',
    { query: { q: q.slice(0, 250), type: 'artist,track,playlist', limit: '10' } },
  )
  const named = (items: Named[] | undefined) =>
    (items ?? []).filter((i): i is { name: string; uri: string } => i !== null && typeof i.name === 'string' && typeof i.uri === 'string')
  return {
    artists: named(data?.artists?.items),
    tracks: (data?.tracks?.items ?? []).filter((t): t is ApiTrack => t !== null && t.is_playable !== false).map(toTrack),
    playlists: named(data?.playlists?.items),
  }
}

export async function topTracks($: EngineInterface, range: 'short_term' | 'medium_term'): Promise<Track[]> {
  const data = await call<{ items?: ApiTrack[] }>($, '/me/top/tracks', { query: { limit: '50', time_range: range } })
  return (data?.items ?? []).map(toTrack)
}

type ApiNamed = { name: string; uri: string; images?: ApiImage[] | null }

const toNamed = (items: readonly (ApiNamed | null)[] | undefined) =>
  (items ?? [])
    .filter((i): i is ApiNamed => i !== null && typeof i.uri === 'string')
    .map(i => ({ label: cleanName(i.name, 'Untitled'), uri: i.uri, cover: coverUrl(i.images) }))

export async function topArtists($: EngineInterface, limit = 5, range: 'short_term' | 'medium_term' | 'long_term' = 'medium_term') {
  const data = await call<{ items?: ApiNamed[] }>($, '/me/top/artists', { query: { limit: String(limit), time_range: range } })
  return toNamed(data?.items)
}

export async function myPlaylists($: EngineInterface) {
  const data = await call<{ items?: (ApiNamed | null)[] }>($, '/me/playlists', { query: { limit: '10' } })
  return toNamed(data?.items)
}

const toDevice = (deviceId: string | null) => (deviceId === null ? {} : { query: { device_id: deviceId } })

export function playOn($: EngineInterface, deviceId: string | null, what?: { uris: string[] } | { context_uri: string }) {
  return call($, '/me/player/play', { method: 'PUT', ...toDevice(deviceId), ...(what === undefined ? {} : { body: what }) })
}
export function pauseTrack($: EngineInterface) {
  return call($, '/me/player/pause', { method: 'PUT' })
}
export function skipTrack($: EngineInterface) {
  return call($, '/me/player/next', { method: 'POST' })
}
export function transfer($: EngineInterface, deviceId: string) {
  return call($, '/me/player', { method: 'PUT', body: { device_ids: [deviceId] } })
}
export function enqueue($: EngineInterface, uri: string, deviceId: string | null) {
  return call($, '/me/player/queue', { method: 'POST', query: { uri, ...(deviceId === null ? {} : { device_id: deviceId }) } })
}
export function setVolume($: EngineInterface, percent: number, deviceId: string) {
  return call($, '/me/player/volume', { method: 'PUT', query: { volume_percent: String(percent), device_id: deviceId } })
}
export function previousTrack($: EngineInterface) {
  return call($, '/me/player/previous', { method: 'POST' })
}
export function seekTo($: EngineInterface, ms: number) {
  return call($, '/me/player/seek', { method: 'PUT', query: { position_ms: String(Math.round(ms)) } })
}
export function saveTrack($: EngineInterface, uri: string, isSaved: boolean) {
  return call($, '/me/library', { method: isSaved ? 'PUT' : 'DELETE', query: { uris: uri } })
}

/** Null when Spotify cannot say: a login from before auxcord asked to read the library. */
export async function isTrackSaved($: EngineInterface, uri: string): Promise<boolean | null> {
  try {
    const data = await call<unknown>($, '/me/library/contains', { query: { uris: uri } })
    return Array.isArray(data) && typeof data[0] === 'boolean' ? data[0] : null
  } catch {
    return null
  }
}
