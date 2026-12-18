// The view <-> worker contract, declared once: the view and src/worker.ts both read it.

import type { HistoryPage } from './core/history'

export type { Head } from './core/history'

export type HistoryResult =
  | ({
      readonly kind: 'history'
      readonly workspaceId: string
      readonly repoPath: string
    } & HistoryPage)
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
