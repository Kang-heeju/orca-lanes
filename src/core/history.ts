// Reads one page of a repository's history: the refs and HEAD first, then the commits reachable
// from exactly those refs, so every page of one snapshot lines up with the others.

import { createHash } from 'node:crypto'
import { runGit } from './git'
import {
  type BranchFilter,
  type Commit,
  type Ref,
  logArgs,
  parseLog,
  parseRefs,
  refsArgs,
  revisionsInput
} from './gitlog'

export interface Head {
  /** Commit HEAD points at; null in a repository with no commits yet. */
  readonly hash: string | null
  /** Checked-out branch; null when HEAD is detached. */
  readonly branch: string | null
}

export interface HistoryPage {
  readonly head: Head
  readonly refs: readonly Ref[]
  readonly commits: readonly Commit[]
  /** True when more commits follow this page. */
  readonly hasMore: boolean
  /** Fingerprint of the refs and HEAD this page was read with (see `readRefsToken`). */
  readonly token: string
}

function tokenOf(refsOutput: string, head: Head): string {
  return createHash('sha256').update(JSON.stringify([refsOutput, head.hash, head.branch])).digest('hex')
}

async function readRefsState(
  path: string,
  signal?: AbortSignal
): Promise<{ refsOut: string; head: Head; token: string }> {
  const [refsOut, head] = await Promise.all([runGit(path, refsArgs(), { signal }), readHead(path, signal)])
  return { refsOut, head, token: tokenOf(refsOut, head) }
}

/** The current fingerprint of the refs and HEAD; it changes whenever the graph would. */
export async function readRefsToken(path: string, signal?: AbortSignal): Promise<string> {
  return (await readRefsState(path, signal)).token
}

export async function readHead(path: string, signal?: AbortSignal): Promise<Head> {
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

export async function readHistory(
  path: string,
  page: { readonly skip: number; readonly limit: number } & BranchFilter,
  signal?: AbortSignal
): Promise<HistoryPage> {
  const [{ refsOut, head, token }, remotesOut] = await Promise.all([
    readRefsState(path, signal),
    runGit(path, ['remote'], { signal })
  ])
  const remotes = remotesOut.split('\n').filter((r) => r !== '')
  const refs = parseRefs(refsOut, remotes)
  const input = revisionsInput(refs, head.hash, { branches: page.branches, remotes: page.remotes })
  if (input === '') return { head, refs, commits: [], hasMore: false, token }
  // One extra commit tells whether another page follows.
  const log = await runGit(path, logArgs({ skip: page.skip, limit: page.limit + 1 }), {
    signal,
    input
  })
  const commits = parseLog(log)
  return {
    head,
    refs,
    commits: commits.slice(0, page.limit),
    hasMore: commits.length > page.limit,
    token
  }
}
