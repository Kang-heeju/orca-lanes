// Checks parsing and layout against a real repository.

import { assert, test } from 'orca/testing'
import { emptyDir, makeFixtureRepo } from '../testing/fixture-repo'
import { GitError, runGit } from './git'
import { logArgs, parseLog, parseRefs, refsArgs } from './gitlog'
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
    const commits = parseLog(await runGit(repo.dir, logArgs({ limit: 100, skip: 0 })))
    const subjects = commits.map((c) => c.subject)
    for (const s of ['root', 'second', 'feature one', 'feature two', 'main work', 'Merge feature', 'side work']) {
      assert.ok(subjects.includes(s), `missing ${s}`)
    }
    const merge = commits.find((c) => c.subject === 'Merge feature')
    assert.equal(merge?.parents.length, 2)

    const refs = parseRefs(await runGit(repo.dir, refsArgs()))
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

    const firstPage = parseLog(await runGit(repo.dir, logArgs({ limit: 4, skip: 0 })))
    const secondPage = parseLog(await runGit(repo.dir, logArgs({ limit: 100, skip: 4 })))
    assert.deepEqual(
      [...firstPage, ...secondPage].map((c) => c.hash),
      commits.map((c) => c.hash)
    )
  } finally {
    repo.remove()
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
