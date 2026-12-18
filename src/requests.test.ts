// commit.details and file.open, through the worker as the graph view calls them.

import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { emptyDir, makeFixtureRepo } from './testing/fixture-repo'
import * as main from './worker'

function hostFor(path: string) {
  return mockHost({
    capabilities: ['workspace:read', 'workspace:write'],
    results: {
      'workspace.list': {
        workspaces: [{ id: 'w1', kind: 'worktree', name: 'repo', path, branch: 'side', hostId: 'local' }],
        truncated: false
      },
      'editor.open': { opened: true }
    }
  })
}

test('commit.details answers a commit of the named workspace', async () => {
  const repo = makeFixtureRepo()
  try {
    const worker = await mountWorker(main, { host: hostFor(repo.dir) })
    const hash = repo.git('rev-parse', 'HEAD').trim()
    const result = await worker.request('commit.details', { workspaceId: 'w1', hash })
    assert.equal(result.kind, 'details')
    assert.equal(result.kind === 'details' && result.details.message, 'side work')
  } finally {
    repo.remove()
  }
})

test('commit.details refuses a value that is not a commit hash', async () => {
  const worker = await mountWorker(main, { host: hostFor('/') })
  await assert.rejects(
    worker.request('commit.details', { workspaceId: 'w1', hash: '--output=/tmp/x' }),
    /invalid hash/
  )
})

test('commit.details explains an unknown commit instead of failing', async () => {
  const repo = makeFixtureRepo()
  try {
    const worker = await mountWorker(main, { host: hostFor(repo.dir) })
    const result = await worker.request('commit.details', { workspaceId: 'w1', hash: 'deadbeef' })
    assert.equal(result.kind, 'unavailable')
  } finally {
    repo.remove()
  }
})

test('file.open opens a repository file relative to the workspace', async () => {
  const repo = makeFixtureRepo()
  try {
    const host = hostFor(repo.dir)
    const worker = await mountWorker(main, { host })
    assert.deepEqual(await worker.request('file.open', { workspaceId: 'w1', path: 'a.txt' }), {
      kind: 'opened'
    })
    assert.deepEqual(host.callsOf('editor.open'), [{ workspaceId: 'w1', path: 'a.txt' }])
  } finally {
    repo.remove()
  }
})

test('file.open maps repository paths into a workspace that is a subfolder', async () => {
  const repo = makeFixtureRepo()
  try {
    const sub = join(repo.dir, 'pkg')
    mkdirSync(sub)
    writeFileSync(join(sub, 'x.ts'), 'x')
    const host = hostFor(sub)
    const worker = await mountWorker(main, { host })
    assert.equal((await worker.request('file.open', { workspaceId: 'w1', path: 'pkg/x.ts' })).kind, 'opened')
    assert.deepEqual(host.callsOf('editor.open'), [{ workspaceId: 'w1', path: 'x.ts' }])
    const outside = await worker.request('file.open', { workspaceId: 'w1', path: 'a.txt' })
    assert.equal(outside.kind, 'unavailable')
  } finally {
    repo.remove()
  }
})

test('file.open explains a file that no longer exists and refuses paths that climb out', async () => {
  const repo = makeFixtureRepo()
  try {
    const host = hostFor(repo.dir)
    const worker = await mountWorker(main, { host })
    const gone = await worker.request('file.open', { workspaceId: 'w1', path: 'never-there.txt' })
    assert.equal(gone.kind, 'unavailable')
    for (const path of ['../etc/passwd', '/etc/passwd', 'a/../../x', '']) {
      await assert.rejects(worker.request('file.open', { workspaceId: 'w1', path }), /invalid path/)
    }
    assert.deepEqual(host.callsOf('editor.open'), [])
  } finally {
    repo.remove()
  }
})

test('repo.wait answers changed after a commit and refuses an out-of-range timeout', async () => {
  const repo = makeFixtureRepo()
  try {
    const worker = await mountWorker(main, { host: hostFor(repo.dir) })
    const waiting = worker.request('repo.wait', { workspaceId: 'w1', timeoutMs: 10_000 })
    await new Promise((r) => setTimeout(r, 200))
    repo.git('commit', '-q', '--allow-empty', '-m', 'wake up')
    assert.deepEqual(await waiting, { kind: 'changed' })
    assert.deepEqual(await worker.request('repo.wait', { workspaceId: 'w1', timeoutMs: 60 }), {
      kind: 'timeout'
    })
    for (const timeoutMs of [0, 49, 200_000, 1.5]) {
      await assert.rejects(worker.request('repo.wait', { workspaceId: 'w1', timeoutMs }), /invalid timeoutMs/)
    }
  } finally {
    repo.remove()
  }
})

test('repo.wait answers at once when the view shows refs that have since moved', async () => {
  const repo = makeFixtureRepo()
  try {
    const worker = await mountWorker(main, { host: hostFor(repo.dir) })
    const shown = await worker.request('history.load', { workspaceId: 'w1', skip: 0, limit: 5 })
    assert.equal(shown.kind, 'history')
    const since = shown.kind === 'history' ? shown.token : ''
    repo.git('commit', '-q', '--allow-empty', '-m', 'landed between load and wait')
    const started = Date.now()
    assert.deepEqual(await worker.request('repo.wait', { workspaceId: 'w1', timeoutMs: 10_000, since }), {
      kind: 'changed'
    })
    assert.ok(Date.now() - started < 5_000)
  } finally {
    repo.remove()
  }
})

test('file.open will not follow a link out of the workspace', async () => {
  const repo = makeFixtureRepo()
  const outside = emptyDir('orca-lanes-outside-')
  try {
    writeFileSync(join(outside.dir, 'secret.txt'), 'secret')
    symlinkSync(outside.dir, join(repo.dir, 'docs'))
    const host = hostFor(repo.dir)
    const worker = await mountWorker(main, { host })
    const result = await worker.request('file.open', { workspaceId: 'w1', path: 'docs/secret.txt' })
    assert.equal(result.kind, 'unavailable')
    assert.deepEqual(host.callsOf('editor.open'), [])
  } finally {
    outside.remove()
    repo.remove()
  }
})
