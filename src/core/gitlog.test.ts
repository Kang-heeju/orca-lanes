import { assert, test } from 'orca/testing'
import { LOG_FORMAT, REFS_FORMAT, logArgs, parseLog, parseRefs, revisionsInput } from './gitlog'

const F = '\x1f'

/** What `git log -z --format=LOG_FORMAT` prints: NUL between fields and after each commit. */
function nulRecords(...records: (readonly string[])[]): string {
  return records.map((fields) => `${fields.join('\0')}\0`).join('')
}

test('logArgs reads the pinned revisions from stdin, in topological order, one page at a time', () => {
  assert.deepEqual(logArgs({ limit: 300, skip: 600 }), [
    'log',
    '--topo-order',
    '--no-color',
    '-z',
    `--format=${LOG_FORMAT}`,
    '--max-count=300',
    '--skip=600',
    '--stdin'
  ])
  assert.equal(LOG_FORMAT, '%H%x00%P%x00%an%x00%ae%x00%at%x00%s')
})

test('logArgs leaves --skip out on the first page', () => {
  assert.equal(logArgs({ limit: 50, skip: 0 }).includes('--skip=0'), false)
})

test('parseLog reads hash, parents, author, email, time and subject', () => {
  const out = nulRecords(
    ['c3', 'c2 b1', 'Ada', 'ada@example.com', '1700000300', 'Merge branch b'],
    ['c1', '', 'Bob', 'bob@example.com', '1700000000', 'Initial commit']
  )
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

test('parseLog keeps control characters that commit text may hold', () => {
  const [commit] = parseLog(nulRecords(['a', '', 'A\x1fB', 'a@x', '1', 'x\x1ey\x1fz\nw']))
  assert.equal(commit?.author, 'A\x1fB')
  assert.equal(commit?.subject, 'x\x1ey\x1fz\nw')
})

test('parseLog keeps an empty subject and returns nothing for empty output', () => {
  assert.equal(parseLog(nulRecords(['a', '', 'A', 'a@x', '1', '']))[0]?.subject, '')
  assert.deepEqual(parseLog(''), [])
})

test('parseLog refuses a malformed record instead of guessing', () => {
  assert.throws(() => parseLog(nulRecords(['only', 'three', 'fields'])), /malformed git log output/)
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
  assert.deepEqual(parseRefs(out, ['origin']), [
    { hash: 'h1', name: 'main', kind: 'branch' },
    { hash: 'h2', name: 'feature/x', kind: 'branch' },
    { hash: 'h1', name: 'origin/main', kind: 'remote', remote: 'origin' },
    { hash: 'h2', name: 'v1.0', kind: 'tag' },
    { hash: 'h4', name: 'light', kind: 'tag' },
    { hash: 's1', name: 'stash', kind: 'stash' }
  ])
})

test('parseRefs matches the longest remote name, so remotes may contain slashes', () => {
  const out = ['h1', '', 'refs/remotes/team/origin/main'].join(F)
  assert.deepEqual(parseRefs(out, ['team', 'team/origin']), [
    { hash: 'h1', name: 'team/origin/main', kind: 'remote', remote: 'team/origin' }
  ])
  // Without the remote list, the first path segment is the best guess.
  assert.deepEqual(parseRefs(out, []), [
    { hash: 'h1', name: 'team/origin/main', kind: 'remote', remote: 'team' }
  ])
})

test('REFS_FORMAT separates fields with the unit separator, which ref names cannot hold', () => {
  assert.equal(REFS_FORMAT, '%(objectname)%1f%(*objectname)%1f%(refname)')
})

test('revisionsInput pins branches, remotes, tags and HEAD, once each, but not the stash', () => {
  const refs = parseRefs(
    [
      ['h1', '', 'refs/heads/main'],
      ['h1', '', 'refs/remotes/origin/main'],
      ['h2', '', 'refs/tags/v1'],
      ['s1', '', 'refs/stash']
    ]
      .map((f) => f.join(F))
      .join('\n'),
    ['origin']
  )
  assert.equal(revisionsInput(refs, 'h9'), 'h1\nh2\nh9\n')
  assert.equal(revisionsInput(refs, 'h1'), 'h1\nh2\n')
  assert.equal(revisionsInput([], null), '')
})

const filterRefs = parseRefs(
  [
    ['h1', '', 'refs/heads/main'],
    ['h2', '', 'refs/heads/feature'],
    ['h3', '', 'refs/remotes/origin/main'],
    ['h4', '', 'refs/remotes/origin/wip'],
    ['h5', '', 'refs/tags/v1'],
    ['s1', '', 'refs/stash']
  ]
    .map((f) => f.join(F))
    .join('\n'),
  ['origin']
)

test('revisionsInput can leave remote branches out', () => {
  assert.equal(revisionsInput(filterRefs, 'h1', { remotes: false }), 'h1\nh2\nh5\n')
})

test('revisionsInput with chosen branches starts from those branches only', () => {
  assert.equal(revisionsInput(filterRefs, 'h9', { branches: ['feature', 'origin/wip'] }), 'h2\nh4\n')
  // Names that no longer exist are skipped; tags and HEAD are not added.
  assert.equal(revisionsInput(filterRefs, 'h9', { branches: ['gone', 'main'] }), 'h1\n')
  assert.equal(revisionsInput(filterRefs, 'h9', { branches: ['gone'] }), '')
})

test('revisionsInput ignores the remote switch for a remote branch chosen by name', () => {
  assert.equal(revisionsInput(filterRefs, 'h9', { branches: ['origin/main'], remotes: false }), 'h3\n')
})
