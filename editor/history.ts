// Loads history pages from the worker and joins them into one consistent list.

import type { Commit, Ref } from '../src/core/gitlog'
import { type Head, type HistoryResult, MAX_PAGE } from '../src/protocol'

export interface Loaded {
  readonly repoPath: string
  readonly head: Head
  readonly refs: readonly Ref[]
  readonly commits: readonly Commit[]
  /** Commits the worker has returned so far: the next page's `skip`. */
  readonly fetched: number
  readonly hasMore: boolean
  /** Fingerprint of the refs these pages were read with. */
  readonly token: string
}

export type Fetched =
  | { readonly kind: 'loaded'; readonly loaded: Loaded }
  | { readonly kind: 'unavailable'; readonly reason: string }
  /** The refs moved while pages were being read; start over. */
  | { readonly kind: 'moved' }

export type PageRequest = (skip: number, limit: number) => Promise<HistoryResult>

/**
 * Reads pages after `base` (or from the top) until `target` commits are loaded or the history
 * ends. Every page must come from the same refs as the first.
 */
export async function fetchPages(request: PageRequest, target: number, base: Loaded | null): Promise<Fetched> {
  let current = base
  while (current === null || (current.fetched < target && current.hasMore)) {
    const skip = current?.fetched ?? 0
    const result = await request(skip, Math.min(MAX_PAGE, Math.max(1, target - skip)))
    if (result.kind === 'unavailable') return result
    if (current !== null && current.token !== result.token) return { kind: 'moved' }
    // Pages from one token never overlap; drop repeats anyway, since a repeated commit would
    // open a second lane.
    const seen = new Set(current?.commits.map((c) => c.hash))
    current = {
      repoPath: result.repoPath,
      head: result.head,
      refs: result.refs,
      commits: [...(current?.commits ?? []), ...result.commits.filter((c) => !seen.has(c.hash))],
      fetched: skip + result.commits.length,
      hasMore: result.hasMore,
      token: result.token
    }
  }
  return { kind: 'loaded', loaded: current }
}
