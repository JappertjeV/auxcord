import type { EngineInterface } from 'claude-code'

// Where the Spotify login is kept: the system's own password store where there
// is one. Secrets go in over stdin, never as an argument other programs can list.

export type Login = { clientId: string; access: string; refresh: string; expiresAt: number }

const SERVICE = 'auxcord-claude-mod'
const ACCOUNT = 'spotify-login'
const FALLBACK = 'login'

const encode = (login: Login) => btoa(JSON.stringify(login))
const decode = (text: string): Login | null => {
  try {
    const login = JSON.parse(atob(text.trim())) as Partial<Login>
    return typeof login.clientId === 'string' && typeof login.access === 'string' &&
      typeof login.refresh === 'string' && typeof login.expiresAt === 'number'
      ? (login as Login)
      : null
  } catch {
    return null
  }
}

async function system($: EngineInterface) {
  return (await $.session.machine()).sysname
}

async function tryRun($: EngineInterface, argv: readonly string[], stdin = '') {
  try {
    return await $.process.run(argv, { cwd: $.plugin.root, timeoutMs: 15_000, stdin })
  } catch {
    return null
  }
}

async function readSystem($: EngineInterface): Promise<Login | null> {
  const os = await system($)
  const argv =
    os === 'Darwin'
      ? ['/usr/bin/security', 'find-generic-password', '-s', SERVICE, '-a', ACCOUNT, '-w']
      : os === 'Linux'
        ? ['secret-tool', 'lookup', 'service', SERVICE, 'account', ACCOUNT]
        : null
  if (argv === null) return null
  const ran = await tryRun($, argv)
  return ran?.exitCode === 0 ? decode(ran.stdout) : null
}

export async function readLogin($: EngineInterface): Promise<{ login: Login; isEncrypted: boolean } | null> {
  const kept = await readSystem($)
  if (kept !== null) return { login: kept, isEncrypted: true }
  const plain = await $.store.get(FALLBACK)
  const login = typeof plain === 'string' ? decode(plain) : null
  return login === null ? null : { login, isEncrypted: false }
}

/**
 * Resolves where it went: the system's password store, the mod's own unencrypted
 * file, or nowhere. A login that was encrypted is never moved to the file.
 */
export async function writeLogin($: EngineInterface, login: Login, mayBePlain: boolean): Promise<'system' | 'plain' | 'nowhere'> {
  const os = await system($)
  const text = encode(login)
  if (os === 'Darwin') {
    await tryRun($, ['/usr/bin/security', '-i'], `add-generic-password -U -s ${SERVICE} -a ${ACCOUNT} -w "${text}"\n`)
  } else if (os === 'Linux') {
    await tryRun($, ['secret-tool', 'store', '--label=auxcord', 'service', SERVICE, 'account', ACCOUNT], text)
  }
  // Read back: `security -i` exits 0 on a refused command too.
  const kept = await readSystem($)
  if (kept?.refresh === login.refresh && kept.access === login.access) {
    await $.store.delete(FALLBACK)
    return 'system'
  }
  if (!mayBePlain) return 'nowhere'
  // A stale entry would be read first and win over the new login.
  await deleteSystem($)
  await $.store.set(FALLBACK, text)
  return 'plain'
}

async function deleteSystem($: EngineInterface) {
  const os = await system($)
  if (os === 'Darwin') {
    await tryRun($, ['/usr/bin/security', 'delete-generic-password', '-s', SERVICE, '-a', ACCOUNT])
  } else if (os === 'Linux') {
    await tryRun($, ['secret-tool', 'clear', 'service', SERVICE, 'account', ACCOUNT])
  }
}

/** Resolves whether the login is really gone. */
export async function deleteLogin($: EngineInterface): Promise<boolean> {
  await deleteSystem($)
  await $.store.delete(FALLBACK)
  if ((await system($)) !== 'Darwin') return (await readSystem($)) === null
  // 44 is "not found". A locked keychain answers something else, and then the login may still be there.
  const left = await tryRun($, ['/usr/bin/security', 'find-generic-password', '-s', SERVICE, '-a', ACCOUNT])
  return left?.exitCode === 44
}
