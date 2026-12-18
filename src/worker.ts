// The plugin's worker: answers the graph view's requests by running git in its workspace, and
// runs the command that opens the view.

import type { OrcaWorkerApi } from 'orca/worker'
import { GitError, runGit } from './core/git'
import { logArgs, parseLog, parseRefs, refsArgs } from './core/gitlog'
import { openGraph } from './open'
import { MAX_PAGE, type Head, type HistoryRequest, type HistoryResult } from './protocol'
import { locateWorkspace } from './workspace'

function invalid(message: string): Error {
  return Object.assign(new Error(message), { code: 'invalid_params' })
}

function checkRequest(input: HistoryRequest): void {
  const { skip, limit, workspaceId } = input
  const whole = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n)
  if (!whole(skip) || skip < 0 || !whole(limit) || limit < 1 || limit > MAX_PAGE) {
    throw invalid(`invalid page: skip must be a whole number >= 0 and limit 1..${MAX_PAGE}`)
  }
  if (workspaceId !== undefined && (typeof workspaceId !== 'string' || workspaceId === '')) {
    throw invalid('invalid workspaceId')
  }
}

async function readHead(path: string, signal: AbortSignal): Promise<Head> {
  const read = (args: string[]): Promise<string | null> =>
    runGit(path, args, { signal }).then(
      (out) => out.trim() || null,
      // Both commands exit non-zero by design: no commits yet, or a detached HEAD.
      () => null
    )
  const [hash, branch] = await Promise.all([
    read(['rev-parse', '--verify', '-q', 'HEAD']),
    read(['symbolic-ref', '--short', '-q', 'HEAD'])
  ])
  return { hash, branch }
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
    // One extra commit tells whether another page follows.
    const [log, refs, head] = await Promise.all([
      runGit(path, logArgs({ skip: input.skip, limit: input.limit + 1 }), { signal }),
      runGit(path, refsArgs(), { signal }),
      readHead(path, signal)
    ])
    const commits = parseLog(log)
    return {
      kind: 'history',
      workspaceId: id,
      repoPath: path,
      head,
      refs: parseRefs(refs),
      commits: commits.slice(0, input.limit),
      hasMore: commits.length > input.limit
    }
  } catch (error) {
    if (!(error instanceof GitError)) throw error
    orca.log(error.message)
    return {
      kind: 'unavailable',
      reason: `Could not read this repository's history: ${error.stderr.trim()}`
    }
  }
}

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('history.load', (input, { signal }) => loadHistory(orca, input, signal))
  orca.commands.register('lanes.open', () => openGraph(orca))
}
