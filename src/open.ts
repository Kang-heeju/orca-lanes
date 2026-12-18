// The `lanes.open` command: writes the sentinel file into the focused workspace, makes git
// ignore it, and opens it as a Git Graph tab.

import { constants } from 'node:fs'
import { appendFile, lstat, mkdir, open, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'
import { GitError, runGit } from './core/git'
import { SENTINEL_DIR, SENTINEL_NAME, encodeSentinel, excludeAddition } from './view/sentinel'
import { locateWorkspace } from './workspace'

const SENTINEL_RELATIVE_PATH = `${SENTINEL_DIR}/${SENTINEL_NAME}`

/** A reason to stop that is meant for the person, as is. */
class Refusal extends Error {}

const isNotFound = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'ENOENT'

async function commonGitDir(path: string): Promise<string> {
  try {
    return (await runGit(path, ['rev-parse', '--path-format=absolute', '--git-common-dir'])).trim()
  } catch (error) {
    if (error instanceof GitError && /not a git repository/i.test(error.stderr)) {
      throw new Refusal('This workspace is not a Git repository.')
    }
    throw error
  }
}

async function refuseIfTracked(path: string): Promise<void> {
  const tracked = await runGit(path, ['ls-files', '--', SENTINEL_DIR])
  if (tracked.trim() !== '') {
    throw new Refusal(
      `${SENTINEL_DIR}/ is tracked by git in this repository, so Lanes will not write into it.`
    )
  }
}

async function hideFromGit(gitDir: string): Promise<void> {
  const infoDir = join(gitDir, 'info')
  const excludePath = join(infoDir, 'exclude')
  const current = await readFile(excludePath, 'utf8').catch((error: unknown) => {
    if (isNotFound(error)) return ''
    throw error
  })
  const addition = excludeAddition(current)
  if (addition === null) return
  await mkdir(infoDir, { recursive: true })
  // Append rather than rewrite, so nothing already in the file can be lost.
  await appendFile(excludePath, addition)
}

async function writeSentinel(path: string, workspaceId: string): Promise<void> {
  const dir = join(path, SENTINEL_DIR)
  await mkdir(dir, { recursive: true })
  const stat = await lstat(dir)
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    throw new Refusal(`${SENTINEL_DIR} is not a plain folder; remove it and try again.`)
  }
  // O_NOFOLLOW: refuse to write through a link put in place of the file.
  const flags = constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | constants.O_NOFOLLOW
  const handle = await open(join(dir, SENTINEL_NAME), flags, 0o600)
  try {
    await handle.writeFile(encodeSentinel({ workspaceId }))
  } finally {
    await handle.close()
  }
}

/** Opens the graph; resolves with a message for the person when it cannot. */
export async function openGraph(orca: OrcaWorkerApi): Promise<string | undefined> {
  const located = await locateWorkspace(orca)
  if (!located.ok) return located.reason
  const { id, path } = located.workspace
  try {
    const gitDir = await commonGitDir(path)
    await refuseIfTracked(path)
    await hideFromGit(gitDir)
    await writeSentinel(path, id)
    // Orca takes a path relative to the workspace, with forward slashes.
    await orca.host.call('editor.open', { workspaceId: id, path: SENTINEL_RELATIVE_PATH })
    return undefined
  } catch (error) {
    if (error instanceof Refusal) return error.message
    const message = error instanceof Error ? error.message : String(error)
    orca.log(`lanes.open failed in ${path}: ${message}`)
    return `Could not open Git Graph: ${message}`
  }
}
