import { assert, test } from 'orca/testing'
import {
  DETAILS_FORMAT,
  detailsArgs,
  diffArgs,
  isCommitHash,
  mergeFileStats,
  parseDetails,
  parseNameStatus,
  parseNumstat
} from './details'

test('isCommitHash accepts hex object names only, so nothing reaches git as an option', () => {
  assert.equal(isCommitHash('c91da7b06a0015c7a41c898f64def88d24869e1c'), true)
  assert.equal(isCommitHash('c91da7b'), true)
  for (const bad of ['', 'abc', '--output=/tmp/x', 'HEAD', 'c91da7b~1', 'C91DA7B0', 'g'.repeat(40)]) {
    assert.equal(isCommitHash(bad), false, bad)
  }
})

test('parseDetails reads author, committer, both times and the full message', () => {
  const raw = ['c3', 'c2 b1', 'Ada', 'ada@x', '100', 'Bob', 'bob@x', '200', 'Subject\n\nBody line\n'].join('\0')
  assert.deepEqual(parseDetails(raw), {
    hash: 'c3',
    parents: ['c2', 'b1'],
    author: { name: 'Ada', email: 'ada@x', time: 100 },
    committer: { name: 'Bob', email: 'bob@x', time: 200 },
    message: 'Subject\n\nBody line'
  })
  assert.equal(DETAILS_FORMAT, '%H%x00%P%x00%an%x00%ae%x00%at%x00%cn%x00%ce%x00%ct%x00%B')
})

test('diffArgs compares with the first parent, or with nothing for a root commit', () => {
  assert.deepEqual(diffArgs('--numstat', 'c3', ['c2', 'b1']), [
    'diff-tree',
    '-r',
    '-z',
    '-M',
    '--no-commit-id',
    '--numstat',
    'c2',
    'c3'
  ])
  assert.deepEqual(diffArgs('--name-status', 'c1', []), [
    'diff-tree',
    '-r',
    '-z',
    '-M',
    '--no-commit-id',
    '--name-status',
    '--root',
    'c1'
  ])
})

test('parseNameStatus reads plain changes and renames', () => {
  const raw = 'M\0src/a.ts\0R087\0old name.ts\0new name.ts\0A\0b.txt\0D\0gone\0'
  assert.deepEqual(parseNameStatus(raw), [
    { status: 'M', path: 'src/a.ts' },
    { status: 'R', path: 'new name.ts', oldPath: 'old name.ts' },
    { status: 'A', path: 'b.txt' },
    { status: 'D', path: 'gone' }
  ])
  assert.deepEqual(parseNameStatus(''), [])
})

test('parseNumstat reads line counts, renames and binary files', () => {
  const raw = '3\t1\tsrc/a.ts\0' + '0\t0\t\0old name.ts\0new name.ts\0' + '-\t-\timage.png\0'
  assert.deepEqual(parseNumstat(raw), [
    { path: 'src/a.ts', additions: 3, deletions: 1 },
    { path: 'new name.ts', additions: 0, deletions: 0 },
    { path: 'image.png', additions: null, deletions: null }
  ])
})

test('parseNumstat keeps tabs that are part of a path', () => {
  assert.deepEqual(parseNumstat('2\t0\ttab\tname.txt\0'), [
    { path: 'tab\tname.txt', additions: 2, deletions: 0 }
  ])
})

test('detailsArgs peels to a commit, so a tag, tree or blob hash is refused by git', () => {
  assert.equal(detailsArgs('abc1234').at(-1), 'abc1234^{commit}')
})

test('mergeFileStats joins status and counts by path, keeping status order', () => {
  const files = mergeFileStats(
    [
      { status: 'M', path: 'a' },
      { status: 'R', path: 'b', oldPath: 'old-b' }
    ],
    [
      { path: 'b', additions: 2, deletions: 0 },
      { path: 'a', additions: null, deletions: null }
    ]
  )
  assert.deepEqual(files, [
    { status: 'M', path: 'a', additions: null, deletions: null },
    { status: 'R', path: 'b', oldPath: 'old-b', additions: 2, deletions: 0 }
  ])
})
