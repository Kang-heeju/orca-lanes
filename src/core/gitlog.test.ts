import { assert, test } from 'orca/testing'
import { LOG_FORMAT, REFS_FORMAT, logArgs, parseLog, parseRefs } from './gitlog'

const F = '\x1f'
const R = '\x1e'

function record(fields: readonly string[]): string {
  return fields.join(F) + R
}

test('logArgs asks for every ref in topological order, one page at a time', () => {
  assert.deepEqual(logArgs({ limit: 300, skip: 600 }), [
    'log',
    '--all',
    '--topo-order',
    '--no-color',
    `--format=${LOG_FORMAT}`,
    '--max-count=300',
    '--skip=600'
  ])
})

test('logArgs leaves --skip out on the first page', () => {
  assert.equal(logArgs({ limit: 50, skip: 0 }).includes('--skip=0'), false)
})

test('parseLog reads hash, parents, author, email, time and subject', () => {
  const out =
    record(['c3', 'c2 b1', 'Ada', 'ada@example.com', '1700000300', 'Merge branch b']) +
    '\n' +
    record(['c1', '', 'Bob', 'bob@example.com', '1700000000', 'Initial commit'])
  assert.deepEqual(parseLog(out), [
    {
      hash: 'c3',
      parents: ['c2', 'b1'],
      author: 'Ada',
      email: 'ada@example.com',
      time: 1700000300,
      subject: 'Merge branch b'
    },
    {
      hash: 'c1',
      parents: [],
      author: 'Bob',
      email: 'bob@example.com',
      time: 1700000000,
      subject: 'Initial commit'
    }
  ])
})

test('parseLog keeps an empty subject and returns nothing for empty output', () => {
  assert.equal(parseLog(record(['a', '', 'A', 'a@x', '1', '']))[0]?.subject, '')
  assert.deepEqual(parseLog(''), [])
  assert.deepEqual(parseLog('\n'), [])
})

test('parseLog refuses a malformed record instead of guessing', () => {
  assert.throws(() => parseLog(record(['only', 'three', 'fields'])), /malformed git log record/)
})

test('parseRefs classifies branches, remotes, tags and stash, and peels annotated tags', () => {
  const out = [
    ['h1', '', 'refs/heads/main'],
    ['h2', '', 'refs/heads/feature/x'],
    ['h1', '', 'refs/remotes/origin/main'],
    ['h3', '', 'refs/remotes/origin/HEAD'],
    ['t9', 'h2', 'refs/tags/v1.0'],
    ['h4', '', 'refs/tags/light'],
    ['s1', '', 'refs/stash'],
    ['n1', '', 'refs/notes/commits']
  ]
    .map((f) => f.join(F))
    .join('\n')
  assert.deepEqual(parseRefs(out), [
    { hash: 'h1', name: 'main', kind: 'branch' },
    { hash: 'h2', name: 'feature/x', kind: 'branch' },
    { hash: 'h1', name: 'origin/main', kind: 'remote' },
    { hash: 'h2', name: 'v1.0', kind: 'tag' },
    { hash: 'h4', name: 'light', kind: 'tag' },
    { hash: 's1', name: 'stash', kind: 'stash' }
  ])
})

test('REFS_FORMAT separates fields with the unit separator', () => {
  assert.equal(REFS_FORMAT, '%(objectname)%1f%(*objectname)%1f%(refname)')
})
