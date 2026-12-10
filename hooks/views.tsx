import type { Elements, RenderElement } from 'claude-code'

import type { Choice, Prefs, View } from '../types'
import { ACCENT, bars, icon, tile, waveParts } from './art'
import type { Glyph } from './art'
import { fold } from './text'

// How it looks. No `$` in here: what a press does is handed in.

type Desktop = Elements['desktop']
export type Kit = Pick<Desktop, 'Box' | 'Text' | 'Button' | 'Input' | 'Select' | 'Link' | 'Image'> & {
  /** Null in a terminal, which draws letters in place of pictures. */
  Svg: Desktop['Svg'] | null
  columns: number
  coverOf: (url: string | null) => string | null
}

export type Acts = {
  open: () => void
  close: () => void
  settings: () => void
  music: () => void
  hideIntro: () => void
  notNow: () => void
  choose: (choice: Choice) => void
  remove: (choice: Choice) => void
  request: (text: string) => void
  /** Puts a command in Claude's message box, for the person to finish and send. */
  fill: (text: string) => void
  draft: (text: string) => void
  draftText: () => string
  playDraft: () => void
  queueDraft: () => void
  seek: (part: number) => void
  control: (what: 'play' | 'pause' | 'next' | 'previous') => void
  like: (uri: string) => void
  saveStyle: (style: string) => void
  suggest: () => void
  device: (id: string) => void
  set: (change: Partial<Prefs>) => void
  home: (isHome: boolean) => void
  startQuick: () => void
  step: (step: number) => void
  copy: (text: string) => void
  clientDraft: (text: string) => void
  connect: (text?: string) => void
  paste: (text: string) => void
  cancel: () => void
  confirmDelete: (isAsked: boolean) => void
  disconnect: () => void
}

type Draw = (k: Kit, v: View, act: Acts) => RenderElement

export const keyOf = (choice: Choice) => `${choice.kind}:${'uri' in choice ? choice.uri : choice.label}`

const short = (text: string, max: number) => {
  const letters = [...text]
  return letters.length > max ? `${letters.slice(0, max - 1).join('').trimEnd()}…` : text
}

const art = (k: Kit, label: string, url: string | null, size: 'small' | 'tile') => {
  const { Box, Image, Svg } = k
  const px = size === 'small' ? 40 : 56
  const png = k.coverOf(url)
  if (Svg === null) return null
  if (png === null) return <Svg source={tile(label, px)} alt=" " width={px} height={px} />
  return (
    <Box flexShrink={0}>
      <Image source={{ png }} columns={size === 'small' ? 5 : 7} rows={size === 'small' ? 2 : 3} alt=" " />
    </Box>
  )
}

const glyph = (k: Kit, key: string, name: Glyph, label: string, press: () => void, isMain = false, isOn = false) => {
  const { Button, Svg } = k
  if (Svg === null) return <Button key={key} label={label} onPress={press} />
  return (
    <Button key={key} plain label={label} onPress={press}>
      <Svg source={icon(name, isMain ? 34 : 24, isMain ? 'main' : isOn ? 'on' : 'plain')} alt={label} width={isMain ? 34 : 24} height={isMain ? 34 : 24} />
    </Button>
  )
}

const mark = (k: Kit, isMoving: boolean, size = 22) =>
  k.Svg === null ? <k.Text color={ACCENT}>♪</k.Text> : <k.Svg source={bars(isMoving, size)} alt=" " width={size} height={size} />

/** Only the setup shows messages in place: there they belong to the field above them. */
const problem = (k: Kit, v: View) => (v.error !== null ? <k.Text color="error">{v.error}</k.Text> : null)

/** One shelf that scrolls sideways on the desktop, so the drawer stays short. */
const tiles = (k: Kit, choices: readonly Choice[], act: Acts) => {
  const { Box, Button, Svg, Text } = k
  if (Svg === null) {
    return (
      <Box flexWrap="wrap" gap="sm">
        {choices.map(choice => <Button key={keyOf(choice)} label={short(choice.label, 24)} onPress={() => act.choose(choice)} />)}
      </Box>
    )
  }
  return (
    <Box overflowX="scroll">
      <Box flexWrap="nowrap" gap="xs">
        {choices.map(choice => (
          <Button key={keyOf(choice)} plain label={choice.label} onPress={() => act.choose(choice)}>
            <Box flexDirection="column" alignItems="center" width={10} flexShrink={0} gap="xs" paddingY="xs">
              {art(k, choice.label, 'cover' in choice ? choice.cover : null, 'tile')}
              <Box width={9} justifyContent="center">
                <Text size="footnote" wrap="truncate-end">{choice.label}</Text>
              </Box>
            </Box>
          </Button>
        ))}
      </Box>
    </Box>
  )
}

// Made-up names with drawn art, so a screenshot shows no one's own library.
const DEMO: Choice[] = ['My favorites', 'Hardstyle Classics', 'Uptempo Energy', 'Rawstyle Rage', 'Euphoric Anthems', 'Focus Beats', 'Late Night Lofi', 'Workout Mix', 'Drum & Bass Run'].map(label => ({ kind: 'style', label }))

const stylesOf = (v: View): Choice[] => v.prefs.styles.map(label => ({ kind: 'style', label }))
const choicesOf = (v: View): Choice[] => (v.isDemo ? DEMO : [...stylesOf(v), ...v.choices])

/** One line: what plays and the buttons for it. */
const bar: Draw = (k, v, act) => {
  const { Box, Button, Link, Svg, Text } = k
  const { now } = v
  const isOpen = v.drawer !== 'closed'
  const room = k.columns >= 70 && now !== null && now.durationMs > 0
  return (
    <Box alignItems="center" gap="md">
      {now === null ? mark(k, v.busy !== null, 28) : art(k, now.title, now.cover, 'small')}
      <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
        <Text size="heading" weight="semibold" wrap="truncate-end">{v.busy === null ? (now?.title ?? 'Nothing playing') : `${short(v.busy, 60)}…`}</Text>
        <Box gap="sm" minWidth={0}>
          <Box flexShrink={1} minWidth={0}><Text dimColor wrap="truncate-end">{now === null ? 'Pick something to start' : now.by || now.device}</Text></Box>
          {now !== null && now.url !== null && <Box flexShrink={0}><Link href={now.url} label="Open Spotify" /></Box>}
        </Box>
      </Box>
      {room && Svg !== null && (
        <Box flexShrink={1}>
          {waveParts(now.title, now.progressMs / now.durationMs, 32).map((part, i) => (
            <Button key={`seek-${i}`} plain label={`Jump to ${Math.round(((i + 0.5) / 32) * 100)}%`} onPress={() => act.seek((i + 0.5) / 32)}>
              <Svg source={part} alt=" " width={6} height={26} />
            </Button>
          ))}
        </Box>
      )}
      <Box alignItems="center" gap="xs" flexShrink={0}>
        {now !== null && glyph(k, 'previous', 'previous', 'Previous', () => act.control('previous'))}
        {now?.isPlaying === true
          ? glyph(k, 'pause', 'pause', 'Pause', () => act.control('pause'), true)
          : glyph(k, 'play', 'play', 'Play', () => act.control('play'), true)}
        {now !== null && glyph(k, 'next', 'next', 'Next', () => act.control('next'))}
        {now !== null && v.prefs.mode === 'full' && now.uri.startsWith('spotify:track:') && (() => {
          const isLiked = v.liked?.uri === now.uri && v.liked.isLiked === true
          return glyph(k, 'like', 'heart', isLiked ? 'Remove from Liked Songs' : 'Save to Liked Songs', () => act.like(now.uri), false, isLiked)
        })()}
        <Button key="drawer" dimColor label={isOpen ? 'Close' : 'Music'} onPress={isOpen ? act.close : act.open} />
      </Box>
    </Box>
  )
}

const ask: Draw = (k, v, act) => {
  const { Box, Button, Text } = k
  const picks = choicesOf(v).slice(0, k.columns >= 70 ? 6 : 4)
  const device = v.devices.find(d => d.id === v.deviceId) ?? v.devices.find(d => d.isActive) ?? v.devices[0]
  const where = v.prefs.mode === 'quick' ? 'this Mac' : (device?.name ?? 'Spotify, which opens first')
  // Says what it is and what each button does: "More" and "Not now" alone read as riddles.
  return (
    <Box flexDirection="column" gap="sm">
      <Box alignItems="center" gap="sm">
        {mark(k, true)}
        <Box flexDirection="column" flexGrow={1} flexShrink={1}>
          <Text size="heading" weight="semibold" wrap="truncate-end">{v.busy === null ? 'Want some music while you work?' : `${short(v.busy, 60)}…`}</Text>
          {v.busy === null && <Text dimColor wrap="truncate-end">{`Click a tile to start it on ${where}.`}</Text>}
        </Box>
        {v.prefs.mode === 'full' && <Button key="surprise" variant="primary" label="Surprise me" onPress={act.suggest} />}
        <Button key="more" label="All my music" onPress={act.open} />
        <Button key="not-now" role="dismiss" label="No thanks" onPress={act.notNow} />
      </Box>
      {picks.length === 0 ? <Box><Button key="resume" variant="primary" label="Continue where I left off" onPress={() => act.control('play')} /></Box> : tiles(k, picks, act)}
      {problem(k, v)}
    </Box>
  )
}

const music: Draw = (k, v, act) => {
  const { Box, Button, Input, Select, Text } = k
  const isFull = v.prefs.mode === 'full'
  const all = choicesOf(v)
  return (
    <Box flexDirection="column" gap="sm">
      <Box alignItems="center" gap="xs">
        <Box flexGrow={1} flexShrink={1}><Text size="heading" weight="semibold" wrap="truncate-end">{isFull ? 'What do you want to hear?' : 'Your music'}</Text></Box>
        <Button key="search" label={isFull ? 'Play now' : 'Add a link'} onPress={() => act.fill('/dj ')} />
        {isFull && <Button key="queue" label="Add to queue" onPress={() => act.fill('/dj add ')} />}
        {isFull && <Button key="suggest" label={v.busy === 'Picking something for you' ? 'Picking…' : 'Suggest music'} onPress={act.suggest} />}
        <Button key="settings" label="Settings" onPress={act.settings} />
      </Box>
      {problem(k, v)}
      {all.length > 0 ? tiles(k, all, act) : (
        <Text dimColor>In Spotify, open a playlist you like, choose Share, then Copy link. Paste it above and it stays here as a tile.</Text>
      )}
      {v.prefs.popup === 'home' && v.prefs.homes.length === 0 && v.isHome !== null && (
        <Box alignItems="center" gap="xs" flexWrap="wrap">
          <Text size="footnote">Are you home? auxcord only offers music on networks you mark, so never at school or work.</Text>
          <Button key="home" label="Yes, this is home" onPress={() => act.home(true)} />
        </Box>
      )}
      <Box alignItems="center" gap="xs" flexWrap="wrap">
        {v.devices.length > 1 && (
          <Select key="device" label="Plays on" options={v.devices.map(d => ({ value: d.id, label: d.name }))}
            value={(v.devices.find(d => d.id === v.deviceId) ?? v.devices.find(d => d.isActive) ?? v.devices[0])?.id ?? ''} onSelect={act.device} />
        )}
      </Box>
    </Box>
  )
}

const settings: Draw = (k, v, act) => {
  const { Box, Button, Link, Select, Text } = k
  const isFull = v.prefs.mode === 'full'
  const row = (name: string, about: string, control: RenderElement) => (
    <Box alignItems="center" gap="md">
      <Box flexDirection="column" flexGrow={1} flexShrink={1}>
        <Text weight="medium">{name}</Text>
        <Text size="footnote" dimColor>{about}</Text>
      </Box>
      <Box flexShrink={0}>{control}</Box>
    </Box>
  )
  const onOff = (key: string, isOn: boolean, pick: (isOn: boolean) => void) => (
    <Select key={key} value={isOn ? 'on' : 'off'} options={[{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }]} onSelect={value => pick(value === 'on')} />
  )
  const mine = [...stylesOf(v), ...v.choices.filter(c => c.kind === 'link')]
  return (
    <Box flexDirection="column" gap="md">
      <Box><Button key="back" label="Back to music" onPress={act.music} /></Box>
      {problem(k, v)}
      {row('Offer music', 'When you start working and nothing is playing.', (
        <Select key="popup" value={v.prefs.popup} options={[{ value: 'home', label: 'On home networks' }, { value: 'everywhere', label: 'Everywhere' }, { value: 'never', label: 'Never' }]}
          onSelect={value => act.set({ popup: value === 'everywhere' || value === 'never' ? value : 'home' })} />
      ))}
      {v.prefs.popup !== 'never' && row('How often', 'At most once in this time.', (
        <Select key="hours" value={String(v.prefs.everyHours)} options={[...new Set([1, 3, 6, 12, 24, v.prefs.everyHours])].map(h => ({ value: String(h), label: h === 1 ? '1 hour' : `${h} hours` }))}
          onSelect={value => act.set({ everyHours: Number(value) })} />
      ))}
      {v.prefs.popup === 'home' && row('This network', v.isHome === true ? 'Marked as home.' : v.isHome === false ? 'Quiet here.' : 'Not recognized, so quiet. A VPN can cause that.', (
        <Button key="home" label={v.isHome === true ? 'Make it quiet' : 'Mark as home'} onPress={() => act.home(v.isHome !== true)} />
      ))}
      {row('Pause while Claude waits for you', 'Music stops when Claude needs an answer, and goes on after it.', onOff('wait', v.prefs.pauseOnWait, pauseOnWait => act.set({ pauseOnWait })))}
      {row('Start volume', 'Only on computers, and not after you changed it yourself.', (
        <Select key="volume" value={v.prefs.startVolume === null ? 'keep' : String(v.prefs.startVolume)}
          options={[{ value: 'keep', label: 'Leave as it is' }, ...[...new Set([20, 40, 60, 80, ...(v.prefs.startVolume === null ? [] : [v.prefs.startVolume])])].map(n => ({ value: String(n), label: `${n}%` }))]}
          onSelect={value => act.set({ startVolume: value === 'keep' ? null : Number(value) })} />
      ))}
      {row('Player', 'The bar above the message box while music plays.', onOff('player', v.prefs.showPlayer, showPlayer => act.set({ showPlayer })))}
      {mine.length > 0 && (
        <Box flexDirection="column" gap="xs">
          <Text weight="medium">Remove a tile</Text>
          <Box flexWrap="wrap" gap="xs">
            {mine.map(choice => <Button key={`remove:${keyOf(choice)}`} label={`${short(choice.label, 24)} ×`} onPress={() => act.remove(choice)} />)}
          </Box>
        </Box>
      )}
      {!isFull && row('Full version', 'Search, your own playlists, the queue and AI picks. Needs Spotify Premium.', <Button key="upgrade" label="Set it up" onPress={() => act.step(1)} />)}
      {row(isFull ? 'Disconnect' : 'Start over', !isFull ? 'Deletes everything auxcord saved.' : v.isLoginEncrypted ? 'Deletes everything auxcord saved. Your login is in this computer’s password store.' : 'Deletes everything auxcord saved. No password store was found, so your login is in an unencrypted file.', (
        v.isConfirmingDelete ? (
          <Box gap="xs">
            <Button key="delete" variant="primary" label="Delete it all" onPress={act.disconnect} />
            <Button key="keep" label="Keep" onPress={() => act.confirmDelete(false)} />
          </Box>
        ) : <Button key="disconnect" label={isFull ? 'Disconnect' : 'Start over'} onPress={() => act.confirmDelete(true)} />
      ))}
      {isFull && <Link href="https://www.spotify.com/account/apps/" label="Also remove access at Spotify" />}
    </Box>
  )
}

const REDIRECT = 'http://127.0.0.1:43117/callback'

const setup: Draw = (k, v, act) => {
  const { Box, Button, Input, Link, Text } = k
  const head = (title: string, about: string) => (
    <Box alignItems="center" gap="md">
      {mark(k, true, 34)}
      <Box flexDirection="column" flexGrow={1} flexShrink={1}>
        <Text size="heading" weight="semibold">{title}</Text>
        <Text dimColor>{about}</Text>
      </Box>
      <Button key="close-setup" role="dismiss" label="Close" onPress={act.close} />
    </Box>
  )
  const card = (title: string, points: readonly string[], button: RenderElement) => (
    <Box flexDirection="column" gap="sm" padding="md" borderStyle="round" borderColor="subtle" flexGrow={1} flexShrink={1} width={k.columns >= 70 ? '48%' : '100%'}>
      <Text weight="semibold">{title}</Text>
      <Box flexDirection="column">{points.map(p => <Text size="footnote" dimColor>{p}</Text>)}</Box>
      <Box>{button}</Box>
    </Box>
  )

  if (v.step === 0) {
    return (
      <Box flexDirection="column" gap="md">
        {head('Music while you work', v.isMac ? 'How do you want to start? You can switch later.' : 'Connect your Spotify account to start.')}
        <Box gap="md" flexDirection={k.columns >= 70 ? 'row' : 'column'}>
          {v.isMac && card('Quick start', ['Ready in seconds, nothing to sign up for.', 'Plays the playlists you paste, in the Spotify app on this Mac.'], <Button key="quick" variant="primary" label="Start now" onPress={act.startQuick} />)}
          {card('Full version', ['Finds any music you type, shows your own playlists, and suggests music from your taste.', 'Needs Spotify Premium and about 5 minutes, once.'], <Button key="full" variant={v.isMac ? 'secondary' : 'primary'} label="Set it up" onPress={() => act.step(1)} />)}
        </Box>
        {problem(k, v)}
      </Box>
    )
  }

  const field = (name: string, value: string) => (
    <Box alignItems="center" gap="md">
      <Box width={16} flexShrink={0}><Text dimColor>{name}</Text></Box>
      <Box flexGrow={1} flexShrink={1}><Text mono wrap="truncate-end">{value}</Text></Box>
      <Button key={`copy:${name}`} label="Copy" onPress={() => act.copy(value)} />
    </Box>
  )
  const foot = (back: RenderElement, forward: RenderElement | null) => <Box gap="xs" alignItems="center">{back}{forward}</Box>

  if (v.step === 1) {
    return (
      <Box flexDirection="column" gap="md">
        {head('Step 1 of 3: open Spotify’s page', 'Spotify wants everyone to have their own key for tools like this. It is free, and there is no code to write.')}
        <Text>Sign in with your normal Spotify account. If it shows terms, read and accept them. Then click “Create app”.</Text>
        <Link href="https://developer.spotify.com/dashboard" label="Open developer.spotify.com" />
        {foot(<Button key="back-0" label="Back" onPress={() => act.step(0)} />, <Button key="to-2" variant="primary" label="I see the form" onPress={() => act.step(2)} />)}
      </Box>
    )
  }
  if (v.step === 2) {
    return (
      <Box flexDirection="column" gap="md">
        {head('Step 2 of 3: fill in the form', 'Copy these over. Leave the other fields empty.')}
        <Box flexDirection="column" gap="xs" padding="md" borderStyle="round" borderColor="subtle">
          {field('App name', 'My music')}
          {field('App description', 'Music while I work')}
          {field('Redirect URIs', REDIRECT)}
        </Box>
        <Text>Click “Add” next to the redirect URI, tick “Web API”, then save.</Text>
        {foot(<Button key="back-1" label="Back" onPress={() => act.step(1)} />, <Button key="to-3" variant="primary" label="Saved" onPress={() => act.step(3)} />)}
      </Box>
    )
  }
  if (v.step === 3) {
    return (
      <Box flexDirection="column" gap="md">
        {head('Step 3 of 3: paste your Client ID', 'It is on the page of the app you just made. Leave the client secret where it is: auxcord never needs it.')}
        <Box alignItems="center" gap="xs">
          <Box flexGrow={1} flexShrink={1}>
            <Input key="client-id" value={v.prefs.clientId} placeholder="32 letters and digits" submitLabel="connect" onInput={act.clientDraft} onSubmit={act.connect} />
          </Box>
          <Button key="connect" variant="primary" label="Connect" onPress={() => act.connect()} />
        </Box>
        {problem(k, v)}
        {foot(<Button key="back-2" label="Back" onPress={() => act.step(2)} />, null)}
      </Box>
    )
  }
  return (
    <Box flexDirection="column" gap="md">
      {head('Almost there', 'Click “Agree” on the Spotify page in your browser. This goes on by itself.')}
      {v.signInUrl !== null && <Link href={v.signInUrl} label="Open that page again" />}
      <Text size="footnote" dimColor>Did you end on a page that does not load? Copy its whole address and paste it here.</Text>
      <Input key="address" placeholder="http://127.0.0.1…" submitLabel="connect" onSubmit={act.paste} />
      {problem(k, v)}
      <Box><Button key="cancel" label="Cancel" onPress={act.cancel} /></Box>
    </Box>
  )
}

const intro: Draw = (k, v, act) => {
  const { Box, Button, Text } = k
  return (
    <Box alignItems="center" gap="sm">
      {mark(k, false)}
      <Box flexGrow={1} flexShrink={1}><Text wrap="truncate-end">{v.prefs.mode === 'full' ? 'Spotify is not connected.' : 'Want music while you work?'}</Text></Box>
      <Button key="setup" variant="primary" label={v.prefs.mode === 'full' ? 'Connect' : 'Set up'} onPress={act.open} />
      <Button key="hide-intro" role="dismiss" label="Hide" onPress={act.hideIntro} />
    </Box>
  )
}

/** All of auxcord, above the message box. Null when there is nothing to show. */
export const draw = (k: Kit, v: View, act: Acts, isReady: boolean): RenderElement | null => {
  const tree = drawBare(k, v, act, isReady)
  if (tree === null || k.Svg === null) return tree
  return <k.Box paddingX="sm" paddingY="sm" flexDirection="column">{tree}</k.Box>
}

const drawBare = (k: Kit, v: View, act: Acts, isReady: boolean): RenderElement | null => {
  if (!v.isLoaded) return null
  if (v.drawer === 'setup') return setup(k, v, act)
  if (!isReady) return v.prefs.isIntroHidden ? null : intro(k, v, act)
  if (v.drawer !== 'closed') {
    return <k.Box flexDirection="column" gap="md">{bar(k, v, act)}{v.drawer === 'music' ? music(k, v, act) : settings(k, v, act)}</k.Box>
  }
  if (v.isAsking) return ask(k, v, act)
  const isWorthShowing = v.prefs.showPlayer && (v.now !== null || v.busy !== null)
  if (!isWorthShowing) return null
  return bar(k, v, act)
}
