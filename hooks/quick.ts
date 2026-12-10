import type { EngineInterface } from 'claude-code'

import type { Choice, Now } from '../types'
import { Plain } from './plain'
import { cleanName } from './text'

// The start without a developer app: the Spotify app on this Mac is asked
// directly, and Spotify's public link preview gives a pasted link its name and cover.

const SCRIPT = `function run(argv) {
  const app = Application('Spotify')
  if (!app.running()) return 'null'
  const [what, value] = argv
  if (what === 'play') app.play()
  if (what === 'pause') app.pause()
  if (what === 'next') app.nextTrack()
  if (what === 'previous') app.previousTrack()
  if (what === 'volume') app.soundVolume = Number(value)
  if (what === 'open') app.playTrack(value)
  if (what === 'seek') app.playerPosition = Number(value)
  if (what !== 'look') return 'null'
  let track = null
  try {
    const t = app.currentTrack
    track = { title: t.name(), by: t.artist(), uri: t.id(), cover: t.artworkUrl(), durationMs: t.duration() }
  } catch (e) {}
  return JSON.stringify({ track, isPlaying: app.playerState() === 'playing', progressMs: app.playerPosition() * 1000, volume: app.soundVolume() })
}`

type Seen = {
  track: { title: string; by: string; uri: string; cover: string | null; durationMs: number } | null
  isPlaying: boolean
  progressMs: number
  volume: number
}

const LINK = /^(?:https:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?|spotify:)(playlist|album|artist|track)[/:]([A-Za-z0-9]{22})(?:\?.*)?$/

/** The address Spotify uses for a pasted share link, or null when it is something else. */
export const uriOfLink = (text: string): string | null => {
  const found = LINK.exec(text.trim())
  return found === null ? null : `spotify:${found[1]}:${found[2]}`
}

export const pageOfUri = (uri: string): string | null => {
  const [, kind, id] = uri.split(':')
  return kind !== undefined && id !== undefined && /^[A-Za-z0-9]{22}$/.test(id) && /^[a-z]+$/.test(kind)
    ? `https://open.spotify.com/${kind}/${id}`
    : null
}

async function tell($: EngineInterface, what: string, value = ''): Promise<string> {
  // The first time, macOS asks whether Claude may control Spotify: leave time to answer.
  const ran = await $.process.run(['/usr/bin/osascript', '-l', 'JavaScript', '-e', SCRIPT, what, value], {
    cwd: $.plugin.root,
    timeoutMs: 60_000,
  })
  if (ran.exitCode === 0) return ran.stdout
  if (ran.stderr.includes('-1743')) {
    throw new Plain('Your Mac does not let Claude control Spotify. Allow it in System Settings, under Privacy & Security, Automation.')
  }
  throw new Plain('The Spotify app did not answer. Open it and try again.')
}

async function look($: EngineInterface): Promise<Seen | null> {
  try {
    return JSON.parse(await tell($, 'look')) as Seen | null
  } catch (error) {
    if (error instanceof Plain) throw error
    return null
  }
}

export async function quickNow($: EngineInterface): Promise<Now | null> {
  const seen = await look($)
  if (seen === null || seen.track === null) return null
  return {
    uri: seen.track.uri,
    title: cleanName(seen.track.title, 'Untitled'),
    by: cleanName(seen.track.by, ''),
    url: pageOfUri(seen.track.uri),
    cover: seen.track.cover,
    isPlaying: seen.isPlaying,
    progressMs: seen.progressMs,
    durationMs: seen.track.durationMs,
    device: 'this Mac',
  }
}

/** Opens Spotify behind the other windows and waits until it can be told something. */
export async function quickReady($: EngineInterface): Promise<Seen> {
  let seen = await look($)
  if (seen !== null) return seen
  const opened = await $.process.run(['/usr/bin/open', '-g', '-a', 'Spotify'], { cwd: $.plugin.root, timeoutMs: 15_000 })
  if (opened.exitCode !== 0) throw new Plain('The Spotify app is not installed on this Mac.')
  for (let tries = 0; tries < 8 && seen === null; tries++) {
    await $.clock.sleep(1_500)
    seen = await look($)
  }
  if (seen === null) throw new Plain('The Spotify app did not answer. Open it and try again.')
  return seen
}

export async function quickTell($: EngineInterface, what: 'play' | 'pause' | 'next' | 'previous'): Promise<void> {
  if (what !== 'pause') await quickReady($)
  await tell($, what)
}

export async function quickOpen($: EngineInterface, uri: string): Promise<void> {
  if (pageOfUri(uri) === null) throw new Plain('That is not a Spotify link.')
  await tell($, 'open', uri)
}

export async function quickSeek($: EngineInterface, seconds: number): Promise<void> {
  await tell($, 'seek', String(Math.round(seconds)))
}

export async function quickVolume($: EngineInterface, percent: number): Promise<void> {
  await tell($, 'volume', String(percent))
}

/** Without a developer app nothing can search for auxcord, so the words are shown in Spotify itself. */
export async function quickSearch($: EngineInterface, words: string): Promise<void> {
  await $.process.run(['/usr/bin/open', `spotify:search:${encodeURIComponent(words)}`], { cwd: $.plugin.root, timeoutMs: 15_000 })
}

/** Name and cover of a pasted link. Null when Spotify does not know it or it is private. */
export async function previewOf($: EngineInterface, uri: string): Promise<Choice | null> {
  const page = pageOfUri(uri)
  if (page === null) return null
  const res = await $.http.fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(page)}`, { timeoutMs: 10_000, redirect: 'manual' })
  if (!res.ok) return null
  try {
    const { title, thumbnail_url: cover } = JSON.parse(res.text) as { title?: unknown; thumbnail_url?: unknown }
    return {
      kind: 'link',
      uri,
      label: cleanName(typeof title === 'string' ? title : '', 'Spotify link'),
      cover: typeof cover === 'string' ? cover : null,
    }
  } catch {
    return null
  }
}
