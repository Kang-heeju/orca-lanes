// The Git Graph tab. Orca opens it on the sentinel file, which names the workspace to show; the
// worker runs git and this frame lays the history out and draws it.

import { layoutGraph } from '../src/core/layout'
import type { CommitResult } from '../src/protocol'
import { type Label, labelsByHash } from '../src/view/labels'
import { decodeSentinel } from '../src/view/sentinel'
import { detailsContent, type DetailsActions } from './details'
import { createBranchFilter, type FilterState, SHOW_ALL } from './filter'
import { fetchPages, type Loaded } from './history'
import { createFindBar } from './find'
import { markMatches, renderRows, showSelection } from './render'
import { STYLE } from './style'

const PAGE_SIZE = 300
const REQUEST_TIMEOUT_MS = 60_000
/** How long one repo.wait holds before the view asks again; below the worker's cap. */
const WAIT_MS = 100_000
const RETRY_UNAVAILABLE_MS = 30_000
const MAX_BACKOFF_MS = 60_000
const MAX_RESTARTS = 3

let workspaceId: string | null = null
let loaded: Loaded | null = null
let selected: string | null = null
let filter: FilterState = SHOW_ALL
let labels: ReadonlyMap<string, readonly Label[]> = new Map()
let busy = false
/** A load asked for while another runs; `reset` (a new filter) wins over `refresh`. */
let pending: 'refresh' | 'reset' | null = null
/** Commits never change, so details stay valid while the tab is open; failures are retried. */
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
const branchFilter = createBranchFilter(filter, (next) => {
  filter = next
  void load('reset')
})
const findButton = document.createElement('button')
findButton.textContent = 'Find'
findButton.title = 'Find commits (Mod+F or /)'
toolbar.append(branchFilter.element, title, findButton, refresh)

const status = document.createElement('p')
status.className = 'status'

const table = document.createElement('table')
const headerRow = table.createTHead().insertRow()
for (const name of ['Graph', 'Description', 'Date', 'Author', 'Commit']) {
  const th = document.createElement('th')
  th.textContent = name
  headerRow.append(th)
}
const body = table.createTBody()

const more = document.createElement('button')
more.className = 'more'
more.textContent = 'Load more commits'
more.hidden = true

const scroller = document.createElement('main')
scroller.append(table, more)
const findBar = createFindBar({
  commits: () => loaded?.commits ?? [],
  labels: () => labels,
  highlight: (hashes, current) => markMatches(body, hashes, current)
})
document.body.append(toolbar, findBar.element, status, scroller)

const dateFormat = new Intl.DateTimeFormat(orca.locale, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
})
const formatDate = (seconds: number): string => dateFormat.format(new Date(seconds * 1000))
const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

function showStatus(text: string): void {
  status.textContent = text
  status.hidden = text === ''
}

// ---- selection and details ----

function renderSelection(scroll: boolean): void {
  const details = selected === null ? null : detailsContent(detailsCache.get(selected) ?? 'loading', detailsActions)
  const row = showSelection(body, selected, details)
  if (scroll) row?.scrollIntoView({ block: 'nearest' })
}

async function fetchDetails(hash: string): Promise<void> {
  if (workspaceId === null) return
  const cached = detailsCache.get(hash)
  if (cached === 'loading' || cached?.kind === 'details') return
  detailsCache.set(hash, 'loading')
  try {
    const result = await orca.plugin.request('commit.details', { workspaceId, hash }, { timeoutMs: REQUEST_TIMEOUT_MS })
    detailsCache.set(hash, result)
  } catch (error) {
    detailsCache.set(hash, { kind: 'unavailable', reason: `Could not load commit details: ${messageOf(error)}` })
  }
  if (selected === hash) renderSelection(false)
}

function select(hash: string | null): void {
  selected = hash
  renderSelection(true)
  if (hash !== null) void fetchDetails(hash)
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
    showStatus(`Could not open ${path}: ${messageOf(error)}`)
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

// ---- loading ----

function renderHistory(next: Loaded): void {
  loaded = next
  labels = labelsByHash(filter.remotes ? next.refs : next.refs.filter((r) => r.kind !== 'remote'), next.head)
  title.textContent = `${next.repoPath}${next.head.branch ? ` · ${next.head.branch}` : ''}`
  renderRows(body, {
    commits: next.commits,
    graph: layoutGraph(next.commits),
    labels,
    headHash: next.head.hash,
    formatDate
  })
  more.hidden = !next.hasMore
  branchFilter.setRefs(next.refs)
  if (next.commits.length === 0) showStatus('No commits match the branch filter.')
  // Keep the selection across reloads while its commit is still shown.
  if (selected !== null && !next.commits.some((c) => c.hash === selected)) selected = null
  renderSelection(false)
  findBar.refresh()
}

const requestPage = (id: string, chosen: FilterState) => (skip: number, limit: number) =>
  orca.plugin.request(
    'history.load',
    {
      workspaceId: id,
      skip,
      limit,
      remotes: chosen.remotes,
      ...(chosen.branches === null ? {} : { branches: chosen.branches })
    },
    { timeoutMs: REQUEST_TIMEOUT_MS }
  )

/**
 * `refresh` reads the history again, as far down as was loaded; `reset` reads the first page
 * again (after a filter change); `more` adds one page. A refresh or reset asked for while
 * another load runs happens right after it.
 */
async function load(mode: 'refresh' | 'reset' | 'more'): Promise<void> {
  if (workspaceId === null) return
  if (busy) {
    if (mode === 'reset') pending = 'reset'
    else if (mode === 'refresh' && pending === null) pending = 'refresh'
    return
  }
  busy = true
  refresh.disabled = true
  more.disabled = true
  try {
    const shown = mode === 'reset' ? 0 : (loaded?.fetched ?? 0)
    let target = mode === 'more' ? shown + PAGE_SIZE : Math.max(PAGE_SIZE, shown)
    let base = mode === 'more' ? loaded : null
    const chosen = filter
    for (let attempt = 0; ; attempt += 1) {
      const fetched = await fetchPages(requestPage(workspaceId, chosen), target, base)
      if (fetched.kind === 'unavailable') {
        showStatus(fetched.reason)
        return
      }
      if (fetched.kind === 'loaded') {
        showStatus('')
        renderHistory(fetched.loaded)
        return
      }
      // The refs moved mid-read: read everything again from the top.
      if (attempt + 1 >= MAX_RESTARTS) {
        showStatus('The history keeps changing; press Refresh to try again.')
        return
      }
      base = null
      target = Math.max(target, PAGE_SIZE)
    }
  } catch (error) {
    showStatus(`Could not load the history: ${messageOf(error)}`)
  } finally {
    busy = false
    refresh.disabled = false
    more.disabled = false
    const next = pending
    pending = null
    if (next !== null) void load(next)
  }
}

/** Keeps one repo.wait open while the tab lives, and refreshes whenever the refs move. */
async function watchForChanges(id: string): Promise<void> {
  let failures = 0
  for (;;) {
    try {
      const result = await orca.plugin.request(
        'repo.wait',
        { workspaceId: id, timeoutMs: WAIT_MS, ...(loaded ? { since: loaded.token } : {}) },
        { timeoutMs: WAIT_MS + 15_000 }
      )
      failures = 0
      if (result.kind === 'changed') await load('refresh')
      else if (result.kind === 'unavailable') await sleep(RETRY_UNAVAILABLE_MS)
    } catch {
      // The worker restarted or the request timed out: back off, then watch again.
      failures += 1
      await sleep(Math.min(MAX_BACKOFF_MS, 1000 * 2 ** failures))
    }
  }
}

// ---- input ----

refresh.addEventListener('click', () => void load('refresh'))
findButton.addEventListener('click', () => findBar.open())
more.addEventListener('click', () => void load('more'))
body.addEventListener('click', (event) => {
  // Clicks inside the details row belong to its own links and buttons.
  const row = (event.target as Element).closest('tr.commit')
  const hash = row instanceof HTMLElement ? row.dataset['hash'] : undefined
  if (!hash) return
  select(selected === hash ? null : hash)
})
document.addEventListener('keydown', (event) => {
  const typing = (event.target as Element).closest?.('input, textarea') !== null
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'r') {
    event.preventDefault()
    void load('refresh')
  } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
    event.preventDefault()
    findBar.open()
  } else if (event.key === '/' && !typing && !event.metaKey && !event.ctrlKey) {
    event.preventDefault()
    findBar.open()
  } else if (event.key === 'Escape' && selected !== null && !branchFilter.isOpen()) {
    select(null)
  } else if (
    (event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
    !(event.target as Element).closest?.('.files, .branch-filter, .find-bar')
  ) {
    // The file list and the branch picker keep their own arrow keys.
    event.preventDefault()
    step(event.key === 'ArrowDown' ? 1 : -1)
  }
})

// ---- start ----

const opened = await orca.document?.get()
workspaceId = opened?.content.kind === 'text' ? decodeSentinel(opened.content.text) : null
if (workspaceId === null) {
  showStatus('This file was not written by Lanes. Open Git Graph with Mod+Alt+G or the command palette.')
} else {
  showStatus('Loading…')
  await load('refresh')
  void watchForChanges(workspaceId)
}
