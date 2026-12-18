import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { makeFixtureRepo } from './testing/fixture-repo'
import { decodeSentinel } from './view/sentinel'
import * as main from './worker'

function hostFor(id: string, path: string) {
  return mockHost({
    capabilities: ['workspace:read', 'workspace:write'],
    results: {
      'workspace.readContext': { workspaceId: id, branch: 'main', displayName: 'repo', terminals: [] },
      'workspace.list': {
        workspaces: [{ id, kind: 'worktree', name: 'repo', path, branch: 'main', hostId: 'local' }],
        truncated: false
      },
      'editor.open': { opened: true }
    }
  })
}

const sentinelPath = (dir: string): string => join(dir, '.orca-lanes', 'Git Graph')

test('lanes.open writes the sentinel, hides it from git and opens it', async () => {
  const repo = makeFixtureRepo()
  try {
    const host = hostFor('w1', repo.dir)
    const worker = await mountWorker(main, { host, commands: ['lanes.open'] })
    await worker.command('lanes.open')
    assert.equal(decodeSentinel(readFileSync(sentinelPath(repo.dir), 'utf8')), 'w1')
    assert.deepEqual(host.callsOf('editor.open'), [
      { workspaceId: 'w1', path: '.orca-lanes/Git Graph' }
    ])
    // git does not see the sentinel, so it never shows up as a change.
    assert.equal(repo.git('status', '--porcelain', '--untracked-files=all').trim(), '')

    await worker.command('lanes.open')
    const exclude = readFileSync(join(repo.dir, '.git', 'info', 'exclude'), 'utf8')
    assert.equal(exclude.split('\n').filter((l) => l === '/.orca-lanes/').length, 1)
    assert.deepEqual(worker.refusals, [])
  } finally {
    repo.remove()
  }
})

test('lanes.open hides the sentinel in a linked worktree through the shared exclude file', async () => {
  const repo = makeFixtureRepo()
  const linked = `${repo.dir}-linked`
  try {
    repo.git('worktree', 'add', '-q', linked, 'feature')
    const worker = await mountWorker(main, { host: hostFor('w2', linked), commands: ['lanes.open'] })
    await worker.command('lanes.open')
    assert.equal(decodeSentinel(readFileSync(sentinelPath(linked), 'utf8')), 'w2')
    assert.match(readFileSync(join(repo.dir, '.git', 'info', 'exclude'), 'utf8'), /^\/\.orca-lanes\/$/m)
  } finally {
    repo.git('worktree', 'remove', '--force', linked)
    repo.remove()
  }
})

test('lanes.open says why when there is no local repository to show', async () => {
  const none = mockHost({
    capabilities: ['workspace:read', 'workspace:write'],
    results: { 'workspace.readContext': null }
  })
  const worker = await mountWorker(main, { host: none, commands: ['lanes.open'] })
  assert.match(String(await worker.command('lanes.open')), /No workspace is focused/)
  assert.deepEqual(none.callsOf('editor.open'), [])
})
