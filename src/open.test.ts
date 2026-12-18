import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { emptyDir, makeFixtureRepo } from './testing/fixture-repo'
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
const excludeOf = (repoDir: string): string => readFileSync(join(repoDir, '.git', 'info', 'exclude'), 'utf8')

async function open(id: string, path: string) {
  const host = hostFor(id, path)
  const worker = await mountWorker(main, { host, commands: ['lanes.open'] })
  const message = await worker.command('lanes.open')
  return { host, worker, message }
}

test('lanes.open writes the sentinel, hides it from git and opens it', async () => {
  const repo = makeFixtureRepo()
  try {
    writeFileSync(join(repo.dir, '.git', 'info', 'exclude'), '# mine\n*.log')
    const { host, worker, message } = await open('w1', repo.dir)
    assert.equal(message, undefined)
    assert.equal(decodeSentinel(readFileSync(sentinelPath(repo.dir), 'utf8')), 'w1')
    assert.deepEqual(host.callsOf('editor.open'), [{ workspaceId: 'w1', path: '.orca-lanes/Git Graph' }])
    // git does not see the sentinel, so it never shows up as a change.
    assert.equal(repo.git('status', '--porcelain', '--untracked-files=all').trim(), '')
    // What was in the exclude file stays, and the line is added once.
    await worker.command('lanes.open')
    assert.equal(excludeOf(repo.dir), '# mine\n*.log\n.orca-lanes/\n')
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
    await open('w2', linked)
    assert.equal(decodeSentinel(readFileSync(sentinelPath(linked), 'utf8')), 'w2')
    assert.match(excludeOf(repo.dir), /^\.orca-lanes\/$/m)
    assert.equal(repo.git('-C', linked, 'status', '--porcelain', '--untracked-files=all').trim(), '')
  } finally {
    repo.git('worktree', 'remove', '--force', linked)
    repo.remove()
  }
})

test('lanes.open hides the sentinel when the workspace is a subfolder of the repository', async () => {
  const repo = makeFixtureRepo()
  try {
    const sub = join(repo.dir, 'sub')
    mkdirSync(sub)
    await open('w3', sub)
    assert.equal(repo.git('status', '--porcelain', '--untracked-files=all').trim(), '')
  } finally {
    repo.remove()
  }
})

test('lanes.open never overwrites a tracked file at the sentinel path', async () => {
  const repo = makeFixtureRepo()
  try {
    mkdirSync(join(repo.dir, '.orca-lanes'))
    writeFileSync(sentinelPath(repo.dir), 'tracked content')
    repo.git('add', '-f', '.orca-lanes')
    repo.git('commit', '-q', '-m', 'track it')
    const { host, message } = await open('w4', repo.dir)
    assert.match(String(message), /tracked/)
    assert.equal(readFileSync(sentinelPath(repo.dir), 'utf8'), 'tracked content')
    assert.deepEqual(host.callsOf('editor.open'), [])
  } finally {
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

  const folder = emptyDir()
  try {
    const { message } = await open('w5', folder.dir)
    assert.match(String(message), /not a Git repository/)
  } finally {
    folder.remove()
  }
})
