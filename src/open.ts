// The `lanes.open` command: writes the sentinel file into the focused workspace, makes git
// ignore it, and opens it as a Git Graph tab.

import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'
import { GitError, runGit } from './core/git'
import { SENTINEL_DIR, SENTINEL_NAME, encodeSentinel, withExclude } from './view/sentinel'
import { locateWorkspace } from './workspace'

async function isSymlink(path: string): Promise<boolean> {
  try {
    return (await lstat(path)).isSymbolicLink()
  } catch {
    return false
  }
}

async function hideFromGit(repoPath: string): Promise<void> {
  const commonDir = (
    await runGit(repoPath, ['rev-parse', '--path-format=absolute', '--git-common-dir'])
  ).trim()
  const infoDir = join(commonDir, 'info')
  const excludePath = join(infoDir, 'exclude')
  const current = await readFile(excludePath, 'utf8').catch(() => '')
  const next = withExclude(current)
  if (next === null) return
  await mkdir(infoDir, { recursive: true })
  await writeFile(excludePath, next)
}

const SENTINEL_RELATIVE_PATH = `${SENTINEL_DIR}/${SENTINEL_NAME}`

async function writeSentinel(repoPath: string, workspaceId: string): Promise<void> {
  const dir = join(repoPath, SENTINEL_DIR)
  const file = join(dir, SENTINEL_NAME)
  // Never follow a link someone put in place of our folder or file.
  if ((await isSymlink(dir)) || (await isSymlink(file))) {
    throw new Error(`${SENTINEL_DIR} is a symbolic link; remove it and try again.`)
  }
  await mkdir(dir, { recursive: true })
  await writeFile(file, encodeSentinel({ workspaceId }), { mode: 0o600 })
}

/** Opens the graph; resolves with a message for the person when it cannot. */
export async function openGraph(orca: OrcaWorkerApi): Promise<string | undefined> {
  const located = await locateWorkspace(orca)
  if (!located.ok) return located.reason
  const { id, path } = located.workspace
  try {
    await hideFromGit(path)
    await writeSentinel(path, id)
    // Orca takes a path relative to the workspace, with forward slashes.
    await orca.host.call('editor.open', { workspaceId: id, path: SENTINEL_RELATIVE_PATH })
    return undefined
  } catch (error) {
    if (error instanceof GitError) return 'This workspace is not a Git repository.'
    const message = error instanceof Error ? error.message : String(error)
    orca.log(`lanes.open failed: ${message}`)
    return `Could not open Git Graph: ${message}`
  }
}
