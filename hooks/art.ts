// Everything drawn by the mod itself. Nothing is copied from Spotify's look.

const WARM = '#f0605c'
const COOL = '#9a6bff'
// Reads on a light and on a dark panel: a drawing cannot see the theme.
const QUIET = '#8b8696'
export const ACCENT = '#b264d8'

const RAMP = `<linearGradient id="g" x1="0" y1="1" x2="1" y2="0"><stop stop-color="${WARM}"/><stop offset="1" stop-color="${COOL}"/></linearGradient>`

const hash = (text: string) => {
  let h = 2166136261
  for (const c of text) h = Math.imul(h ^ (c.codePointAt(0) ?? 0), 16777619) >>> 0
  return h
}

/** Bars that move while music plays, and rest when it stops or the system asks for less motion. */
export const bars = (isPlaying: boolean, size: number) => {
  const rects = [10, 18, 13, 20, 8]
    .map((h, i) => `<rect class="b" style="animation-delay:-${(i * 0.37).toFixed(2)}s" x="${2 + i * 4.4}" y="${24 - h}" width="2.8" height="${h}" rx="1.4"/>`)
    .join('')
  const motion = isPlaying
    ? '.b{transform-box:fill-box;transform-origin:bottom;animation:p 1.1s ease-in-out infinite alternate}@keyframes p{from{transform:scaleY(.3)}to{transform:scaleY(1)}}@media (prefers-reduced-motion:reduce){.b{animation:none}}'
    : '.b{transform-box:fill-box;transform-origin:bottom;transform:scaleY(.45)}'
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 26 26"><defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="26" x2="26" y2="0"><stop stop-color="${WARM}"/><stop offset="1" stop-color="${COOL}"/></linearGradient></defs><style>${motion}</style><g fill="url(#g)">${rects}</g></svg>`
}

// Chosen pairs: two random hues often blend to mud.
const PAIRS = [
  ['#f0605c', '#9a6bff'], ['#ff8a4c', '#e0457b'], ['#5b5bd6', '#3fb6d9'], ['#0f8f8c', '#5fd0a5'], ['#7a3fc4', '#f07ab0'],
  ['#1f5fbf', '#8a7bff'], ['#c9364f', '#ff9d5c'], ['#2b3a8c', '#c25bd6'], ['#14788f', '#7fa8ff'], ['#a83279', '#ff7d6b'],
] as const

/** A cover for what has none: the same words always give the same picture. */
export const tile = (label: string, size: number) => {
  const h = hash(label)
  const [from, to] = PAIRS[h % PAIRS.length] ?? [WARM, COOL]
  const light = 'fill="none" stroke="#fff" stroke-opacity=".34" stroke-width="5"'
  const x = 20 + ((h >>> 5) % 60)
  const shapes = [
    [14, 28, 42, 56, 70].map(r => `<circle cx="${x}" cy="84" r="${r}" ${light}/>`).join(''),
    [22, 38, 54, 70, 86].map(y => `<path d="M-10 ${y}q15-${8 + (h >>> 7) % 14} 30 0t30 0 30 0 30 0" ${light}/>`).join(''),
    [0, 1, 2, 3, 4, 5].map(i => {
      const tall = 20 + ((h >>> (i * 4)) % 56)
      return `<rect x="${11 + i * 14}" y="${88 - tall}" width="8" height="${tall}" rx="4" fill="#fff" fill-opacity=".4"/>`
    }).join(''),
    `<circle cx="50" cy="50" r="34" fill="#fff" fill-opacity=".2"/><circle cx="${x}" cy="42" r="20" fill="#fff" fill-opacity=".32"/>`,
  ]
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100"><defs><linearGradient id="t" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient><clipPath id="c"><rect width="100" height="100" rx="10"/></clipPath></defs><g clip-path="url(#c)"><rect width="100" height="100" fill="url(#t)"/>${shapes[(h >>> 3) % shapes.length]}</g></svg>`
}

/** How far the track is, as a row of bars. Their heights come from the title, not from the sound. */
/** The wave cut in `parts` slices, each its own picture, so each can be a button that jumps there. */
export const waveParts = (title: string, part: number, parts: number) => {
  const whole = wave(title, part)
  const width = 640 / parts
  return Array.from({ length: parts }, (_, i) => whole.replace('width="640" height="48" viewBox="0 0 640 48"', `width="${width}" height="48" viewBox="${i * width} 0 ${width} 48"`))
}

export const wave = (title: string, part: number) => {
  let h = hash(title)
  const count = 64
  const done = Math.min(Math.max(part, 0), 1) * count
  let past = ''
  let ahead = ''
  for (let i = 0; i < count; i++) {
    h = (Math.imul(h, 1103515245) + 12345) >>> 0
    const tall = 10 + ((h >>> 16) % 30) * (0.55 + 0.45 * Math.sin((i / count) * Math.PI))
    const bar = `<rect x="${(i * 10 + 2).toFixed(0)}" y="${(24 - tall / 2).toFixed(1)}" width="6" height="${tall.toFixed(1)}" rx="3"/>`
    if (i < done) past += bar
    else ahead += bar
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="48" viewBox="0 0 640 48"><defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="640" y2="0"><stop stop-color="${WARM}"/><stop offset="1" stop-color="${COOL}"/></linearGradient></defs><g fill="url(#g)">${past}</g><g fill="${QUIET}" fill-opacity=".38">${ahead}</g></svg>`
}

const GLYPHS = {
  play: '<path d="M9 6.2v11.6a1 1 0 0 0 1.5.9l9.2-5.8a1 1 0 0 0 0-1.8l-9.2-5.8A1 1 0 0 0 9 6.2z"/>',
  pause: '<rect x="7" y="5.5" width="3.6" height="13" rx="1.4"/><rect x="13.4" y="5.5" width="3.6" height="13" rx="1.4"/>',
  next: '<path d="M5 6.6v10.8a.9.9 0 0 0 1.4.8l8.1-5.4a.9.9 0 0 0 0-1.6L6.4 5.8A.9.9 0 0 0 5 6.6z"/><rect x="16.4" y="5.6" width="2.8" height="12.8" rx="1.3"/>',
  previous: '<path d="M19 6.6v10.8a.9.9 0 0 1-1.4.8l-8.1-5.4a.9.9 0 0 1 0-1.6l8.1-5.4a.9.9 0 0 1 1.4.8z"/><rect x="4.8" y="5.6" width="2.8" height="12.8" rx="1.3"/>',
  gear: '<path fill-rule="evenodd" d="M10.3 2.6h3.4l.5 2.4 1.6.9 2.3-.8 1.7 2.9-1.8 1.6v1.8l1.8 1.6-1.7 2.9-2.3-.8-1.6.9-.5 2.4h-3.4l-.5-2.4-1.6-.9-2.3.8-1.7-2.9 1.8-1.6v-1.8L4.2 8l1.7-2.9 2.3.8 1.6-.9zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
} as const
export type Glyph = keyof typeof GLYPHS

/** `main` is the round one to press; the others are plain. */
export const icon = (glyph: Glyph, size: number, look: 'main' | 'plain' | 'on' = 'plain') =>
  look === 'main'
    ? `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 48 48"><defs>${RAMP}</defs><circle cx="24" cy="24" r="24" fill="url(#g)"/><g transform="translate(${glyph === 'play' ? 6 : 7.2} 7.2) scale(1.4)" fill="#fff">${GLYPHS[glyph]}</g></svg>`
    : look === 'on'
      ? `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24"><defs>${RAMP.replace('x1="0" y1="1" x2="1" y2="0"', 'x1="0" y1="1" x2="1" y2="0"')}</defs><g fill="url(#g)">${GLYPHS[glyph]}</g></svg>`
      : `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24"><g ${glyph === 'heart' ? `fill="none" stroke="${QUIET}" stroke-width="1.8" stroke-linejoin="round"` : `fill="${QUIET}"`}>${GLYPHS[glyph]}</g></svg>`
