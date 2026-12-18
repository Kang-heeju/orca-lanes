// The view <-> worker contract, declared once: the view and src/worker.ts both read it.

import type { Commit, Ref } from './core/gitlog'

export interface Head {
  /** Commit HEAD points at; null in a repository with no commits yet. */
  readonly hash: string | null
  /** Checked-out branch; null when HEAD is detached. */
  readonly branch: string | null
}

export type HistoryResult =
  | {
      readonly kind: 'history'
      readonly workspaceId: string
      readonly repoPath: string
      readonly head: Head
      readonly refs: readonly Ref[]
      readonly commits: readonly Commit[]
      /** True when more commits follow this page. */
      readonly hasMore: boolean
    }
  | { readonly kind: 'unavailable'; readonly reason: string }

export const MAX_PAGE = 1000

export interface HistoryRequest {
  /** The workspace to read; the focused one when left out. */
  readonly workspaceId?: string
  readonly skip: number
  readonly limit: number
}

declare module 'orca' {
  interface PluginRequests {
    /** One page of a workspace's history, newest first, in topological order. */
    'history.load': { input: HistoryRequest; output: HistoryResult }
  }
}
