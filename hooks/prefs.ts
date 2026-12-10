import type { EngineInterface } from 'claude-code'

import type { Prefs } from '../types'
import { uriOfLink } from './quick'
import { cleanRequest, fold, isClientId, randomText } from './text'

const KEY = 'prefs'
export const MAX_STYLES = 12

export const DEFAULTS: Prefs = {
  mode: null,
  clientId: '',
  styles: [],
  links: [],
  popup: 'home',
  everyHours: 3,
  startVolume: 40,
  showPlayer: true,
  pauseOnWait: false,
  homes: [],
  salt: '',
  isIntroHidden: false,
}

const texts = (value: unknown) => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [])

/** What is stored may be from another version or edited by hand: each field is checked. */
export const toPrefs = (value: unknown): Prefs => {
  const p = (typeof value === 'object' && value !== null ? value : {}) as Partial<Record<keyof Prefs, unknown>>
  return {
    mode: p.mode === 'quick' || p.mode === 'full' ? p.mode : null,
    clientId: typeof p.clientId === 'string' && isClientId(p.clientId) ? p.clientId : '',
    styles: texts(p.styles).map(cleanRequest).filter(Boolean).slice(0, MAX_STYLES),
    links: texts(p.links).filter(l => uriOfLink(l) === l).slice(0, MAX_STYLES),
    popup: p.popup === 'everywhere' || p.popup === 'never' ? p.popup : 'home',
    everyHours: typeof p.everyHours === 'number' && p.everyHours >= 1 && p.everyHours <= 24 ? p.everyHours : DEFAULTS.everyHours,
    startVolume:
      p.startVolume === null
        ? null
        : typeof p.startVolume === 'number' && p.startVolume >= 0 && p.startVolume <= 100
          ? Math.round(p.startVolume)
          : DEFAULTS.startVolume,
    showPlayer: p.showPlayer !== false,
    pauseOnWait: p.pauseOnWait === true,
    homes: texts(p.homes).slice(-20),
    salt: typeof p.salt === 'string' ? p.salt : '',
    isIntroHidden: p.isIntroHidden === true,
  }
}

export async function readPrefs($: EngineInterface): Promise<Prefs> {
  const prefs = toPrefs(await $.store.get(KEY))
  return prefs.salt === '' ? changePrefs($, p => ({ ...p, salt: p.salt || randomText(16) })) : prefs
}

/** Reads, changes and writes as one step, so two Claude sessions do not undo each other. */
export async function changePrefs($: EngineInterface, change: (prefs: Prefs) => Prefs): Promise<Prefs> {
  for (let tries = 0; tries < 10; tries++) {
    const { value, version } = await $.store.get(KEY, { isVersioned: true })
    const prefs = toPrefs(change(toPrefs(value)))
    if ((await $.store.set(KEY, prefs, { ifVersion: version })).isSet) return prefs
  }
  throw new Error('settings could not be saved')
}

export const withStyle = (styles: readonly string[], style: string) =>
  styles.some(s => fold(s) === fold(style)) ? [...styles] : [...styles, style].slice(-MAX_STYLES)
