import type { Register } from 'claude-code'

import {
  addStyle, cancelConnect, choose, confirmDelete, connect, control, current, disconnect, goTo, isReady, like, load, moveTo, notNow,
  askNow, onState, onWork, open, takeOutcome, toggleDemo, seek, pasteAddress, queue, remove, request, setHome, setPrefs, show, startQuick, stopIn, suggest,
} from './actions'
import { coverOf } from './covers'
import { parseCommand } from './text'
import { draw } from './views'

const HELP = [
  '/dj                  open or close the music drawer',
  '/dj <what you want>  play it now, replacing what was going to play',
  '/dj play <...>       the same, for names that start with a command word',
  '/dj add <...>        put one song in your queue',
  '/dj add 5 <...>      put five songs in your queue',
  '/dj pause, play, next, previous',
  '/dj stop 25          pause after 25 minutes, while this session is open',
  '/dj stop off         cancel that',
  '/dj home             offer music on this network',
  '/dj quiet            stay quiet on this network',
  '/dj demo             sample tiles in place of yours, for screenshots',
  '/dj ask              show the music question now',
].join('\n')

export const register: Register = on => {
  // The text in the fields, for the buttons beside them.
  let draft = ''
  let clientDraft: string | null = null

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({
      name: 'dj',
      description: 'Play music on Spotify, or open the music drawer',
      argumentHint: '[what you want to hear]',
      immediate: true,
    })
    await load($)
    return started
  })

  on('prompt.submit', async ($, e, next) => {
    if (e.origin.kind !== 'plugin' && (await $.session.surfaces()).length > 0) void onWork($).catch(() => {})
    return next(e)
  })

  on('session.state', ($, e, next) => {
    void onState($, e.status).catch(() => {})
    return next(e)
  })

  // Answers at once, as opening Spotify can outlast what a command may take; the
  // bar shows how it goes. No answer names a track: it can end up in Claude's context.
  on('command.run', { command: 'dj' }, async ($, e) => {
    const say = (text: string) => ({ text, isTextDisplayOnly: true }) as const
    // Waits a little for the result, so the answer can say what happened. Opening
    // Spotify can take longer than a command may wait; then the bar tells the rest.
    const answer = async (work: Promise<unknown>, words: string) => {
      takeOutcome()
      const isDone = await Promise.race([work.then(() => true), $.clock.sleep(8_000).then(() => false)])
      return (isDone ? takeOutcome() : null) ?? `Still looking for “${words}”. The bar above the message box shows it once it plays.`
    }
    const command = parseCommand(e.args)
    if (command.do === 'help') return say(HELP)
    if (command.do === 'ask') {
      return say((await askNow($)) ? 'This is the question auxcord asks when you start working.' : 'Set up auxcord first, above the message box.')
    }
    if (command.do === 'demo') {
      return say((await toggleDemo($)) ? 'Sample tiles are showing, for screenshots. Type /dj demo again to show your own.' : 'Your own tiles are back.')
    }
    if (command.do === 'home' || command.do === 'quiet') return say(await setHome($, command.do === 'home'))
    const v = await current($)
    if (command.do === 'open') {
      if (v.drawer !== 'closed') {
        await show($, 'closed')
        return say('Music drawer closed.')
      }
      void open($)
      return say('Music drawer opened.')
    }
    if (!isReady(v)) {
      void open($)
      return say('Set up auxcord first, above the message box.')
    }
    if (v.busy !== null) return say('auxcord is still busy. Try again in a moment.')
    switch (command.do) {
      case 'stop-timer':
        stopIn($, null)
        return say('The timer is off.')
      case 'stop-in':
        stopIn($, command.minutes)
        return say(`Music pauses in ${command.minutes} min, if this session is still open.`)
      case 'add':
        return say(await answer(queue($, command.what, command.count), command.what))
      case 'play':
        return say(await answer(request($, command.what), command.what))
      default:
        void control($, command.do === 'resume' ? 'play' : command.do)
        return say('OK.')
    }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const v = await current($)
    if (e.props.hasSurvey) return next(e)
    const { Box, Button, Image, Input, Link, Select, Text } = $.ui.resolve(e)
    const Svg = e.surface === 'terminal' ? null : $.ui.resolve(e).Svg
    const tree = draw(
      { Box, Button, Image, Input, Link, Select, Text, Svg, columns: e.props.bodyColumns, coverOf },
      v,
      {
        open: () => void open($),
        close: () => void show($, 'closed'),
        settings: () => void show($, 'settings'),
        music: () => void show($, 'music'),
        hideIntro: () => void setPrefs($, { isIntroHidden: true }),
        notNow: () => void notNow($),
        choose: choice => void choose($, choice),
        remove: choice => void remove($, choice),
        request: text => {
          draft = ''
          void request($, text)
        },
        fill: text =>
          void $.prompt.fill({ text }).then(done => {
            if (!done.isFilled) $.ui.toast(`Type ${text.trim()} and what you want in the message box.`)
          }),
        draft: text => { draft = text },
        draftText: () => draft,
        playDraft: () => {
          void request($, draft)
          draft = ''
        },
        queueDraft: () => void queue($, draft),
        seek: part => void seek($, part),
        control: what => void control($, what),
        like: uri => void like($, uri),
        saveStyle: style => void addStyle($, style),
        suggest: () => void suggest($),
        device: id => void moveTo($, id),
        set: change => void setPrefs($, change),
        home: isHome => void setHome($, isHome).then(said => $.ui.toast(said)),
        startQuick: () => void startQuick($),
        step: step => void goTo($, step),
        copy: text => void $.ui.copy({ text, surface: e.surface }).then(done => $.ui.toast(done.isCopied ? 'Copied' : 'Could not copy. Select the text instead.')),
        clientDraft: text => { clientDraft = text },
        connect: text => void connect($, text ?? clientDraft ?? v.prefs.clientId),
        paste: text => void pasteAddress($, text),
        cancel: () => void cancelConnect($),
        confirmDelete: isAsked => void confirmDelete($, isAsked),
        disconnect: () => void disconnect($),
      },
      isReady(v),
    )
    return tree ?? next(e)
  })
}
