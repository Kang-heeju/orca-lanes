// Builds the graph table's DOM. Commit text is untrusted, so it only ever goes in textContent.

import type { Commit } from '../src/core/gitlog'
import type { Graph, GraphRow } from '../src/core/layout'
import { nodePoint, segmentPath, type Geometry } from '../src/view/geometry'
import type { Label } from '../src/view/labels'

const SVG = 'http://www.w3.org/2000/svg'
const PALETTE = [
  '#3b8eea',
  '#e5534b',
  '#57ab5a',
  '#c69026',
  '#986ee2',
  '#39c5cf',
  '#e275ad',
  '#8ddb8c',
  '#f69d50',
  '#6cb6ff'
]

export const GEOMETRY: Geometry = { columnWidth: 16, rowHeight: 24 }

export const colorOf = (index: number): string => PALETTE[index % PALETTE.length] as string

export interface TableModel {
  readonly commits: readonly Commit[]
  readonly graph: Graph
  readonly labels: ReadonlyMap<string, readonly Label[]>
  readonly headHash: string | null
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

function graphCell(row: GraphRow, width: number, isHead: boolean): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg')
  const pixelWidth = Math.max(width, 1) * GEOMETRY.columnWidth
  svg.setAttribute('width', String(pixelWidth))
  svg.setAttribute('height', String(GEOMETRY.rowHeight))
  svg.setAttribute('viewBox', `0 0 ${pixelWidth} ${GEOMETRY.rowHeight}`)
  const lines = [
    ...row.top.map((s) => ({ d: segmentPath(GEOMETRY, s, 'top'), color: s.color })),
    ...row.bottom.map((s) => ({ d: segmentPath(GEOMETRY, s, 'bottom'), color: s.color }))
  ]
  for (const line of lines) {
    const path = document.createElementNS(SVG, 'path')
    path.setAttribute('d', line.d)
    path.setAttribute('class', 'lane')
    path.setAttribute('stroke', colorOf(line.color))
    svg.append(path)
  }
  const { x, y } = nodePoint(GEOMETRY, row.column)
  const node = document.createElementNS(SVG, 'circle')
  node.setAttribute('cx', String(x))
  node.setAttribute('cy', String(y))
  node.setAttribute('r', '4')
  node.setAttribute('class', isHead ? 'node head' : 'node')
  node.setAttribute('stroke', colorOf(row.color))
  node.setAttribute('fill', isHead ? 'var(--orca-background)' : colorOf(row.color))
  svg.append(node)
  return svg
}

function labelChip(label: Label, color: string): HTMLElement {
  const chip = el('span', `ref ref-${label.kind}`)
  chip.style.setProperty('--lane', color)
  if (label.kind === 'branch') {
    chip.append(el('span', label.head ? 'ref-name ref-current' : 'ref-name', label.name))
    for (const remote of label.remotes) chip.append(el('span', 'ref-remote', remote))
    return chip
  }
  chip.textContent = label.name
  return chip
}

/** Rebuilds every commit row; call only when the loaded history changes. */
export function renderRows(body: HTMLTableSectionElement, model: TableModel): void {
  const rows = model.commits.map((commit, i) => {
    const row = model.graph.rows[i] as GraphRow
    const tr = el('tr', 'commit')
    tr.dataset['hash'] = commit.hash
    const graph = el('td', 'col-graph')
    graph.append(graphCell(row, model.graph.width, commit.hash === model.headHash))
    const description = el('td', 'col-description')
    for (const label of model.labels.get(commit.hash) ?? []) {
      description.append(labelChip(label, colorOf(row.color)))
    }
    description.append(el('span', 'subject', commit.subject))
    tr.append(
      graph,
      description,
      el('td', 'col-date', model.formatDate(commit.time)),
      el('td', 'col-author', commit.author),
      el('td', 'col-hash', commit.hash.slice(0, 8))
    )
    return tr
  })
  body.replaceChildren(...rows)
}

/** Marks one commit row selected and puts `details` under it, touching no other row. */
export function showSelection(
  body: HTMLTableSectionElement,
  hash: string | null,
  details: HTMLElement | null
): HTMLTableRowElement | null {
  body.querySelector('tr.details-row')?.remove()
  body.querySelector('tr.commit.selected')?.classList.remove('selected')
  if (hash === null) return null
  const row = body.querySelector<HTMLTableRowElement>(`tr.commit[data-hash="${CSS.escape(hash)}"]`)
  if (!row) return null
  row.classList.add('selected')
  if (details) {
    const detailsRow = el('tr', 'details-row')
    const cell = el('td')
    cell.colSpan = 5
    cell.append(details)
    detailsRow.append(cell)
    row.after(detailsRow)
  }
  return row
}

/** Marks the rows of `hashes` as find matches and scrolls the current one into view. */
export function markMatches(body: HTMLTableSectionElement, hashes: readonly string[], current: string | null): void {
  for (const row of body.querySelectorAll('tr.match')) row.classList.remove('match', 'match-current')
  for (const hash of hashes) {
    body.querySelector(`tr.commit[data-hash="${CSS.escape(hash)}"]`)?.classList.add('match')
  }
  if (current === null) return
  const row = body.querySelector(`tr.commit[data-hash="${CSS.escape(current)}"]`)
  row?.classList.add('match-current')
  row?.scrollIntoView({ block: 'center' })
}
