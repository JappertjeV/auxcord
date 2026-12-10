// Pure helpers: no `$`, so they are tested on their own.

const MAX_REQUEST = 200

export const cleanRequest = (text: string) =>
  text.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_REQUEST)

/** A name from Spotify: one line, no control or direction characters, never blank unless `blank` is. */
export const cleanName = (text: string, blank: string) => cleanRequest(text) || blank

export const fold = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/** A title without what differs between releases: "(feat. X)", "- Radio Edit". */
export const foldTitle = (title: string) =>
  fold(title.replace(/[([][^)\]]*[)\]]/g, ' ').replace(/\s[-–]\s.*$/, ' ')) || fold(title)

export const shuffle = <T>(list: readonly T[]): T[] => {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const a = out[i] as T
    out[i] = out[j] as T
    out[j] = a
  }
  return out
}

export const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export const toBase64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

export const randomText = (bytes: number) => toBase64Url(crypto.getRandomValues(new Uint8Array(bytes)))

export const sha256 = async (text: string) =>
  toBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))))

export const form = (fields: Record<string, string>) =>
  Object.entries(fields)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&')

export const isClientId = (text: string) => /^[0-9a-f]{32}$/i.test(text)

export type Command =
  | { do: 'open' | 'demo' | 'ask' | 'help' | 'home' | 'quiet' | 'pause' | 'resume' | 'next' | 'previous' | 'stop-timer' }
  | { do: 'stop-in'; minutes: number }
  | { do: 'play'; what: string }
  | { do: 'add'; what: string; count: number }

const WORDS: Record<string, Command> = {
  '': { do: 'open' }, help: { do: 'help' }, demo: { do: 'demo' }, ask: { do: 'ask' }, add: { do: 'help' }, home: { do: 'home' }, quiet: { do: 'quiet' },
  pause: { do: 'pause' }, stop: { do: 'pause' }, play: { do: 'resume' }, resume: { do: 'resume' },
  next: { do: 'next' }, skip: { do: 'next' }, previous: { do: 'previous' }, back: { do: 'previous' }, 'stop off': { do: 'stop-timer' },
}

/** What was typed after /dj. "play" in front always means the rest is music, so any title can be asked for. */
export const parseCommand = (args: string): Command => {
  const text = cleanRequest(args)
  const known = Object.hasOwn(WORDS, text.toLowerCase()) ? WORDS[text.toLowerCase()] : undefined
  if (known !== undefined) return known
  const minutes = Number(/^stop (?:in )?(\d{1,3})(?: ?min(?:utes)?)?$/i.exec(text)?.[1])
  if (minutes >= 1 && minutes <= 240) return { do: 'stop-in', minutes }
  const lead = /^(play|add) (.+)$/i.exec(text)
  if (lead?.[2] !== undefined && lead[1]?.toLowerCase() === 'add') {
    // "add 5 lekkerfaces": a number in front asks for that many songs, up to 20.
    const many = /^(\d{1,2}) (.+)$/.exec(lead[2])
    const count = Number(many?.[1] ?? 1)
    return many?.[2] !== undefined && count >= 1 && count <= 20 ? { do: 'add', what: many[2], count } : { do: 'add', what: lead[2], count: 1 }
  }
  if (lead?.[2] !== undefined) return { do: 'play', what: lead[2] }
  return { do: 'play', what: text }
}
