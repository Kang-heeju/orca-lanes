// Builds a real repository with branches, a merge, a tag and a stash, then checks that the
// parsed history and its layout are consistent.

import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assert, test } from 'orca/testing'
import { GitError, runGit } from './git'
import { logArgs, parseLog, parseRefs, refsArgs } from './gitlog'
import { layoutGraph, type GraphRow, type Segment } from './layout'

function makeRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), 'orca-lanes-'))
  const git = (...args: string[]): void => {
    execFileSync('git', args, {
      cwd: dir,
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 'Test',
        GIT_AUTHOR_EMAIL: 't@example.com',
        GIT_COMMITTER_NAME: 'Test',
        GIT_COMMITTER_EMAIL: 't@example.com',
        GIT_CONFIG_GLOBAL: '/dev/null',
        GIT_CONFIG_NOSYSTEM: '1'
      }
    })
  }
  const commit = (file: string, message: string): void => {
    writeFileSync(join(dir, file), message)
    git('add', file)
    git('commit', '-q', '-m', message)
  }
  git('init', '-q', '-b', 'main')
  commit('a.txt', 'root')
  commit('a.txt', 'second')
  git('checkout', '-q', '-b', 'feature')
  commit('f.txt', 'feature one')
  commit('f.txt', 'feature two')
  git('checkout', '-q', 'main')
  commit('b.txt', 'main work')
  git('merge', '-q', '--no-ff', '-m', 'Merge feature', 'feature')
  git('tag', '-a', 'v1', '-m', 'release')
  git('checkout', '-q', '-b', 'side', 'HEAD~1')
  commit('s.txt', 'side work')
  writeFileSync(join(dir, 's.txt'), 'dirty')
  git('stash', '-q')
  return dir
}

const key = (s: Segment, end: 'from' | 'to'): string => `${s[end]}:${s.color}`

function assertContinuous(rows: readonly GraphRow[]): void {
  rows.forEach((row, i) => {
    if (i === 0) return
    const above = (rows[i - 1] as GraphRow).bottom.map((s) => key(s, 'to')).sort()
    const here = row.top.map((s) => key(s, 'from')).sort()
    assert.deepEqual([...new Set(here)], [...new Set(above)], `lines break between rows ${i - 1} and ${i}`)
  })
}

test('a real history parses, lays out without broken lines, and pages consistently', async () => {
  const dir = makeRepo()
  try {
    const commits = parseLog(await runGit(dir, logArgs({ limit: 100, skip: 0 })))
    const subjects = commits.map((c) => c.subject)
    for (const s of ['root', 'second', 'feature one', 'feature two', 'main work', 'Merge feature', 'side work']) {
      assert.ok(subjects.includes(s), `missing ${s}`)
    }
    const merge = commits.find((c) => c.subject === 'Merge feature')
    assert.equal(merge?.parents.length, 2)

    const refs = parseRefs(await runGit(dir, refsArgs()))
    const names = refs.map((r) => `${r.kind}:${r.name}`).sort()
    assert.deepEqual(names, ['branch:feature', 'branch:main', 'branch:side', 'stash:stash', 'tag:v1'])
    // The annotated tag points at the merge commit, not at the tag object.
    assert.equal(refs.find((r) => r.name === 'v1')?.hash, merge?.hash)

    const { rows, width } = layoutGraph(commits)
    assert.equal(rows.length, commits.length)
    assert.ok(width >= 2)
    assertContinuous(rows)

    const firstPage = parseLog(await runGit(dir, logArgs({ limit: 4, skip: 0 })))
    const secondPage = parseLog(await runGit(dir, logArgs({ limit: 100, skip: 4 })))
    assert.deepEqual(
      [...firstPage, ...secondPage].map((c) => c.hash),
      commits.map((c) => c.hash)
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('runGit reports git failures with their stderr', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'orca-lanes-empty-'))
  try {
    await assert.rejects(runGit(dir, ['log']), (error: unknown) => {
      assert.ok(error instanceof GitError)
      assert.match(error.message, /not a git repository/i)
      return true
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
