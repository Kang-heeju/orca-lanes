// Assigns each commit a column (lane) and color, and the line segments drawn above and below
// its node. Input must be in topological order (children before parents), as `git log
// --topo-order` prints it.

import type { Commit } from './gitlog'

/** A line within one row: from a column at one edge to a column at the other. */
export interface Segment {
  readonly from: number
  readonly to: number
  readonly color: number
}

export interface GraphRow {
  readonly column: number
  readonly color: number
  /** From the row's top edge (`from`) down to its middle (`to`). */
  readonly top: readonly Segment[]
  /**
   * From the row's middle (`from`) down to its bottom edge (`to`): lanes passing by first,
   * then the node's edge to its first parent, then edges to its other parents.
   */
  readonly bottom: readonly Segment[]
}

export interface Graph {
  readonly rows: readonly GraphRow[]
  /** Number of columns the widest row uses. */
  readonly width: number
}

interface Lane {
  /** The commit this lane is heading for. */
  readonly hash: string
  readonly color: number
}

type Lanes = readonly (Lane | null)[]

interface State {
  readonly lanes: Lanes
  readonly nextColor: number
  readonly width: number
}

export function layoutGraph(commits: readonly Commit[]): Graph {
  const rows: GraphRow[] = []
  let state: State = { lanes: [], nextColor: 0, width: 0 }
  for (const commit of commits) {
    const placed = placeCommit(state, commit)
    rows.push(placed.row)
    state = placed.state
  }
  return { rows, width: state.width }
}

function placeCommit(state: State, commit: Commit): { row: GraphRow; state: State } {
  const { lanes } = state
  const ownLane = indexOf(lanes, commit.hash)
  const column = ownLane ?? firstFree(lanes)
  const color = ownLane !== undefined ? (lanes[ownLane] as Lane).color : state.nextColor
  let nextColor = ownLane !== undefined ? state.nextColor : state.nextColor + 1

  const top = lanes.flatMap((lane, i) =>
    lane === null
      ? []
      : [{ from: i, to: lane.hash === commit.hash ? column : i, color: lane.color }]
  )

  // Every lane heading for this commit ends here; its first parent picks the column up again.
  let after = setAt(
    lanes.map((lane) => (lane?.hash === commit.hash ? null : lane)),
    column,
    null
  )
  const passing = after.flatMap((lane, i) =>
    lane === null ? [] : [{ from: i, to: i, color: lane.color }]
  )

  const edges: Segment[] = []
  const [first, ...others] = commit.parents
  if (first !== undefined) {
    after = setAt(after, column, { hash: first, color })
    edges.push({ from: column, to: column, color })
  }
  for (const parent of others) {
    const existing = indexOf(after, parent)
    if (existing !== undefined) {
      edges.push({ from: column, to: existing, color: (after[existing] as Lane).color })
      continue
    }
    // Free below and above: reusing a column whose lane ends in this row would read as that
    // lane passing straight through the commit.
    const slot = firstFreeInBoth(lanes, after)
    after = setAt(after, slot, { hash: parent, color: nextColor })
    edges.push({ from: column, to: slot, color: nextColor })
    nextColor += 1
  }

  const remaining = trimTrailingFree(after)
  const width = Math.max(state.width, lanes.length, remaining.length, column + 1)
  return {
    row: { column, color, top, bottom: [...passing, ...edges] },
    state: { lanes: remaining, nextColor, width }
  }
}

function indexOf(lanes: Lanes, hash: string): number | undefined {
  const index = lanes.findIndex((lane) => lane?.hash === hash)
  return index === -1 ? undefined : index
}

function firstFree(lanes: Lanes): number {
  const free = lanes.indexOf(null)
  return free === -1 ? lanes.length : free
}

function firstFreeInBoth(before: Lanes, after: Lanes): number {
  let i = 0
  while ((before[i] ?? null) !== null || (after[i] ?? null) !== null) i += 1
  return i
}

function setAt(lanes: Lanes, index: number, value: Lane | null): (Lane | null)[] {
  const copy = [...lanes]
  while (copy.length <= index) copy.push(null)
  copy[index] = value
  return copy
}

function trimTrailingFree(lanes: Lanes): (Lane | null)[] {
  let end = lanes.length
  while (end > 0 && lanes[end - 1] === null) end -= 1
  return lanes.slice(0, end)
}
