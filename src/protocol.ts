// The view <-> worker contract, declared once: the view and src/worker.ts both read it.

import type { CommitDetails } from './core/details'
import type { HistoryPage } from './core/history'

export type { Head } from './core/history'
export type { ChangedFile, CommitDetails } from './core/details'

export type Unavailable = { readonly kind: 'unavailable'; readonly reason: string }

export type HistoryResult =
  | ({
      readonly kind: 'history'
      readonly workspaceId: string
      readonly repoPath: string
    } & HistoryPage)
  | Unavailable

export const MAX_PAGE = 1000

export interface HistoryRequest {
  /** The workspace to read; the focused one when left out. */
  readonly workspaceId?: string
  readonly skip: number
  readonly limit: number
  /** Branch names to show, local or remote; every branch when left out. */
  readonly branches?: readonly string[]
  /** Whether to include remote branches when showing every branch; defaults to true. */
  readonly remotes?: boolean
}

export const MAX_FILTER_BRANCHES = 1000

export interface CommitRequest {
  readonly workspaceId: string
  readonly hash: string
}

export type CommitResult = { readonly kind: 'details'; readonly details: CommitDetails } | Unavailable

export interface FileRequest {
  readonly workspaceId: string
  /** Path relative to the repository root, as git prints it. */
  readonly path: string
}

export type FileResult = { readonly kind: 'opened' } | Unavailable

/** The longest a repo.wait may hold; Orca cancels a request after 120 s. */
export const MAX_WAIT_MS = 110_000

export interface WaitRequest {
  readonly workspaceId: string
  /** How long to wait for a change, 50 ms to MAX_WAIT_MS. */
  readonly timeoutMs: number
  /** The `token` of the history the view shows; a different one now answers `changed` at once. */
  readonly since?: string
}

export type WaitResult = { readonly kind: 'changed' | 'timeout' } | Unavailable

declare module 'orca' {
  interface PluginRequests {
    /** One page of a workspace's history, newest first, in topological order. */
    'history.load': { input: HistoryRequest; output: HistoryResult }
    /** A commit's people, times, message and changed files. */
    'commit.details': { input: CommitRequest; output: CommitResult }
    /** Opens a file of the workspace in an Orca editor tab. */
    'file.open': { input: FileRequest; output: FileResult }
    /** Answers when the workspace's refs move, or at the timeout; the view then asks again. */
    'repo.wait': { input: WaitRequest; output: WaitResult }
  }
}
