// Waits until a repository's refs move: a commit, a checkout, a fetch, a new or deleted branch
// or tag. Watches only the files that hold refs (never objects/), instead of polling git.

import { existsSync, type FSWatcher, watch } from 'node:fs'
import { join } from 'node:path'
import { runGit } from './git'

export type WaitOutcome = 'changed' | 'timeout' | 'aborted'

export interface WaitOptions {
  readonly timeoutMs: number
  /** Quiet time after the last change before answering, so one git command answers once. */
  readonly debounceMs?: number
  readonly signal?: AbortSignal
  /**
   * Checked once the watchers are armed: true when the refs already differ from what the view
   * shows, so a change made between the view's load and this wait is not missed.
   */
  readonly isStale?: () => Promise<boolean>
}

export interface WatchSpec {
  readonly dir: string
  readonly recursive: boolean
  /** Whether a change to `name` (relative to `dir`) can move the graph. */
  readonly accept: (name: string) => boolean
}

const notLock = (name: string): boolean => !name.endsWith('.lock')

/** What to watch for a worktree whose git folder is `gitDir` in a repository at `commonDir`. */
export function watchSpecs(
  gitDir: string,
  commonDir: string,
  options: { readonly reftable: boolean }
): WatchSpec[] {
  const own: WatchSpec =
    gitDir === commonDir
      ? { dir: gitDir, recursive: false, accept: (n) => n === 'HEAD' || n === 'packed-refs' }
      : { dir: gitDir, recursive: false, accept: (n) => n === 'HEAD' }
  const shared: WatchSpec[] =
    gitDir === commonDir ? [] : [{ dir: commonDir, recursive: false, accept: (n) => n === 'packed-refs' }]
  const refs: WatchSpec = { dir: join(commonDir, 'refs'), recursive: true, accept: notLock }
  const reftable: WatchSpec[] = options.reftable
    ? [{ dir: join(commonDir, 'reftable'), recursive: false, accept: notLock }]
    : []
  return [own, ...shared, refs, ...reftable]
}

async function specsFor(path: string, signal?: AbortSignal): Promise<WatchSpec[]> {
  const out = await runGit(
    path,
    ['rev-parse', '--path-format=absolute', '--git-dir', '--git-common-dir'],
    { signal }
  )
  const [gitDir = '', commonDir = gitDir] = out.split('\n').filter((line) => line !== '')
  return watchSpecs(gitDir, commonDir, { reftable: existsSync(join(commonDir, 'reftable')) }).filter(
    (spec) => existsSync(spec.dir)
  )
}

export async function waitForRefChange(path: string, options: WaitOptions): Promise<WaitOutcome> {
  const { timeoutMs, debounceMs = 300, signal, isStale } = options
  if (signal?.aborted) return 'aborted'
  let specs: WatchSpec[]
  try {
    specs = await specsFor(path, signal)
  } catch (error) {
    if (signal?.aborted) return 'aborted'
    throw error
  }
  if (signal?.aborted) return 'aborted'

  return new Promise<WaitOutcome>((resolve, reject) => {
    const watchers: FSWatcher[] = []
    let debounce: ReturnType<typeof setTimeout> | undefined
    let done = false
    const cleanUp = (): void => {
      done = true
      clearTimeout(timer)
      clearTimeout(debounce)
      signal?.removeEventListener('abort', onAbort)
      for (const w of watchers) w.close()
    }
    const finish = (outcome: WaitOutcome): void => {
      if (done) return
      cleanUp()
      resolve(outcome)
    }
    const fail = (error: unknown): void => {
      if (done) return
      cleanUp()
      reject(error)
    }
    const changed = (): void => {
      clearTimeout(debounce)
      debounce = setTimeout(() => finish('changed'), debounceMs)
    }
    const onAbort = (): void => finish('aborted')
    // A change still settling when time runs out is still a change.
    const timer = setTimeout(() => finish(debounce === undefined ? 'timeout' : 'changed'), timeoutMs)
    signal?.addEventListener('abort', onAbort, { once: true })
    try {
      for (const spec of specs) {
        const watcher = watch(spec.dir, { recursive: spec.recursive }, (_event, name) => {
          const relative = typeof name === 'string' ? name.split('\\').join('/') : null
          if (relative !== null && spec.accept(relative)) changed()
        })
        // A watcher that breaks (an inotify limit, a folder removed) ends the wait with an error,
        // so the view backs off instead of reloading in a tight loop.
        watcher.on('error', fail)
        watchers.push(watcher)
      }
    } catch (error) {
      fail(error)
      return
    }
    isStale?.().then(
      (stale) => {
        if (stale) finish('changed')
      },
      // If the check fails the watchers still work; the view just waits for the next change.
      () => undefined
    )
  })
}
