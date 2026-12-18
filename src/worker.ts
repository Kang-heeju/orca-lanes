// The plugin's worker: answers the graph view's requests by running git in its workspace, and
// runs the command that opens the view.

import type { OrcaWorkerApi } from 'orca/worker'
import { GitError } from './core/git'
import { readHistory } from './core/history'
import { openGraph } from './open'
import { MAX_FILTER_BRANCHES, MAX_PAGE, type HistoryRequest, type HistoryResult } from './protocol'
import { commitDetails, invalid, openFile, waitForChange } from './requests'
import { locateWorkspace } from './workspace'

function checkRequest(input: HistoryRequest): void {
  const { skip, limit, workspaceId } = input
  const whole = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n)
  if (!whole(skip) || skip < 0 || !whole(limit) || limit < 1 || limit > MAX_PAGE) {
    throw invalid(`invalid page: skip must be a whole number >= 0 and limit 1..${MAX_PAGE}`)
  }
  if (workspaceId !== undefined && (typeof workspaceId !== 'string' || workspaceId === '')) {
    throw invalid('invalid workspaceId')
  }
  const { branches, remotes } = input
  if (
    branches !== undefined &&
    (!Array.isArray(branches) ||
      branches.length > MAX_FILTER_BRANCHES ||
      !branches.every((b) => typeof b === 'string' && b !== '' && b.length <= 1024))
  ) {
    throw invalid(`invalid branches: up to ${MAX_FILTER_BRANCHES} non-empty names`)
  }
  if (remotes !== undefined && typeof remotes !== 'boolean') throw invalid('invalid remotes')
}

async function loadHistory(
  orca: OrcaWorkerApi,
  input: HistoryRequest,
  signal: AbortSignal
): Promise<HistoryResult> {
  checkRequest(input)
  const located = await locateWorkspace(orca, input.workspaceId)
  if (!located.ok) return { kind: 'unavailable', reason: located.reason }
  const { id, path } = located.workspace
  try {
    const page = await readHistory(path, input, signal)
    return { kind: 'history', workspaceId: id, repoPath: path, ...page }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    orca.log(`history.load failed in ${path}: ${message}`)
    const detail = error instanceof GitError ? error.stderr.trim() : message
    return { kind: 'unavailable', reason: `Could not read this repository's history: ${detail}` }
  }
}

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('history.load', (input, { signal }) => loadHistory(orca, input, signal))
  orca.panels.handle('commit.details', (input, { signal }) => commitDetails(orca, input, signal))
  orca.panels.handle('file.open', (input) => openFile(orca, input))
  orca.panels.handle('repo.wait', (input, { signal }) => waitForChange(orca, input, signal))
  orca.commands.register('lanes.open', () => openGraph(orca))
}
