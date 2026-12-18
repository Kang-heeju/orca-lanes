import { assert, test } from 'orca/testing'
import { makeFixtureRepo } from '../testing/fixture-repo'
import { waitForRefChange, watchSpecs } from './watch'

const accepts = (specs: ReturnType<typeof watchSpecs>, dir: string, name: string): boolean =>
  specs.some((s) => s.dir === dir && s.accept(name))

test('watchSpecs covers HEAD, packed-refs and refs/ without walking objects/', () => {
  const specs = watchSpecs('/r/.git/worktrees/x', '/r/.git', { reftable: false })
  assert.deepEqual(
    specs.map((s) => [s.dir, s.recursive]),
    [
      ['/r/.git/worktrees/x', false],
      ['/r/.git', false],
      ['/r/.git/refs', true]
    ]
  )
  assert.equal(accepts(specs, '/r/.git/worktrees/x', 'HEAD'), true)
  assert.equal(accepts(specs, '/r/.git/worktrees/x', 'index'), false)
  assert.equal(accepts(specs, '/r/.git', 'packed-refs'), true)
  assert.equal(accepts(specs, '/r/.git', 'FETCH_HEAD'), false)
  assert.equal(accepts(specs, '/r/.git/refs', 'heads/main'), true)
  assert.equal(accepts(specs, '/r/.git/refs', 'heads/main.lock'), false)
})

test('watchSpecs watches one folder once in the main worktree, and reftable when used', () => {
  const specs = watchSpecs('/r/.git', '/r/.git', { reftable: true })
  assert.deepEqual(
    specs.map((s) => [s.dir, s.recursive]),
    [
      ['/r/.git', false],
      ['/r/.git/refs', true],
      ['/r/.git/reftable', false]
    ]
  )
  assert.equal(accepts(specs, '/r/.git', 'HEAD'), true)
  assert.equal(accepts(specs, '/r/.git', 'packed-refs'), true)
  assert.equal(accepts(specs, '/r/.git/reftable', 'tables.list'), true)
})

const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

test('waitForRefChange resolves when a commit moves a branch', async () => {
  const repo = makeFixtureRepo()
  try {
    const waiting = waitForRefChange(repo.dir, { timeoutMs: 10_000, debounceMs: 50 })
    await pause(200)
    repo.git('commit', '-q', '--allow-empty', '-m', 'moves side')
    assert.equal(await waiting, 'changed')
  } finally {
    repo.remove()
  }
})

test('waitForRefChange notices a branch moved from a linked worktree', async () => {
  const repo = makeFixtureRepo()
  const linked = `${repo.dir}-watch`
  try {
    repo.git('worktree', 'add', '-q', linked, 'main')
    const waiting = waitForRefChange(repo.dir, { timeoutMs: 10_000, debounceMs: 50 })
    await pause(200)
    repo.git('-C', linked, 'commit', '-q', '--allow-empty', '-m', 'moves main')
    assert.equal(await waiting, 'changed')
  } finally {
    repo.git('worktree', 'remove', '--force', linked)
    repo.remove()
  }
})

test('a change still settling when the time runs out counts as a change', async () => {
  const repo = makeFixtureRepo()
  try {
    const waiting = waitForRefChange(repo.dir, { timeoutMs: 600, debounceMs: 5_000 })
    await pause(200)
    repo.git('commit', '-q', '--allow-empty', '-m', 'late')
    assert.equal(await waiting, 'changed')
  } finally {
    repo.remove()
  }
})

test('a view that is already stale is told at once', async () => {
  const repo = makeFixtureRepo()
  try {
    const started = Date.now()
    const outcome = await waitForRefChange(repo.dir, {
      timeoutMs: 10_000,
      debounceMs: 50,
      isStale: async () => true
    })
    assert.equal(outcome, 'changed')
    assert.ok(Date.now() - started < 5_000)
  } finally {
    repo.remove()
  }
})

test('waitForRefChange times out quietly and stops when aborted', async () => {
  const repo = makeFixtureRepo()
  try {
    assert.equal(
      await waitForRefChange(repo.dir, { timeoutMs: 100, debounceMs: 50, isStale: async () => false }),
      'timeout'
    )
    const controller = new AbortController()
    const waiting = waitForRefChange(repo.dir, {
      timeoutMs: 10_000,
      debounceMs: 50,
      signal: controller.signal
    })
    controller.abort()
    assert.equal(await waiting, 'aborted')
  } finally {
    repo.remove()
  }
})
