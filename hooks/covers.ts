import type { EngineInterface } from 'claude-code'

// Cover art for this session. Claude draws PNG and Spotify serves JPEG, so macOS
// converts them with its own `sips`. Elsewhere the drawn tiles stand in.

const covers = new Map<string, string | null>()
// One drawing may hold 2 MiB of pictures, so they are kept small: 144 px is sharp on a tile.
const MOST = 60

const isSpotifyImage = (text: string) => {
  try {
    const url = new URL(text)
    return url.protocol === 'https:' && /(?:^|\.)(?:scdn\.co|spotifycdn\.com)$/.test(url.hostname)
  } catch {
    return false
  }
}

export const coverOf = (url: string | null): string | null => (url === null ? null : (covers.get(url) ?? null))
export const forgetCovers = () => covers.clear()

/** Fetches what is missing. Resolves whether there is something new to draw. */
export async function fetchCovers($: EngineInterface, urls: readonly (string | null)[]): Promise<boolean> {
  const wanted = [...new Set(urls)].filter((u): u is string => u !== null && !covers.has(u) && isSpotifyImage(u))
  if (wanted.length === 0 || (await $.session.machine()).sysname !== 'Darwin') return false
  if (covers.size + wanted.length > MOST) covers.clear()
  // Marked first, so a second call does not fetch the same one.
  for (const url of wanted) covers.set(url, null)
  const { CLAUDE_PLUGIN_DATA: folder } = await $.process.hookEnv()
  if (folder === undefined) return false
  let isNew = false
  for (const url of wanted) {
    const png = await toPng($, url, `${folder}/cover-${crypto.randomUUID()}`)
    covers.set(url, png)
    isNew ||= png !== null
  }
  return isNew
}

async function toPng($: EngineInterface, url: string, path: string): Promise<string | null> {
  try {
    const bytes: number[] = []
    const body = $.http.stream(url, { timeoutMs: 15_000, redirect: 'manual' }, { as: 'bytes' })
    for await (const piece of body) {
      if (piece.base64 !== undefined) for (const c of atob(piece.base64)) bytes.push(c.charCodeAt(0))
    }
    if (!(await body.result).ok || bytes.length === 0) return null
    let text = ''
    for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.slice(i, i + 8192))
    await $.fs.write(`${path}.jpg`, { base64: btoa(text) })
    const ran = await $.process.run(['/usr/bin/sips', '-s', 'format', 'png', '-Z', '144', `${path}.jpg`, '--out', `${path}.png`], {
      cwd: $.plugin.root,
      timeoutMs: 15_000,
    })
    return ran.exitCode === 0 ? (await $.fs.read(`${path}.png`, { as: 'bytes' })).base64 : null
  } catch {
    return null
  } finally {
    for (const end of ['jpg', 'png']) await $.fs.remove(`${path}.${end}`).catch(() => {})
  }
}
