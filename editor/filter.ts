// The toolbar's branch picker and Show Remote Branches switch. Branch names are untrusted text,
// so they only ever go in textContent and value.

import type { Ref } from '../src/core/gitlog'

export interface FilterState {
  /** Chosen branch names; null shows every branch. */
  readonly branches: readonly string[] | null
  readonly remotes: boolean
}

export const SHOW_ALL: FilterState = { branches: null, remotes: true }

export interface BranchFilterControl {
  readonly element: HTMLElement
  /** Refreshes the list of branches the picker offers. */
  setRefs(refs: readonly Ref[]): void
  /** True while the dropdown is open (it handles Escape itself then). */
  isOpen(): boolean
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

export function summary(state: FilterState): string {
  if (state.branches === null) return 'Show All'
  if (state.branches.length === 0) return 'None'
  const [first = '', second = ''] = state.branches
  if (state.branches.length === 1) return first
  if (state.branches.length === 2) return `${first}, ${second}`
  return `${first} +${state.branches.length - 1}`
}

/** The new filter after ticking or unticking `name`, starting from a "show all" state if need be. */
export function toggled(state: FilterState, name: string, on: boolean): FilterState {
  const current = state.branches ?? []
  const branches = on ? [...current.filter((b) => b !== name), name] : current.filter((b) => b !== name)
  return { ...state, branches: branches.length === 0 ? null : branches }
}

export function createBranchFilter(
  initial: FilterState,
  onChange: (state: FilterState) => void
): BranchFilterControl {
  let state = initial
  let refs: readonly Ref[] = []

  const element = el('div', 'branch-filter')
  const label = el('span', 'filter-label', 'Branches:')
  const button = el('button', 'filter-button')
  const popover = el('div', 'filter-popover')
  popover.hidden = true
  const search = el('input', 'filter-search')
  search.type = 'search'
  search.placeholder = 'Filter branches'
  const list = el('div', 'filter-list')
  popover.append(search, list)

  const remotesBox = el('input')
  remotesBox.type = 'checkbox'
  remotesBox.checked = state.remotes
  const remotesLabel = el('label', 'filter-remotes')
  remotesLabel.append(remotesBox, ' Show Remote Branches')

  element.append(label, button, popover, remotesLabel)

  const change = (next: FilterState): void => {
    state = next
    renderButton()
    renderList()
    onChange(state)
  }

  function renderButton(): void {
    button.textContent = `${summary(state)} ▾`
    button.title = state.branches === null ? 'Showing every branch' : state.branches.join('\n')
  }

  function option(name: string, checked: boolean, onToggle: (on: boolean) => void): HTMLElement {
    const row = el('label', 'filter-option')
    const box = el('input')
    box.type = 'checkbox'
    box.checked = checked
    box.addEventListener('change', () => onToggle(box.checked))
    row.append(box, el('span', 'filter-name', name))
    return row
  }

  function renderList(): void {
    const query = search.value.trim().toLowerCase()
    const matches = (name: string): boolean => query === '' || name.toLowerCase().includes(query)
    const names = (kind: Ref['kind']): string[] =>
      [...new Set(refs.filter((r) => r.kind === kind).map((r) => r.name))].filter(matches).sort()
    const chosen = new Set(state.branches ?? [])
    const groups: [string, string[]][] = [['Local', names('branch')]]
    if (state.remotes) groups.push(['Remote', names('remote')])
    const rows: HTMLElement[] = [
      option('Show All', state.branches === null, (on) => change({ ...state, branches: on ? null : [] }))
    ]
    for (const [title, group] of groups) {
      if (group.length === 0) continue
      rows.push(el('div', 'filter-group', title))
      for (const name of group) {
        rows.push(option(name, chosen.has(name), (on) => change(toggled(state, name, on))))
      }
    }
    if (rows.length === 1 && query !== '') rows.push(el('div', 'filter-empty', 'No branch matches.'))
    list.replaceChildren(...rows)
  }

  const close = (): void => {
    popover.hidden = true
  }

  button.addEventListener('click', () => {
    popover.hidden = !popover.hidden
    if (!popover.hidden) {
      renderList()
      search.focus()
      search.select()
    }
  })
  search.addEventListener('input', renderList)
  popover.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      close()
      button.focus()
    }
  })
  document.addEventListener('click', (event) => {
    if (!element.contains(event.target as Node)) close()
  })
  remotesBox.addEventListener('change', () => {
    const remotes = remotesBox.checked
    // Hiding remotes also drops any remote branch that was chosen.
    const remoteNames = new Set(refs.filter((r) => r.kind === 'remote').map((r) => r.name))
    const kept = state.branches?.filter((b) => remotes || !remoteNames.has(b)) ?? null
    change({ remotes, branches: kept !== null && kept.length === 0 ? null : kept })
  })

  renderButton()
  return {
    element,
    setRefs(next) {
      refs = next
      if (!popover.hidden) renderList()
    },
    isOpen: () => !popover.hidden
  }
}
