import { assert, test } from 'orca/testing'
import type { Commit } from './gitlog'
import { layoutGraph } from './layout'

function c(hash: string, ...parents: string[]): Commit {
  return { hash, parents, author: 'A', email: 'a@x', time: 0, subject: hash }
}

test('a linear history stays in one lane and one color', () => {
  const { rows, width } = layoutGraph([c('c', 'b'), c('b', 'a'), c('a')])
  assert.equal(width, 1)
  assert.deepEqual(
    rows.map((r) => [r.column, r.color]),
    [
      [0, 0],
      [0, 0],
      [0, 0]
    ]
  )
  assert.deepEqual(rows[0]?.top, [])
  assert.deepEqual(rows[0]?.bottom, [{ from: 0, to: 0, color: 0 }])
  assert.deepEqual(rows[1]?.top, [{ from: 0, to: 0, color: 0 }])
  // The root commit ends its lane.
  assert.deepEqual(rows[2]?.bottom, [])
})

test('two branch tips get their own lanes and join at the fork point', () => {
  const { rows, width } = layoutGraph([c('f', 'b'), c('m', 'b'), c('b', 'a'), c('a')])
  assert.equal(width, 2)
  assert.deepEqual(
    rows.map((r) => [r.column, r.color]),
    [
      [0, 0],
      [1, 1],
      [0, 0],
      [0, 0]
    ]
  )
  // m starts a lane of its own while f's lane passes by.
  assert.deepEqual(rows[1]?.top, [{ from: 0, to: 0, color: 0 }])
  assert.deepEqual(rows[1]?.bottom, [
    { from: 0, to: 0, color: 0 },
    { from: 1, to: 1, color: 1 }
  ])
  // Both lanes end in b.
  assert.deepEqual(rows[2]?.top, [
    { from: 0, to: 0, color: 0 },
    { from: 1, to: 0, color: 1 }
  ])
  assert.deepEqual(rows[2]?.bottom, [{ from: 0, to: 0, color: 0 }])
})

test('a merge commit opens a new lane for its second parent', () => {
  const { rows } = layoutGraph([c('m', 'a', 'f'), c('f', 'a'), c('a')])
  assert.deepEqual(rows[0]?.bottom, [
    { from: 0, to: 0, color: 0 },
    { from: 0, to: 1, color: 1 }
  ])
  assert.deepEqual([rows[1]?.column, rows[1]?.color], [1, 1])
  assert.deepEqual(rows[2]?.top, [
    { from: 0, to: 0, color: 0 },
    { from: 1, to: 0, color: 1 }
  ])
})

test('a merge whose second parent already has a lane joins that lane', () => {
  // g sits on top of f, so lane 0 already follows f when m (which merges f) is laid out.
  const { rows } = layoutGraph([c('g', 'f'), c('m', 'a', 'f'), c('f', 'a'), c('a')])
  assert.deepEqual([rows[1]?.column, rows[1]?.color], [1, 1])
  // m keeps its own lane for a and draws an edge into lane 0 for f.
  assert.deepEqual(rows[1]?.bottom, [
    { from: 0, to: 0, color: 0 },
    { from: 1, to: 1, color: 1 },
    { from: 1, to: 0, color: 0 }
  ])
})

test('a freed column is reused by the next new lane', () => {
  const { rows, width } = layoutGraph([
    c('x', 'b'),
    c('y', 'b'),
    c('b', 'a'),
    c('z', 'a'),
    c('a')
  ])
  assert.equal(width, 2)
  assert.equal(rows[3]?.column, 1)
  // A reused column gets a fresh color.
  assert.equal(rows[3]?.color, 2)
})

test('a column freed by a lane ending in this row is not reused in the same row', () => {
  // Two tips lead into c; c is a merge, so its second parent needs a new lane.
  const { rows, width } = layoutGraph([c('a', 'c'), c('b', 'c'), c('c', 'p', 'q'), c('p'), c('q')])
  assert.deepEqual(rows[2]?.top, [
    { from: 0, to: 0, color: 0 },
    { from: 1, to: 0, color: 1 }
  ])
  // Reusing column 1 would read as lane 1 passing straight through c.
  assert.deepEqual(rows[2]?.bottom, [
    { from: 0, to: 0, color: 0 },
    { from: 0, to: 2, color: 2 }
  ])
  assert.equal(width, 3)
})

test('a parent outside the loaded page keeps its lane open to the bottom', () => {
  const { rows } = layoutGraph([c('b', 'a')])
  assert.deepEqual(rows[0]?.bottom, [{ from: 0, to: 0, color: 0 }])
})

test('an empty history has no rows and no width', () => {
  assert.deepEqual(layoutGraph([]), { rows: [], width: 0 })
})
