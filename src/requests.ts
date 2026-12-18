// Handlers for the graph view's commit.details and file.open requests.

import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'
import { readCommitDetails } from './core/commit'
import { isCommitHash } from './core/details'
import { GitError, runGit } from './core/git'
import type { CommitRequest, CommitResult, FileRequest, FileResult } from './protocol'
import { locateWorkspace } from './workspace'

export function invalid(message: string): Error {
  return Object.assign(new Error(message), { code: 'invalid_params' })
}

const describe = (error: unknown): string =>
  error instanceof GitError ? error.stderr.trim() : error instanceof Error ? error.message : String(error)

function checkWorkspaceId(workspaceId: unknown): void {
  if (typeof workspaceId !== 'string' || workspaceId === '') throw invalid('invalid workspaceId')
}

/** A repository-relative path that stays inside the repository. */
function isSafeRelativePath(path: unknown): path is string {
  if (typeof path !== 'string' || path === '' || path.startsWith('/') || path.includes('\\')) {
    return false
  }
  return path.split('/').every((part) => part !== '..' && part !== '' && part !== '.')
}

export async function commitDetails(
  orca: OrcaWorkerApi,
  input: CommitRequest,
  signal: AbortSignal
): Promise<CommitResult> {
  checkWorkspaceId(input.workspaceId)
  if (typeof input.hash !== 'string' || !isCommitHash(input.hash)) throw invalid('invalid hash')
  const located = await locateWorkspace(orca, input.workspaceId)
  if (!located.ok) return { kind: 'unavailable', reason: located.reason }
  try {
    return { kind: 'details', details: await readCommitDetails(located.workspace.path, input.hash, signal) }
  } catch (error) {
    orca.log(`commit.details failed for ${input.hash}: ${describe(error)}`)
    return { kind: 'unavailable', reason: `Could not read commit ${input.hash.slice(0, 8)}: ${describe(error)}` }
  }
}

export async function openFile(orca: OrcaWorkerApi, input: FileRequest): Promise<FileResult> {
  checkWorkspaceId(input.workspaceId)
  if (!isSafeRelativePath(input.path)) throw invalid('invalid path')
  const located = await locateWorkspace(orca, input.workspaceId)
  if (!located.ok) return { kind: 'unavailable', reason: located.reason }
  const { id, path: workspacePath } = located.workspace
  try {
    // git prints paths from the repository root; Orca wants them from the workspace folder.
    const prefix = (await runGit(workspacePath, ['rev-parse', '--show-prefix'])).trim()
    if (!input.path.startsWith(prefix)) {
      return { kind: 'unavailable', reason: `${input.path} is outside this workspace's folder.` }
    }
    const relative = input.path.slice(prefix.length)
    const exists = await stat(join(workspacePath, relative)).then(
      (s) => s.isFile(),
      () => false
    )
    if (!exists) {
      return { kind: 'unavailable', reason: `${input.path} does not exist in the working tree now.` }
    }
    await orca.host.call('editor.open', { workspaceId: id, path: relative })
    return { kind: 'opened' }
  } catch (error) {
    orca.log(`file.open failed for ${input.path}: ${describe(error)}`)
    return { kind: 'unavailable', reason: `Could not open ${input.path}: ${describe(error)}` }
  }
}
