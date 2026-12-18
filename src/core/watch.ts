// Waits until a repository's refs move: a commit, a checkout, a fetch, a new or deleted branch
// or tag. Watches the repository's git folders instead of polling git.

import { type FSWatcher, watch } from 'node:fs'
import { runGit } from './git'

export type WaitOutcome = 'changed' | 'timeout' | 'aborted'

export interface WaitOptions {
  readonly timeoutMs: number
  /** Quiet time after the last change before answering, so one git command answers once. */
  readonly debounceMs?: number
  readonly signal?: AbortSignal
}

/** True for a path, relative to a git folder, whose change can move the graph. */
export function isRefChange(name: string | null): boolean {
  if (name === null || name.endsWith('.lock')) return false
  const normalized = name.split('\\').join('/')
  if (normalized === 'HEAD' || normalized === 'packed-refs') return true
  if (normalized === 'refs' || normalized.startsWith('refs/')) return true
  // A linked worktree's HEAD lives in <common>/worktrees/<name>/HEAD.
  return /^worktrees\/[^/]+\/HEAD$/.test(normalized)
}

async function gitFolders(path: string, signal?: AbortSignal): Promise<string[]> {
  const out = await runGit(
    path,
    ['rev-parse', '--path-format=absolute', '--git-dir', '--git-common-dir'],
    { signal }
  )
  return [...new Set(out.split('\n').filter((line) => line !== ''))]
}

export async function waitForRefChange(path: string, options: WaitOptions): Promise<WaitOutcome> {
  const { timeoutMs, debounceMs = 300, signal } = options
  if (signal?.aborted) return 'aborted'
  let folders: string[]
  try {
    folders = await gitFolders(path, signal)
  } catch (error) {
    if (signal?.aborted) return 'aborted'
    throw error
  }
  if (signal?.aborted) return 'aborted'
  return new Promise<WaitOutcome>((resolve, reject) => {
    const watchers: FSWatcher[] = []
    let debounce: ReturnType<typeof setTimeout> | undefined
    const finish = (outcome: WaitOutcome): void => {
      clearTimeout(timer)
      clearTimeout(debounce)
      signal?.removeEventListener('abort', onAbort)
      for (const w of watchers) w.close()
      resolve(outcome)
    }
    const onAbort = (): void => finish('aborted')
    const timer = setTimeout(() => finish('timeout'), timeoutMs)
    signal?.addEventListener('abort', onAbort, { once: true })
    try {
      for (const folder of folders) {
        const watcher = watch(folder, { recursive: true }, (_event, name) => {
          if (!isRefChange(typeof name === 'string' ? name : null)) return
          clearTimeout(debounce)
          debounce = setTimeout(() => finish('changed'), debounceMs)
        })
        // A watcher error (the folder vanished) ends the wait; the view simply reloads.
        watcher.on('error', () => finish('changed'))
        watchers.push(watcher)
      }
    } catch (error) {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      for (const w of watchers) w.close()
      reject(error)
    }
  })
}
