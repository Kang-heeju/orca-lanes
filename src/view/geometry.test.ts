import { assert, test } from 'orca/testing'
import { columnX, nodePoint, segmentPath, type Geometry } from './geometry'

const g: Geometry = { columnWidth: 16, rowHeight: 24 }

test('columns are centered in their cells', () => {
  assert.equal(columnX(g, 0), 8)
  assert.equal(columnX(g, 2), 40)
  assert.deepEqual(nodePoint(g, 1), { x: 24, y: 12 })
})

test('a lane that stays in its column is a straight line', () => {
  assert.equal(segmentPath(g, { from: 1, to: 1, color: 0 }, 'top'), 'M24 0L24 12')
  assert.equal(segmentPath(g, { from: 1, to: 1, color: 0 }, 'bottom'), 'M24 12L24 24')
})

test('a lane that changes column bends with vertical ends', () => {
  assert.equal(segmentPath(g, { from: 2, to: 0, color: 0 }, 'top'), 'M40 0C40 6 8 6 8 12')
  assert.equal(segmentPath(g, { from: 0, to: 1, color: 0 }, 'bottom'), 'M8 12C8 18 24 18 24 24')
})
