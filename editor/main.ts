// The Git Graph tab. Orca opens it on the sentinel file, which names the workspace to show; the
// worker runs git and this frame lays the history out and draws it.

import type { Commit, Ref } from '../src/core/gitlog'
import { layoutGraph } from '../src/core/layout'
import type { CommitResult, Head, HistoryResult } from '../src/protocol'
import { labelsByHash } from '../src/view/labels'
import { decodeSentinel } from '../src/view/sentinel'
import { detailsContent, type DetailsActions } from './details'
import { renderRows } from './render'
import { STYLE } from './style'

const PAGE_SIZE = 300
const REQUEST_TIMEOUT_MS = 60_000
/** How long one repo.wait holds before the view asks again; below the worker's cap. */
const WAIT_MS = 100_000
const RETRY_UNAVAILABLE_MS = 30_000
const MAX_BACKOFF_MS = 60_000

interface Loaded {
  readonly repoPath: string
  readonly head: Head
  readonly refs: readonly Ref[]
  readonly commits: readonly Commit[]
  /** Commits the worker has returned so far: the next page's `skip`. */
  readonly fetched: number
  readonly hasMore: boolean
}

let workspaceId: string | null = null
let loaded: Loaded | null = null
let selected: string | null = null
let busy = false
let pendingReset = false
/** Commits never change, so details stay valid for as long as the tab is open. */
const detailsCache = new Map<string, CommitResult | 'loading'>()

const style = document.createElement('style')
style.textContent = STYLE
document.head.append(style)

const toolbar = document.createElement('header')
const title = document.createElement('span')
title.className = 'repo'
const refresh = document.createElement('button')
refresh.textContent = 'Refresh'
refresh.title = 'Refresh (Mod+R)'
toolbar.append(title, refresh)

const status = document.createElement('p')
status.className = 'status'

const table = document.createElement('table')
const head = table.createTHead().insertRow()
for (const name of ['Graph', 'Description', 'Date', 'Author', 'Commit']) {
  const th = document.createElement('th')
  th.textContent = name
  head.append(th)
}
const body = table.createTBody()

const more = document.createElement('button')
more.className = 'more'
more.textContent = 'Load more commits'
more.hidden = true

const scroller = document.createElement('main')
scroller.append(table, more)
document.body.append(toolbar, status, scroller)

const dateFormat = new Intl.DateTimeFormat(orca.locale, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
})
const formatDate = (seconds: number): string => dateFormat.format(new Date(seconds * 1000))

function showStatus(text: string): void {
  status.textContent = text
  status.hidden = text === ''
}

function render(): void {
  if (!loaded) return
  title.textContent = `${loaded.repoPath}${loaded.head.branch ? ` · ${loaded.head.branch}` : ''}`
  renderRows(body, {
    commits: loaded.commits,
    graph: layoutGraph(loaded.commits),
    labels: labelsByHash(loaded.refs, loaded.head),
    headHash: loaded.head.hash,
    selected,
    formatDate,
    details: (hash) => detailsContent(detailsCache.get(hash) ?? 'loading', detailsActions)
  })
  more.hidden = !loaded.hasMore
}

async function fetchDetails(hash: string): Promise<void> {
  if (workspaceId === null || detailsCache.has(hash)) return
  detailsCache.set(hash, 'loading')
  try {
    const result = await orca.plugin.request(
      'commit.details',
      { workspaceId, hash },
      { timeoutMs: REQUEST_TIMEOUT_MS }
    )
    detailsCache.set(hash, result)
  } catch (error) {
    // Not cached as a result, so selecting the commit again retries.
    detailsCache.delete(hash)
    showStatus(`Could not load commit details: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (selected === hash) render()
}

function select(hash: string | null): void {
  selected = hash
  render()
  if (hash === null) return
  body.querySelector(`tr.commit[data-hash="${hash}"]`)?.scrollIntoView({ block: 'nearest' })
  void fetchDetails(hash)
}

/** Moves the selection one commit up or down. */
function step(offset: -1 | 1): void {
  if (!loaded || loaded.commits.length === 0) return
  const index = loaded.commits.findIndex((c) => c.hash === selected)
  const next = index === -1 ? 0 : Math.min(Math.max(index + offset, 0), loaded.commits.length - 1)
  select(loaded.commits[next]?.hash ?? null)
}

async function openFile(path: string): Promise<void> {
  if (workspaceId === null) return
  try {
    const result = await orca.plugin.request('file.open', { workspaceId, path })
    showStatus(result.kind === 'unavailable' ? result.reason : '')
  } catch (error) {
    showStatus(`Could not open ${path}: ${error instanceof Error ? error.message : String(error)}`)
  }
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/** Keeps one repo.wait open while the tab lives, and reloads whenever the refs move. */
async function watchForChanges(id: string): Promise<void> {
  let failures = 0
  for (;;) {
    try {
      const result = await orca.plugin.request(
        'repo.wait',
        { workspaceId: id, timeoutMs: WAIT_MS },
        { timeoutMs: WAIT_MS + 15_000 }
      )
      failures = 0
      if (result.kind === 'changed') await load('reset')
      else if (result.kind === 'unavailable') await sleep(RETRY_UNAVAILABLE_MS)
    } catch {
      // The worker restarted or the request timed out: back off, then watch again.
      failures += 1
      await sleep(Math.min(MAX_BACKOFF_MS, 1000 * 2 ** failures))
    }
  }
}

const detailsActions: DetailsActions = {
  openFile: (path) => void openFile(path),
  selectCommit: (hash) => {
    if (loaded?.commits.some((c) => c.hash === hash)) select(hash)
    else showStatus(`${hash.slice(0, 8)} is not loaded yet; load more commits to reach it.`)
  },
  formatDate
}

const snapshot = (refs: readonly Ref[], h: Head): string => JSON.stringify([h, refs])

async function request(skip: number): Promise<HistoryResult> {
  if (workspaceId === null) throw new Error('no workspace')
  return orca.plugin.request(
    'history.load',
    { workspaceId, skip, limit: PAGE_SIZE },
    { timeoutMs: REQUEST_TIMEOUT_MS }
  )
}

async function load(mode: 'reset' | 'more'): Promise<void> {
  if (workspaceId === null) return
  if (busy) {
    // A refresh asked for mid-load runs as soon as this load ends; "more" can wait for a click.
    if (mode === 'reset') pendingReset = true
    return
  }
  busy = true
  refresh.disabled = true
  more.disabled = true
  let restart = false
  try {
    const previous = mode === 'more' ? loaded : null
    const result = await request(previous?.fetched ?? 0)
    if (result.kind === 'unavailable') {
      showStatus(result.reason)
      return
    }
    showStatus('')
    // The refs moved between pages, so the next page no longer lines up: start over.
    if (previous && snapshot(previous.refs, previous.head) !== snapshot(result.refs, result.head)) {
      restart = true
      return
    }
    // Pages come from one pinned set of refs, so they should never overlap; if they ever did, a
    // repeated commit would open a second lane, so drop repeats.
    const seen = new Set(previous?.commits.map((c) => c.hash))
    const fresh = result.commits.filter((c) => !seen.has(c.hash))
    loaded = {
      repoPath: result.repoPath,
      head: result.head,
      refs: result.refs,
      commits: [...(previous?.commits ?? []), ...fresh],
      fetched: (previous?.fetched ?? 0) + result.commits.length,
      hasMore: result.hasMore
    }
    render()
  } catch (error) {
    showStatus(`Could not load the history: ${error instanceof Error ? error.message : String(error)}`)
  } finally {
    busy = false
    refresh.disabled = false
    more.disabled = false
    if (restart || pendingReset) {
      pendingReset = false
      void load('reset')
    }
  }
}

refresh.addEventListener('click', () => void load('reset'))
more.addEventListener('click', () => void load('more'))
body.addEventListener('click', (event) => {
  // Clicks inside the details row belong to its own links and buttons.
  const row = (event.target as Element).closest('tr.commit')
  const hash = row instanceof HTMLElement ? row.dataset['hash'] : undefined
  if (!hash) return
  select(selected === hash ? null : hash)
})
document.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'r') {
    event.preventDefault()
    void load('reset')
  } else if (event.key === 'Escape' && selected !== null) {
    select(null)
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    step(event.key === 'ArrowDown' ? 1 : -1)
  }
})

const document_ = await orca.document?.get()
workspaceId =
  document_?.content.kind === 'text' ? decodeSentinel(document_.content.text) : null
if (workspaceId === null) {
  showStatus('This file was not written by Lanes. Open Git Graph with Mod+Alt+G or the command palette.')
} else {
  showStatus('Loading…')
  await load('reset')
  void watchForChanges(workspaceId)
}
