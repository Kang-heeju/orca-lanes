// Find in the loaded history: which commits match, and the find bar that drives it. Commit
// text is untrusted, so it only ever goes in textContent.

import type { Commit } from '../src/core/gitlog'
import type { Label } from '../src/view/labels'

export interface FindOptions {
  readonly caseSensitive: boolean
  readonly regex: boolean
}

export interface FindResult {
  /** Indexes into the commit list, in order. */
  readonly matches: readonly number[]
  /** Why a regular expression could not be used. */
  readonly error?: string
}

function matcher(query: string, options: FindOptions): ((text: string) => boolean) | string {
  if (options.regex) {
    try {
      const pattern = new RegExp(query, options.caseSensitive ? 'u' : 'iu')
      return (text) => pattern.test(text)
    } catch (error) {
      return error instanceof Error ? error.message : 'Invalid regular expression'
    }
  }
  const needle = options.caseSensitive ? query : query.toLowerCase()
  return (text) => (options.caseSensitive ? text : text.toLowerCase()).includes(needle)
}

export function findMatches(
  commits: readonly Commit[],
  labels: ReadonlyMap<string, readonly Label[]>,
  query: string,
  options: FindOptions
): FindResult {
  if (query === '') return { matches: [] }
  const test = matcher(query, options)
  if (typeof test === 'string') return { matches: [], error: test }
  const hashQuery = query.toLowerCase()
  const matches = commits.flatMap((c, i) => {
    const fields = [c.subject, c.author, c.email, ...(labels.get(c.hash) ?? []).map((l) => l.name)]
    const hit = fields.some(test) || (!options.regex && c.hash.startsWith(hashQuery))
    return hit ? [i] : []
  })
  return { matches }
}

/** The match to move to from `current`, one step forward or back, wrapping around. */
export function nextIndex(count: number, current: number | null, direction: 1 | -1): number | null {
  if (count === 0) return null
  if (current === null) return direction === 1 ? 0 : count - 1
  return (current + direction + count) % count
}

export interface FindBar {
  readonly element: HTMLElement
  open(): void
  close(): void
  isOpen(): boolean
  /** Runs the search again over new data, keeping the query. */
  refresh(): void
}

export interface FindSource {
  readonly commits: () => readonly Commit[]
  readonly labels: () => ReadonlyMap<string, readonly Label[]>
  /** Marks the matching commits; `current` is the one to scroll to. */
  readonly highlight: (hashes: readonly string[], current: string | null) => void
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function toggle(text: string, title: string, onChange: () => void): HTMLButtonElement {
  const button = el('button', 'find-toggle', text)
  button.title = title
  button.setAttribute('aria-pressed', 'false')
  button.addEventListener('click', () => {
    button.setAttribute('aria-pressed', button.getAttribute('aria-pressed') === 'true' ? 'false' : 'true')
    onChange()
  })
  return button
}

export function createFindBar(source: FindSource): FindBar {
  const element = el('div', 'find-bar')
  element.hidden = true
  const input = el('input', 'find-input')
  input.type = 'text'
  input.placeholder = 'Find commits'
  input.setAttribute('aria-label', 'Find commits')
  const count = el('span', 'find-count')
  const caseButton = toggle('Aa', 'Match case', () => search(true))
  const regexButton = toggle('.*', 'Use regular expression', () => search(true))
  const previous = el('button', 'find-step', '↑')
  previous.title = 'Previous match (Shift+Enter)'
  const next = el('button', 'find-step', '↓')
  next.title = 'Next match (Enter)'
  const closeButton = el('button', 'find-close', '×')
  closeButton.title = 'Close (Escape)'
  element.append(input, count, caseButton, regexButton, previous, next, closeButton)

  let result: FindResult = { matches: [] }
  let current: number | null = null
  const pressed = (b: HTMLButtonElement): boolean => b.getAttribute('aria-pressed') === 'true'

  function show(): void {
    const commits = source.commits()
    const hashes = result.matches.map((i) => commits[i]?.hash ?? '')
    const currentHash = current === null ? null : (hashes[current] ?? null)
    source.highlight(hashes, currentHash)
    if (result.error) count.textContent = 'Invalid pattern'
    else if (input.value === '') count.textContent = ''
    else count.textContent = result.matches.length === 0 ? 'No results' : `${(current ?? 0) + 1} / ${result.matches.length}`
    count.title = result.error ?? ''
    element.classList.toggle('find-error', Boolean(result.error) || (input.value !== '' && result.matches.length === 0))
  }

  /** `restart` goes back to the first match; otherwise the current match is kept if it still exists. */
  function search(restart: boolean): void {
    const commits = source.commits()
    const keep = current === null || restart ? null : (commits[result.matches[current] ?? -1]?.hash ?? null)
    result = findMatches(commits, source.labels(), input.value, {
      caseSensitive: pressed(caseButton),
      regex: pressed(regexButton)
    })
    const kept = keep === null ? -1 : result.matches.findIndex((i) => commits[i]?.hash === keep)
    current = result.matches.length === 0 ? null : kept >= 0 ? kept : 0
    show()
  }

  function step(direction: 1 | -1): void {
    current = nextIndex(result.matches.length, current, direction)
    show()
  }

  const close = (): void => {
    element.hidden = true
    source.highlight([], null)
  }

  input.addEventListener('input', () => search(true))
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      step(event.shiftKey ? -1 : 1)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close()
    }
  })
  previous.addEventListener('click', () => step(-1))
  next.addEventListener('click', () => step(1))
  closeButton.addEventListener('click', close)

  return {
    element,
    open() {
      element.hidden = false
      input.focus()
      input.select()
      search(false)
    },
    close,
    isOpen: () => !element.hidden,
    refresh() {
      if (!element.hidden) search(false)
    }
  }
}
