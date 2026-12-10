/** What a tile plays. `style` is words the person typed; the rest comes from Spotify or a pasted link. */
export type Choice =
  | { kind: 'style'; label: string }
  | { kind: 'mix'; label: string }
  | { kind: 'playlist' | 'artist' | 'link'; label: string; uri: string; cover: string | null }

export type Device = { id: string; name: string; type: string; isActive: boolean; volume: number | null }

export type Now = {
  uri: string
  title: string
  by: string
  url: string | null
  cover: string | null
  isPlaying: boolean
  progressMs: number
  durationMs: number
  device: string
}

export type Prefs = {
  /** `quick` talks to the Spotify app on this Mac; `full` to Spotify's Web API. Null until chosen. */
  mode: 'quick' | 'full' | null
  clientId: string
  styles: string[]
  /** Addresses of the links the person pasted. Names and covers are looked up each session. */
  links: string[]
  popup: 'home' | 'everywhere' | 'never'
  everyHours: number
  /** Percent to start at, or null to leave the volume alone. */
  startVolume: number | null
  showPlayer: boolean
  pauseOnWait: boolean
  /** Short salted hashes of networks where the pop-up may show. */
  homes: string[]
  salt: string
  isIntroHidden: boolean
}

export type View = {
  isLoaded: boolean
  /** Sample tiles in place of the person's own, for screenshots. This session only. */
  isDemo: boolean
  isMac: boolean
  isSignedIn: boolean
  prefs: Prefs
  now: Now | null
  isAsking: boolean
  busy: string | null
  error: string | null
  /** What just worked, where nothing else on screen shows it (a queue is not shown). */
  notice: string | null
  choices: Choice[]
  devices: Device[]
  deviceId: string | null
  /** The typed request now playing, which "Calmer" and "Harder" build on. */
  request: string | null
  ideas: string[]
  isHome: boolean | null
  signInUrl: string | null
  isLoginEncrypted: boolean
  drawer: 'closed' | 'music' | 'settings' | 'setup'
  /** 0 is the choice between the two ways; 1 to 3 the developer app; 4 the browser. */
  step: number
  isConfirmingDelete: boolean
  /** Whether the track now playing is in Liked Songs; null while unknown. */
  liked: { uri: string; isLiked: boolean | null } | null
  /** Goes up when a cover arrived, so the drawing runs again. */
  covers: number
}

declare module 'claude-code' {
  interface PluginState {
    auxcord: { view: Shaped<View> }
  }
}
