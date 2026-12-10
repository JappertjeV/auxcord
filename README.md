<p align="center"><img src=".claude-plugin/icon.png" width="112" alt="auxcord icon: five sound bars"></p>

# auxcord

Music for when you work in Claude Code. Start working at home and auxcord offers music in a slim bar above the message box. Click a tile and it plays on Spotify.

- **Your taste, whatever it is.** Tiles come from playlists you paste, styles you type, and your own Spotify library. No genre is built in.
- **Out of the way.** One bar that opens into a small drawer. No side panel.
- **Quiet where you want it.** It only offers music on networks you marked as home, at most once every few hours, and never while music is already playing.
- **No Claude usage.** auxcord finds music with Spotify's own search, and **Suggest music** mixes the artists you play most.

<p align="center"><img src="docs/drawer.png" width="640" alt="The auxcord drawer above the message box: the song playing, play controls, and a row of music tiles"></p>
<p align="center"><img src="docs/bar.png" width="640" alt="The drawer closed: one slim bar with the song playing and play controls"></p>
<p align="center"><img src="docs/ask.png" width="640" alt="When you start working and nothing plays, auxcord asks: Want some music while you work?"></p>

## Contents

- [Features](#features)
- [Two ways to use it](#two-ways-to-use-it)
- [Install](#install)
- [Set up the full version](#set-up-the-full-version)
- [Using it](#using-it)
- [Commands](#commands)
- [Settings](#settings)
- [How it works](#how-it-works)
- [What it uses](#what-it-uses)
- [Privacy](#privacy)
- [Troubleshooting](#troubleshooting)

## Features

- **Plays what you ask for.** Type an artist, a song, a playlist, a style or a Spotify link, and it plays. Exact artist names come first, so `/dj lekkerfaces` plays Lekkerfaces and not a song with that word in it.
- **A queue that does what you say.** `/dj add` adds one song after the current one, `/dj add 5` adds five, and a notification names them.
- **Suggest music.** One click plays a mix from the artists you play most, and tells you which.
- **Like a song.** The heart on the bar saves the song to your Liked Songs, and shows filled when it is already there. Click again to remove it.
- **A live player.** Cover, song, artist, a moving wave you click to jump in the song, previous, play/pause and next.
- **Your own tiles.** Your Liked Songs, your playlists, playlists you paste and styles you add, with their covers, in one row.
- **Offers music at the right moment.** When you start working on a home network and nothing plays, at most once every few hours.
- **Pauses while Claude waits for you**, if you turn it on, and plays again when you answer.
- **A sleep timer.** `/dj stop 25` pauses after 25 minutes.
- **Plays on any of your devices.** Your computer, phone or speaker: whatever Spotify sees.
- **Notifications instead of jumping layout.** Results show as a short notification, so the drawer stays put.
- **Quick start with no login** on a Mac with the Spotify app.

## Two ways to use it

| | Quick start | Full version |
| --- | --- | --- |
| Setup | None | About 5 minutes, once |
| Works on | macOS with the Spotify app | macOS; Linux and Windows are untested |
| Play, pause, skip, seek | Yes | Yes |
| Playlists you paste | Yes | Yes |
| Your own playlists and favorites | | Yes |
| Type an artist, track, playlist or style | Opens Spotify's search | Plays it |
| Suggest music from your taste | | Yes |
| Queue, other devices, like button | | Yes |
| Spotify Premium | Not required by auxcord | Required by Spotify |

You can start quick and switch later in the settings.

## Install

In a terminal session of Claude Code:

```
/plugin install auxcord --marketplace JappertjeV/auxcord
```

Answer `y` to add the marketplace, then press Enter for the user scope.

From a shell:

```
claude plugin install auxcord --marketplace JappertjeV/auxcord
```

In the desktop app: click **+** next to the message box, then **Plugins**, **Add marketplace** with `JappertjeV/auxcord`, then **Add plugin**.

Then type `/dj`. The first time, auxcord asks whether you want the quick start or the full version.

## Set up the full version

auxcord walks you through this, with copy buttons. Spotify wants everyone to have their own free key for tools like this, and there is no code to write.

1. Open the [Spotify dashboard](https://developer.spotify.com/dashboard), sign in and click **Create app**.
2. Give it any name and description, add the redirect URI `http://127.0.0.1:43117/callback`, tick **Web API** and save.
3. Paste the app's **Client ID** in auxcord and click **Connect**. Your browser opens Spotify's own sign-in page.
4. Agree there, and the browser shows "Connected". Back in Claude Code, auxcord loads your music.

auxcord never needs the client secret. Don't paste it anywhere. Spotify ends a login after about six months, and auxcord then asks you to connect again.

## Using it

**The bar.** While music plays, a slim bar sits above the message box: the cover, the song and artist, a link to open it in Spotify, a wave that shows how far the song is (click anywhere on it to jump there), previous, play/pause and next, and a heart that saves the song to your Liked Songs. Click it again to remove it.

**The drawer.** Click **Music** on the bar, or type `/dj`, and the drawer opens:

| Button | What it does |
| --- | --- |
| **Play now** | Puts `/dj ` in the message box. Type what you want and press Enter: it plays right away. |
| **Add to queue** | Puts `/dj add ` in the message box. What you type plays after the current song. |
| **Suggest music** | Plays a mix from three artists you play a lot, and a notification says which. |
| **Settings** | Opens the settings. |
| The tiles | Your favorites, your playlists, the playlists you pasted and the styles you added. Click one to play it. Scroll sideways for more. |

**The question.** When you send a message to Claude, nothing is playing, and you are on a network you marked as home, auxcord asks *Want some music while you work?* with a few tiles. **Surprise me** plays a suggested mix, **All my music** opens the drawer, **No thanks** closes it. It asks at most once every few hours.

**What you can type** after `/dj` or `/dj add`:

- **An artist**, like `/dj daft punk`. With an exact name, auxcord plays that artist.
- **A song**, like `/dj around the world`. It plays that song, then more by the same artist.
- **A playlist name**, if Spotify has one with exactly that name.
- **A style**, like `/dj lofi` or `/dj hardstyle`, which plays a mix in that style.
- **A Spotify link** to a song, album, playlist or artist. It plays, and a playlist link is kept as a tile.
- **Anything else** plays Spotify's best match, then more by that artist.

`/dj <...>` replaces what was going to play. `/dj add <...>` keeps it and adds after the current song. Spotify does not let apps empty your queue, so songs you queued yourself still play first.

## Commands

| Type | What happens |
| --- | --- |
| `/dj` | Opens or closes the drawer |
| `/dj <what you want>` | Plays it now, replacing what was going to play |
| `/dj play <what you want>` | The same, for names that start with a command word, like `/dj play pause` |
| `/dj add <what you want>` | Adds one song to your queue; a notification says which |
| `/dj add 5 <what you want>` | Adds five songs to your queue (1 to 20) |
| `/dj pause` | Pauses |
| `/dj play` | Plays again |
| `/dj next`, `/dj previous` | Skips forward or back |
| `/dj stop 25` | Pauses after 25 minutes, while the session is open |
| `/dj stop off` | Cancels that timer |
| `/dj home` | Marks this network as home: auxcord may ask for music here |
| `/dj quiet` | Takes the mark away: auxcord stays quiet here |
| `/dj ask` | Shows the music question right away, to try it |
| `/dj demo` | Shows sample tiles in place of yours, for screenshots. Again to switch back |
| `/dj help` | Lists the commands |

The answer to a command only repeats your own words, never song titles from Spotify, because Claude may read it. Song names appear in notifications and the bar, which only you see.

## Settings

Under **Settings** in the drawer:

| Setting | What it does |
| --- | --- |
| Offer music | On home networks (the default), everywhere, or never |
| How often | At most once in 1, 3 (the default), 6, 12 or 24 hours |
| Pause while Claude waits for you | Pauses when Claude needs an answer, and plays again after it. Off by default |
| Start volume | The volume auxcord sets when it starts music on a computer: 40% by default, or leave it as it is. Not after you changed it yourself |
| Player | Shows or hides the bar while music plays |
| This network | **Mark as home** or **Make it quiet** |
| Remove a tile | Removes a style or pasted playlist |
| Disconnect / Start over | Removes your login and everything auxcord saved |

## How it works

auxcord is a mod: a plugin for Claude Code that hooks into the app itself. It has no server of its own and runs inside Claude Code on your computer. It draws the bar above the message box, adds the `/dj` command and listens to a few events, like you sending a message.

### Offering music

Each time you send a message, auxcord checks, in this order, and stops at the first no:

1. Is **Offer music** on for where you are? On home networks, that means this network is marked as home.
2. Has it been at least the hours you set since it last asked? This is counted across all your sessions, so two open windows don't both ask.
3. Is nothing playing, and is the drawer closed? auxcord checks again right before it asks, so music you just started is not interrupted.

Only then does the question appear. Showing it counts as asked, whatever you click, and it closes by itself after a while.

### Finding music

What you type goes to Spotify's own search, one search for artists, songs and playlists at once. auxcord then picks the first rule that fits:

1. **An artist with exactly that name.** Upper case, spaces, accents and dots don't count, so `dr peacock` finds *Dr. Peacock*. It plays the artist, the same as pressing play on their page in Spotify.
2. **A song with exactly that name.** Extras like "- Radio Edit" or "(feat. …)" don't count. It plays that song first, then more songs by the same artist.
3. **A playlist with exactly that name.** It plays that playlist.
4. **A style.** auxcord searches songs in that genre, but first checks the genre is real: Spotify answers an unknown genre with popular songs instead of nothing. auxcord compares the answer with that of a made-up genre, and if they match, the style does not count.
5. **Otherwise, Spotify's best match:** the top song, then more by that artist.

`/dj add` follows the same rules, but adds songs to the queue instead of starting them: the named song, or random songs by the artist or in the style. Spotify adds them one at a time in that order.

A Spotify link skips the search: auxcord takes the type and ID from it, drops tracking parts like `?si=`, and plays it.

### Suggest music

auxcord asks Spotify for your 20 most-played artists over the last four weeks and the last six months, picks three of them at random, and searches songs by each, keeping only songs really by them. It shuffles those and plays them, and a notification names the three artists. So each click gives a different mix that still sounds like you.

### The like button

The heart uses Spotify's library: it asks whether the playing song is in your Liked Songs each time the song changes, and shows it filled or empty. A click saves or removes it, and the heart changes right away.

### The player

The bar asks Spotify what is playing every few seconds, and in between moves the wave forward by itself so it looks live. The wave's shape is made from the song's title, so each song has its own. Clicking a spot on it jumps to that part of the song. Covers are downloaded once, made small with `sips`, and kept in memory for the session.

### Starting music

auxcord picks a device in this order: the one auxcord used last, the one playing now, then a computer, then whatever Spotify sees. If Spotify shows none and the Spotify app is on this Mac, auxcord opens it and waits until it appears. It sets your start volume only the first time on a device, and never after you changed the volume yourself.

### Signing in

The full version signs in with Spotify's PKCE flow, made for apps that can't keep a secret, so you only need your Client ID. auxcord starts a tiny web page on `127.0.0.1:43117` for a few minutes to receive Spotify's answer, then stops it. The login renews itself every hour. When several Claude Code windows are open, only one renews at a time, and the others pick up the new login.

### Pausing while Claude waits

Claude Code tells mods when Claude is waiting for you, for example for a permission. If that lasts five seconds, auxcord pauses Spotify. Once you answer, it plays again, but only if auxcord was the one that paused and you didn't start something else.

### Recognizing home

auxcord reads your router's hardware address, hashes it with a random salt made on your computer, and keeps four characters. The networks you mark are kept as those codes, which can't be traced back to a router.

### Quick start

Without a login, auxcord controls the Spotify app on your Mac through AppleScript: play, pause, skip, volume, jump in a song, and asking what plays. Names and covers of links you paste come from Spotify's public link preview. Typing a name opens Spotify's search in the app.

## What it uses

| What | What for |
| --- | --- |
| [Spotify Web API](https://developer.spotify.com/documentation/web-api) | Search, playing, the queue, your playlists and top artists, Liked Songs (full version) |
| Spotify sign-in with PKCE | Logging in without a client secret |
| A small local web page on `127.0.0.1:43117` | Receives Spotify's answer after you sign in, then stops |
| The Spotify app on macOS, through AppleScript | Quick start: play, pause, skip, volume and what is playing |
| Spotify's public link preview (oEmbed) | Names and covers of links you paste, without a login |
| macOS Keychain, or `secret-tool` on Linux | Keeping your login safe |
| `sips` on macOS | Shrinking covers for the bar and the tiles |
| The Claude Code mod API | Drawing the bar, the `/dj` command, notifications, settings storage |

Permissions it asks Spotify for: `user-read-playback-state`, `user-modify-playback-state`, `user-top-read`, `playlist-read-private`, `user-library-read` and `user-library-modify`.

auxcord has no dependencies to install and uses no AI: not Claude, not anything else.

## Privacy

auxcord has no server and no tracking. It talks only to Spotify, and never sends anything to Claude or any other AI.

- **Your Spotify login** is kept in the macOS Keychain, or on Linux in the system keyring if `secret-tool` is installed. Anywhere else, Windows included, it is in an unencrypted file in your user folder, and the settings say so. Other programs under your user account, and other mods, may be able to reach it either way.
- **Quick start** has no login. It asks the Spotify app on your Mac what is playing, and Spotify's public link preview for the name and cover of links you paste.
- **What the full version reads from Spotify:** what is playing, your devices, your most-played tracks and artists, and your playlists. This stays in memory for the session.
- **Networks** are recognized by a short salted hash of the router's hardware address, kept on your computer. It is too short to point to one router.
- **Disconnect** (or **Start over**) in the settings removes the login and everything auxcord saved. You can also remove access in your [Spotify account](https://www.spotify.com/account/apps/). Disconnect before you uninstall.

## Troubleshooting

| Problem | Try |
| --- | --- |
| The question never shows | Type `/dj home` on your home network, or set **Offer music** to Everywhere. It also waits while music plays and for the hours you set. |
| "No device" or nothing plays | Open Spotify on a computer or phone first. Playing from apps needs Spotify Premium. |
| auxcord says Spotify is busy | Spotify limits how often apps may ask. auxcord waits the time Spotify gives and tries again. |
| A song you asked for starts later | Your queue still holds songs. Spotify plays those first, and apps cannot empty it. |
| The wrong artist plays | Type the artist's name exactly as Spotify spells it. |

## Tested on

The automated tests run against a made-up Spotify. The full version has not been tried with a real account yet, and Linux and Windows have not been tried at all. Reports are welcome.

## Develop

```
claude --plugin-dir .
claude plugin validate .
claude plugin test .
```

The tests use a made-up Spotify and need no account.

## License

[MIT](LICENSE). auxcord is an independent project. It is not made, endorsed or sponsored by Spotify or Anthropic. Spotify is a trademark of Spotify AB.
