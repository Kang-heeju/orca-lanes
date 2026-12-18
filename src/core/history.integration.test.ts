// Checks reading, parsing and layout against real repositories.

import { assert, test } from 'orca/testing'
import { emptyDir, makeFixtureRepo } from '../testing/fixture-repo'
import { GitError, runGit } from './git'
import { readHistory, readRefsToken } from './history'
import { layoutGraph, type GraphRow, type Segment } from './layout'

const key = (s: Segment, end: 'from' | 'to'): string => `${s[end]}:${s.color}`

function assertContinuous(rows: readonly GraphRow[]): void {
  rows.forEach((row, i) => {
    if (i === 0) return
    const above = (rows[i - 1] as GraphRow).bottom.map((s) => key(s, 'to'))
    const here = row.top.map((s) => key(s, 'from'))
    assert.deepEqual(
      [...new Set(here)].sort(),
      [...new Set(above)].sort(),
      `lines break between rows ${i - 1} and ${i}`
    )
  })
}

test('a real history parses, lays out without broken lines, and pages consistently', async () => {
  const repo = makeFixtureRepo()
  try {
    const { commits, refs, head, hasMore } = await readHistory(repo.dir, { skip: 0, limit: 100 })
    assert.equal(hasMore, false)
    assert.deepEqual(commits.map((c) => c.subject).sort(), [
      'Merge feature',
      'feature one',
      'feature two',
      'main work',
      'root',
      'second',
      'side work'
    ])
    const merge = commits.find((c) => c.subject === 'Merge feature')
    assert.equal(merge?.parents.length, 2)
    assert.deepEqual(head, { hash: repo.git('rev-parse', 'HEAD').trim(), branch: 'side' })

    assert.deepEqual(refs.map((r) => `${r.kind}:${r.name}`).sort(), [
      'branch:feature',
      'branch:main',
      'branch:side',
      'stash:stash',
      'tag:v1'
    ])
    // The annotated tag points at the merge commit, not at the tag object.
    assert.equal(refs.find((r) => r.name === 'v1')?.hash, merge?.hash)

    const { rows, width } = layoutGraph(commits)
    assert.equal(rows.length, commits.length)
    assert.ok(width >= 2)
    assertContinuous(rows)

    const first = await readHistory(repo.dir, { skip: 0, limit: 4 })
    const second = await readHistory(repo.dir, { skip: 4, limit: 100 })
    assert.equal(first.hasMore, true)
    assert.deepEqual(
      [...first.commits, ...second.commits].map((c) => c.hash),
      commits.map((c) => c.hash)
    )
  } finally {
    repo.remove()
  }
})

test('commit text holding control characters still loads', async () => {
  const repo = makeFixtureRepo()
  try {
    repo.git('checkout', '-q', 'main')
    repo.git('commit', '-q', '--allow-empty', '-m', 'a\x1fb\x1ec')
    const { commits } = await readHistory(repo.dir, { skip: 0, limit: 100 })
    assert.equal(commits[0]?.subject, 'a\x1fb\x1ec')
  } finally {
    repo.remove()
  }
})

test('notes, stash internals and other worktrees’ detached HEADs stay out of the graph', async () => {
  const repo = makeFixtureRepo()
  const linked = `${repo.dir}-detached`
  try {
    const before = (await readHistory(repo.dir, { skip: 0, limit: 100 })).commits.length
    repo.git('notes', 'add', '-m', 'a note', 'HEAD')
    repo.git('worktree', 'add', '-q', '--detach', linked, 'main')
    repo.git('-C', linked, 'commit', '-q', '--allow-empty', '-m', 'detached elsewhere')
    const { commits } = await readHistory(repo.dir, { skip: 0, limit: 100 })
    assert.equal(commits.length, before)
    for (const hidden of ['detached elsewhere', "Notes added by 'git notes add'"]) {
      assert.ok(!commits.some((c) => c.subject === hidden), `${hidden} should be hidden`)
    }
    assert.ok(!commits.some((c) => c.subject.startsWith('index on ')))
  } finally {
    repo.git('worktree', 'remove', '--force', linked)
    repo.remove()
  }
})

test('a repository with no commits has an empty history', async () => {
  const empty = emptyDir()
  try {
    await runGit(empty.dir, ['init', '-q'])
    const { token, ...page } = await readHistory(empty.dir, { skip: 0, limit: 10 })
    assert.deepEqual(page, {
      head: { hash: null, branch: (await runGit(empty.dir, ['symbolic-ref', '--short', 'HEAD'])).trim() },
      refs: [],
      commits: [],
      hasMore: false
    })
    assert.equal(token, await readRefsToken(empty.dir))
  } finally {
    empty.remove()
  }
})

test('runGit reports git failures with their stderr', async () => {
  const empty = emptyDir()
  try {
    await assert.rejects(runGit(empty.dir, ['log']), (error: unknown) => {
      assert.ok(error instanceof GitError)
      assert.match(error.message, /not a git repository/i)
      return true
    })
  } finally {
    empty.remove()
  }
})

test('the refs token stays put until a ref or HEAD moves', async () => {
  const repo = makeFixtureRepo()
  try {
    const { token } = await readHistory(repo.dir, { skip: 0, limit: 5 })
    assert.equal(await readRefsToken(repo.dir), token)
    repo.git('commit', '-q', '--allow-empty', '-m', 'move')
    const moved = await readRefsToken(repo.dir)
    assert.notEqual(moved, token)
    repo.git('checkout', '-q', 'main')
    assert.notEqual(await readRefsToken(repo.dir), moved)
  } finally {
    repo.remove()
  }
})

test('a branch filter shows only what the chosen branches reach', async () => {
  const repo = makeFixtureRepo()
  try {
    const feature = await readHistory(repo.dir, { skip: 0, limit: 100, branches: ['feature'] })
    assert.deepEqual(
      feature.commits.map((c) => c.subject),
      ['feature two', 'feature one', 'second', 'root']
    )
    // Every ref is still listed, so the view can offer them all in its branch picker.
    assert.ok(feature.refs.some((r) => r.name === 'side'))
    const none = await readHistory(repo.dir, { skip: 0, limit: 100, branches: ['deleted'] })
    assert.deepEqual(none.commits, [])
  } finally {
    repo.remove()
  }
})
