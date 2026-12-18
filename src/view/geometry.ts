// Where lanes and nodes sit inside one table row, as SVG path data.

import type { Segment } from '../core/layout'

export interface Geometry {
  readonly columnWidth: number
  readonly rowHeight: number
}

export function columnX(g: Geometry, column: number): number {
  return column * g.columnWidth + g.columnWidth / 2
}

export function nodePoint(g: Geometry, column: number): { x: number; y: number } {
  return { x: columnX(g, column), y: g.rowHeight / 2 }
}

/** `top` runs from the row's top edge to its middle, `bottom` from the middle to the bottom edge. */
export function segmentPath(g: Geometry, s: Segment, half: 'top' | 'bottom'): string {
  const x1 = columnX(g, s.from)
  const x2 = columnX(g, s.to)
  const y1 = half === 'top' ? 0 : g.rowHeight / 2
  const y2 = y1 + g.rowHeight / 2
  if (x1 === x2) return `M${x1} ${y1}L${x2} ${y2}`
  const yMid = (y1 + y2) / 2
  return `M${x1} ${y1}C${x1} ${yMid} ${x2} ${yMid} ${x2} ${y2}`
}
