import { assert, test } from 'orca/testing'
import type { Commit } from '../src/core/gitlog'
import type { Label } from '../src/view/labels'
import { findMatches, nextIndex } from './find'

const commit = (hash: string, subject: string, author = 'Ada', email = 'ada@x'): Commit => ({
  hash,
  parents: [],
  author,
  email,
  time: 0,
  subject
})

const commits = [
  commit('a1b2c3d4e5', 'Fix login bug'),
  commit('f6e7d8c9b0', 'Add graph lanes', 'Bob', 'bob@lanes.dev'),
  commit('0123456789', 'Refactor LOGIN form'),
  commit('9999999999', 'Release')
]
const labels = new Map<string, Label[]>([['9999999999', [{ kind: 'tag', name: 'v2.0' }]]])

const find = (query: string, options = { caseSensitive: false, regex: false }) =>
  findMatches(commits, labels, query, options)

test('an empty query matches nothing', () => {
  assert.deepEqual(find(''), { matches: [] })
})

test('plain text matches subjects, authors and emails, ignoring case by default', () => {
  assert.deepEqual(find('login'), { matches: [0, 2] })
  assert.deepEqual(find('bob'), { matches: [1] })
  assert.deepEqual(find('lanes.dev'), { matches: [1] })
})

test('a case-sensitive search tells LOGIN from login', () => {
  assert.deepEqual(find('LOGIN', { caseSensitive: true, regex: false }), { matches: [2] })
})

test('hashes match by prefix, and ref names match too', () => {
  assert.deepEqual(find('f6e7'), { matches: [1] })
  assert.deepEqual(find('v2.0'), { matches: [3] })
})

test('a regular expression searches, and a broken one says why instead of throwing', () => {
  assert.deepEqual(find('^(Fix|Add) ', { caseSensitive: false, regex: true }), { matches: [0, 1] })
  const broken = find('(unclosed', { caseSensitive: false, regex: true })
  assert.deepEqual(broken.matches, [])
  assert.ok(broken.error)
})

test('plain text is not read as a regular expression', () => {
  assert.deepEqual(find('v2.0'), { matches: [3] })
  assert.deepEqual(find('v2x0'), { matches: [] })
})

test('next and previous wrap around the matches', () => {
  assert.equal(nextIndex(3, null, 1), 0)
  assert.equal(nextIndex(3, 0, 1), 1)
  assert.equal(nextIndex(3, 2, 1), 0)
  assert.equal(nextIndex(3, 0, -1), 2)
  assert.equal(nextIndex(3, null, -1), 2)
  assert.equal(nextIndex(0, null, 1), null)
})
