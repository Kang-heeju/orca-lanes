import { assert, test } from 'orca/testing'
import { makeFixtureRepo } from '../testing/fixture-repo'
import { isRefChange, waitForRefChange } from './watch'

test('only HEAD, packed-refs and refs/ count as a change to the history', () => {
  for (const name of ['HEAD', 'packed-refs', 'refs/heads/main', 'refs/tags/v1', 'refs', 'worktrees/x/HEAD']) {
    assert.equal(isRefChange(name), true, name)
  }
  for (const name of ['index', 'index.lock', 'objects/ab/cdef', 'logs/HEAD', 'FETCH_HEAD', 'ORIG_HEAD', 'refs/heads/main.lock', null]) {
    assert.equal(isRefChange(name), false, String(name))
  }
})

test('waitForRefChange resolves when a commit moves a branch', async () => {
  const repo = makeFixtureRepo()
  try {
    const waiting = waitForRefChange(repo.dir, { timeoutMs: 10_000, debounceMs: 50 })
    await new Promise((r) => setTimeout(r, 200))
    repo.git('commit', '-q', '--allow-empty', '-m', 'moves side')
    assert.equal(await waiting, 'changed')
  } finally {
    repo.remove()
  }
})

test('waitForRefChange notices a commit made in a linked worktree', async () => {
  const repo = makeFixtureRepo()
  const linked = `${repo.dir}-watch`
  try {
    repo.git('worktree', 'add', '-q', linked, 'main')
    const waiting = waitForRefChange(repo.dir, { timeoutMs: 10_000, debounceMs: 50 })
    await new Promise((r) => setTimeout(r, 200))
    repo.git('-C', linked, 'commit', '-q', '--allow-empty', '-m', 'moves main')
    assert.equal(await waiting, 'changed')
  } finally {
    repo.git('worktree', 'remove', '--force', linked)
    repo.remove()
  }
})

test('waitForRefChange times out quietly and stops when aborted', async () => {
  const repo = makeFixtureRepo()
  try {
    assert.equal(await waitForRefChange(repo.dir, { timeoutMs: 100, debounceMs: 50 }), 'timeout')
    const controller = new AbortController()
    const waiting = waitForRefChange(repo.dir, { timeoutMs: 10_000, debounceMs: 50, signal: controller.signal })
    controller.abort()
    assert.equal(await waiting, 'aborted')
  } finally {
    repo.remove()
  }
})
