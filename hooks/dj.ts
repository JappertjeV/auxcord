import type { EngineInterface } from 'claude-code'

import type { Choice, Device, Prefs } from '../types'
import { enqueue, getDevices, myPlaylists, playOn, searchAll, searchTracks, setVolume, topArtists, topTracks } from './spotify'
import { Plain } from './plain'
import type { Track } from './spotify'
import { fold, foldTitle, shuffle } from './text'

const VOLUME = 'volume-we-set'

const unique = (tracks: readonly Track[]) => [...new Map(tracks.map(t => [t.uri, t])).values()]

/** At most `max` tracks by one artist, so a search is not one album. */
const spread = (tracks: readonly Track[], max: number) => {
  const count = new Map<string, number>()
  return tracks.filter(t => {
    const who = t.artists[0] ?? ''
    const n = (count.get(who) ?? 0) + 1
    count.set(who, n)
    return n <= max
  })
}

/** What a typed request plays, and the tracks to queue for it. */
export type Kind = 'artist' | 'track' | 'playlist' | 'style' | 'match'
type Plan = { play: { uris: string[] } | { context_uri: string }; tracks: Track[]; kind: Kind; artist?: string }

// Spotify ignores a genre it does not know and answers with popular tracks, which
// once played Daft Punk for an artist's name. A genre counts only when its answer
// differs from the answer to a genre that cannot exist.
let unknownGenre: Set<string> | null = null
async function byGenre($: EngineInterface, words: string): Promise<Track[]> {
  unknownGenre ??= new Set((await searchTracks($, 'genre:"qqauxcordnogenreqq"', 10)).map(t => t.uri))
  const found = await searchTracks($, `genre:"${words}"`, 10, Math.floor(Math.random() * 3) * 10)
  const known = unknownGenre
  if (found.length < 5 || found.filter(t => known.has(t.uri)).length > 3) return []
  return [...found, ...(await searchTracks($, `genre:"${words}"`, 10, 30))]
}

const squash = (text: string) => fold(text).replace(/ /g, '')

/** More songs by one artist, theirs only: what follows a named song, so it does not drift off. */
async function moreBy($: EngineInterface, artist: string, except: string): Promise<Track[]> {
  const name = artist.replace(/["\\:]/g, ' ')
  const found = [...(await searchTracks($, `artist:"${name}"`, 10)), ...(await searchTracks($, `artist:"${name}"`, 10, 10))]
  return shuffle(unique(found.filter(t => t.uri !== except && t.artists.some(a => squash(a) === squash(artist)))))
}

/** Spotify search only: an artist, a track or a playlist by name first, then a genre, then plain words. */
async function plan($: EngineInterface, request: string): Promise<Plan> {
  const words = request.replace(/["\\:]/g, ' ').replace(/\s+/g, ' ').trim()
  const wanted = squash(words)
  if (wanted === '') throw new Plain('Type what you want to hear.')
  const found = await searchAll($, words)

  const artist = found.artists.find(a => squash(a.name) === wanted)
  if (artist !== undefined) {
    const theirs = found.tracks.filter(t => t.artists.some(a => squash(a) === wanted))
    return { play: { context_uri: artist.uri }, tracks: theirs, kind: 'artist', artist: artist.name }
  }
  const track = found.tracks.find(t =>
    [t.title, foldTitle(t.title), `${foldTitle(t.title)} ${t.artists[0] ?? ''}`, `${t.artists[0] ?? ''} ${foldTitle(t.title)}`].some(name => squash(name) === wanted),
  )
  if (track !== undefined) {
    // Queue adds only the named song; play goes on with more by the same artist.
    const rest = await moreBy($, track.artists[0] ?? '', track.uri)
    return { play: { uris: [track.uri, ...rest.map(t => t.uri)] }, tracks: [track], kind: 'track' }
  }
  const playlist = found.playlists.find(p => squash(p.name) === wanted)
  if (playlist !== undefined) return { play: { context_uri: playlist.uri }, tracks: found.tracks, kind: 'playlist' }

  const genre = await byGenre($, words)
  if (genre.length > 0) {
    const mixed = shuffle(spread(unique(genre), 3))
    return { play: { uris: mixed.map(t => t.uri) }, tracks: mixed, kind: 'style' }
  }
  // Spotify's own order: the best match first.
  if (found.tracks.length === 0) throw new Plain(`Spotify found nothing for “${request}”. Try other words.`)
  const [best] = found.tracks as [Track]
  const rest = await moreBy($, best.artists[0] ?? '', best.uri)
  return { play: { uris: [best.uri, ...rest.map(t => t.uri)] }, tracks: [best], kind: 'match' }
}

async function openSpotify($: EngineInterface) {
  const { sysname } = await $.session.machine()
  const argv =
    sysname === 'Darwin'
      ? ['/usr/bin/open', '-g', '-a', 'Spotify']
      : sysname === 'Linux'
        ? ['xdg-open', 'spotify:']
        : ['C:\\Windows\\System32\\rundll32.exe', 'url.dll,FileProtocolHandler', 'spotify:']
  try {
    await $.process.run(argv, { cwd: $.plugin.root, timeoutMs: 8_000 })
  } catch {
    // Not installed here; another device may still appear.
  }
}

export const pickDevice = (devices: readonly Device[], wantedId: string | null): Device | undefined =>
  devices.find(d => d.id === wantedId) ??
  devices.find(d => d.isActive) ??
  devices.find(d => d.type === 'Computer') ??
  devices[0]

export async function readyDevice($: EngineInterface, wantedId: string | null): Promise<Device> {
  let device = pickDevice(await getDevices($), wantedId)
  if (device !== undefined) return device
  await openSpotify($)
  for (let tries = 0; tries < 6 && device === undefined; tries++) {
    await $.clock.sleep(2_000)
    device = pickDevice(await getDevices($), wantedId)
  }
  if (device === undefined) throw new Plain('Spotify is not open on any device. Open it and try again.', 'no-device')
  return device
}

/**
 * The volume to start at, or null to leave it: the person's own change wins from
 * the moment they make one. Kept per device, as each has a volume of its own.
 */
export async function volumeToSet($: EngineInterface, device: string, current: number, percent: number | null): Promise<number | null> {
  if (percent === null) return null
  const key = `${VOLUME}:${device}`
  const last = await $.store.get(key)
  if (typeof last === 'number' && Math.abs(last - current) > 1) return null
  await $.store.set(key, percent)
  return current === percent ? null : percent
}

async function settleVolume($: EngineInterface, device: Device, percent: number | null) {
  if (device.volume === null || device.type !== 'Computer') return
  const volume = await volumeToSet($, device.id, device.volume, percent)
  // A device that refuses a volume still plays.
  if (volume !== null) await setVolume($, volume, device.id).catch(() => {})
}

/**
 * "Suggest music": a mix of three artists picked at random from the ones the person
 * plays most. Spotify's own data only, so no Claude usage and nothing sent to Claude.
 */
export async function suggestMix($: EngineInterface): Promise<{ tracks: Track[]; basis: string[] }> {
  const [recent, usual] = await Promise.all([topArtists($, 20, 'short_term'), topArtists($, 20, 'medium_term')])
  const artists = [...new Map([...recent, ...usual].map(a => [a.uri, a])).values()]
  if (artists.length === 0) throw new Plain('Spotify does not know your taste yet. Play some music first, or pick a playlist.')
  const picked = shuffle(artists).slice(0, 3)
  const tracks: Track[] = []
  for (const artist of picked) {
    const name = artist.label.replace(/["\\:]/g, ' ')
    const found = await searchTracks($, `artist:"${name}"`, 10, Math.floor(Math.random() * 2) * 10)
    tracks.push(...found.filter(t => t.artists.some(a => fold(a) === fold(artist.label))).slice(0, 7))
  }
  if (tracks.length === 0) throw new Plain('Spotify found nothing to suggest right now. Try again in a moment.')
  return { tracks: shuffle(unique(tracks)), basis: picked.map(a => a.label) }
}

export async function playTracks($: EngineInterface, tracks: readonly Track[], prefs: Prefs, deviceId: string | null) {
  const device = await readyDevice($, deviceId)
  await settleVolume($, device, prefs.startVolume)
  await playOn($, device.id, { uris: tracks.map(t => t.uri) })
}

export async function start($: EngineInterface, choice: Choice, prefs: Prefs, deviceId: string | null): Promise<{ device: Device; kind: Kind | null }> {
  let what: { uris: string[] } | { context_uri: string }
  let kind: Kind | null = null
  if (choice.kind === 'style') {
    const planned = await plan($, choice.label)
    what = planned.play
    kind = planned.kind
  } else if (choice.kind === 'mix') {
    const tracks = unique([...(await topTracks($, 'short_term')), ...(await topTracks($, 'medium_term'))])
    if (tracks.length === 0) throw new Plain('Spotify has no favorites for you yet. Pick a style or a playlist.')
    what = { uris: shuffle(tracks).slice(0, 50).map(t => t.uri) }
  } else {
    what = { context_uri: choice.uri }
  }
  const device = await readyDevice($, deviceId)
  await settleVolume($, device, prefs.startVolume)
  await playOn($, device.id, what)
  return { device, kind }
}

export async function addToQueue($: EngineInterface, request: string, deviceId: string | null, count = 1): Promise<{ tracks: Track[]; kind: Kind }> {
  // One request, one song: the person asked for "one" when five came. For an
  // artist or a style it is one of theirs at random, so asking again adds another.
  const planned = await plan($, request)
  // A named song is one song; asking for more of it adds songs Spotify matched with it.
  let found = planned.tracks
  if (planned.artist !== undefined && found.length < count) {
    // One search page holds only a few of an artist's songs: ask for theirs alone.
    const name = planned.artist.replace(/["\\:]/g, ' ')
    const more = [...(await searchTracks($, `artist:"${name}"`, 10)), ...(await searchTracks($, `artist:"${name}"`, 10, 10))]
    found = unique([...found, ...more.filter(t => t.artists.some(a => squash(a) === squash(planned.artist ?? '')))])
  }
  const pool = planned.kind === 'artist' || planned.kind === 'style' ? shuffle(found) : found
  const tracks = pool.slice(0, count)
  if (tracks.length === 0) throw new Plain(`Spotify found no tracks to queue for “${request}”.`)
  const device = await readyDevice($, deviceId)
  // One by one: Spotify keeps the order they arrive in.
  for (const track of tracks) await enqueue($, track.uri, device.id)
  return { tracks, kind: planned.kind }
}

export async function loadChoices($: EngineInterface): Promise<Choice[]> {
  const [artists, playlists] = await Promise.all([topArtists($), myPlaylists($)])
  return [
    { kind: 'mix', label: 'My favorites' },
    ...playlists.map(p => ({ kind: 'playlist', ...p }) as const),
    ...artists.map(a => ({ kind: 'artist', ...a }) as const),
  ]
}
