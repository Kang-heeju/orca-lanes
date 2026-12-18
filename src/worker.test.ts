import { assert, mockHost, mountWorker, test } from 'orca/testing'
import type { HistoryResult } from './protocol'
import { makeFixtureRepo } from './testing/fixture-repo'
import * as main from './worker'

function hostFor(path: string, hostId: string | null = 'local') {
  return mockHost({
    capabilities: ['workspace:read'],
    results: {
      'workspace.readContext': { workspaceId: 'w1', branch: 'side', displayName: 'repo', terminals: [] },
      'workspace.list': {
        workspaces: [{ id: 'w1', kind: 'worktree', name: 'repo', path, branch: 'side', hostId }],
        truncated: false
      }
    }
  })
}

function history(result: HistoryResult) {
  if (result.kind !== 'history') throw new Error(`expected history, got ${result.kind}: ${result.reason}`)
  return result
}

test('history.load pages through the focused workspace history', async () => {
  const repo = makeFixtureRepo()
  try {
    const worker = await mountWorker(main, { host: hostFor(repo.dir) })
    const first = history(await worker.request('history.load', { skip: 0, limit: 3 }))
    assert.equal(first.repoPath, repo.dir)
    assert.equal(first.workspaceId, 'w1')
    assert.equal(first.commits.length, 3)
    assert.equal(first.hasMore, true)
    assert.equal(first.head.branch, 'side')
    assert.equal(first.head.hash, repo.git('rev-parse', 'HEAD').trim())
    assert.ok(first.refs.some((r) => r.kind === 'tag' && r.name === 'v1'))

    const rest = history(await worker.request('history.load', { skip: 3, limit: 100 }))
    assert.equal(rest.hasMore, false)
    const all = repo.git('rev-list', '--count', '--branches', '--remotes', '--tags', 'HEAD').trim()
    assert.equal(first.commits.length + rest.commits.length, Number(all))
    assert.deepEqual(worker.refusals, [])
    await worker.deactivate()
  } finally {
    repo.remove()
  }
})

test('history.load explains why there is nothing to show', async () => {
  const none = mockHost({ capabilities: ['workspace:read'], results: { 'workspace.readContext': null } })
  const noWorkspace = await mountWorker(main, { host: none })
  assert.equal((await noWorkspace.request('history.load', { skip: 0, limit: 10 })).kind, 'unavailable')

  const remote = await mountWorker(main, { host: hostFor('/srv/repo', 'ssh:box') })
  const result = await remote.request('history.load', { skip: 0, limit: 10 })
  assert.equal(result.kind, 'unavailable')
  assert.match(result.kind === 'unavailable' ? result.reason : '', /remote/i)

  const notRepo = await mountWorker(main, { host: hostFor('/') })
  assert.equal((await notRepo.request('history.load', { skip: 0, limit: 10 })).kind, 'unavailable')
})

test('history.load refuses a bad page request', async () => {
  const worker = await mountWorker(main, { host: hostFor('/') })
  for (const input of [{ skip: -1, limit: 10 }, { skip: 0, limit: 0 }, { skip: 0, limit: 5000 }, { skip: 1.5, limit: 10 }]) {
    await assert.rejects(worker.request('history.load', input), /invalid page/)
  }
})

test('history.load passes a branch filter on and refuses a malformed one', async () => {
  const repo = makeFixtureRepo()
  try {
    const worker = await mountWorker(main, { host: hostFor(repo.dir) })
    const result = history(await worker.request('history.load', { skip: 0, limit: 100, branches: ['main'] }))
    assert.equal(result.commits[0]?.subject, 'Merge feature')
    assert.ok(!result.commits.some((c) => c.subject === 'side work'))
    for (const bad of [{ branches: 'main' }, { branches: [''] }, { branches: [3] }, { remotes: 'no' }]) {
      await assert.rejects(
        worker.request('history.load', { skip: 0, limit: 10, ...bad } as never),
        /invalid (branches|remotes)/
      )
    }
  } finally {
    repo.remove()
  }
})
