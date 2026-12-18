// The details panel shown under the selected commit. Commit text is untrusted, so it only ever
// goes in textContent.

import type { ChangedFile, CommitDetails, CommitResult } from '../src/protocol'

export interface DetailsActions {
  readonly openFile: (path: string) => void
  readonly selectCommit: (hash: string) => void
  readonly formatDate: (seconds: number) => string
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function field(label: string, ...values: (string | Node)[]): HTMLElement {
  const row = el('div', 'field')
  row.append(el('span', 'field-label', label), ...values)
  return row
}

function infoColumn(d: CommitDetails, actions: DetailsActions): HTMLElement {
  const column = el('div', 'details-info')
  const parents = d.parents.flatMap((hash, i) => {
    const link = el('button', 'link hash', hash.slice(0, 8))
    link.title = hash
    link.addEventListener('click', () => actions.selectCommit(hash))
    return i === 0 ? [link] : [', ', link]
  })
  const person = (p: CommitDetails['author']): string => `${p.name} <${p.email}>`
  column.append(
    field('Commit', el('span', 'hash', d.hash)),
    field('Parents', ...(parents.length > 0 ? parents : ['none'])),
    field('Author', person(d.author)),
    field('Date', actions.formatDate(d.author.time))
  )
  if (d.committer.name !== d.author.name || d.committer.email !== d.author.email) {
    column.append(field('Committer', person(d.committer)))
  }
  column.append(el('pre', 'message', d.message))
  return column
}

const STATUS_NAMES: Record<string, string> = {
  A: 'Added',
  M: 'Modified',
  D: 'Deleted',
  R: 'Renamed',
  C: 'Copied',
  T: 'Type changed'
}

function fileRow(file: ChangedFile, actions: DetailsActions): HTMLElement {
  const row = el('li', 'file')
  const status = el('span', `file-status status-${file.status}`, file.status)
  status.title = STATUS_NAMES[file.status] ?? file.status
  const name = el('button', 'link file-path', file.oldPath ? `${file.oldPath} → ${file.path}` : file.path)
  name.title = file.status === 'D' ? 'Deleted in this commit' : `Open ${file.path}`
  name.disabled = file.status === 'D'
  name.addEventListener('click', () => actions.openFile(file.path))
  const stats =
    file.additions === null
      ? el('span', 'file-stats', 'binary')
      : (() => {
          const s = el('span', 'file-stats')
          s.append(el('span', 'add', `+${file.additions}`), ' ', el('span', 'del', `−${file.deletions}`))
          return s
        })()
  row.append(status, name, stats)
  return row
}

function filesColumn(d: CommitDetails, actions: DetailsActions): HTMLElement {
  const column = el('div', 'details-files')
  const count = d.files.length
  column.append(el('div', 'files-title', `${count} file${count === 1 ? '' : 's'} changed`))
  const list = el('ul', 'files')
  list.append(...d.files.map((f) => fileRow(f, actions)))
  column.append(list)
  return column
}

/** Contents of the details row: a loading line, a reason, or the commit's details. */
export function detailsContent(state: CommitResult | 'loading', actions: DetailsActions): HTMLElement {
  if (state === 'loading') return el('div', 'details-note', 'Loading commit details…')
  if (state.kind === 'unavailable') return el('div', 'details-note', state.reason)
  const panel = el('div', 'details')
  panel.append(infoColumn(state.details, actions), filesColumn(state.details, actions))
  return panel
}
