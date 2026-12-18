// Reads one page of a repository's history: the refs and HEAD first, then the commits reachable
// from exactly those refs, so every page of one snapshot lines up with the others.

import { runGit } from './git'
import { type Commit, type Ref, logArgs, parseLog, parseRefs, refsArgs, revisionsInput } from './gitlog'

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
  page: { readonly skip: number; readonly limit: number },
  signal?: AbortSignal
): Promise<HistoryPage> {
  const [refsOut, remotesOut, head] = await Promise.all([
    runGit(path, refsArgs(), { signal }),
    runGit(path, ['remote'], { signal }),
    readHead(path, signal)
  ])
  const remotes = remotesOut.split('\n').filter((r) => r !== '')
  const refs = parseRefs(refsOut, remotes)
  const input = revisionsInput(refs, head.hash)
  if (input === '') return { head, refs, commits: [], hasMore: false }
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
    hasMore: commits.length > page.limit
  }
}
