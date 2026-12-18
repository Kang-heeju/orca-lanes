import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { assert, test } from 'orca/testing'
import { makeFixtureRepo } from '../testing/fixture-repo'
import { readCommitDetails } from './commit'

test('details of a merge list what it brought in compared with its first parent', async () => {
  const repo = makeFixtureRepo()
  try {
    const merge = repo.git('rev-parse', 'v1^{commit}').trim()
    const details = await readCommitDetails(repo.dir, merge)
    assert.equal(details.message, 'Merge feature')
    assert.equal(details.parents.length, 2)
    assert.equal(details.author.name, 'Test')
    assert.deepEqual(details.files, [{ status: 'A', path: 'f.txt', additions: 1, deletions: 0 }])
  } finally {
    repo.remove()
  }
})

test('details of a root commit list every file it added', async () => {
  const repo = makeFixtureRepo()
  try {
    const root = repo.git('rev-list', '--max-parents=0', 'HEAD').trim()
    const details = await readCommitDetails(repo.dir, root)
    assert.deepEqual(details.parents, [])
    assert.deepEqual(details.files, [{ status: 'A', path: 'a.txt', additions: 1, deletions: 0 }])
  } finally {
    repo.remove()
  }
})

test('details show renames, binary files and a multi-line message', async () => {
  const repo = makeFixtureRepo()
  try {
    repo.git('checkout', '-q', 'main')
    repo.git('mv', 'a.txt', 'renamed file.txt')
    writeFileSync(join(repo.dir, 'blob.bin'), Buffer.from([0, 1, 2, 0, 255]))
    repo.git('add', 'blob.bin')
    repo.git('commit', '-q', '-m', 'Rename and add binary', '-m', 'Second paragraph.')
    const details = await readCommitDetails(repo.dir, repo.git('rev-parse', 'HEAD').trim())
    assert.equal(details.message, 'Rename and add binary\n\nSecond paragraph.')
    assert.deepEqual(
      [...details.files].sort((a, b) => a.path.localeCompare(b.path)),
      [
        { status: 'A', path: 'blob.bin', additions: null, deletions: null },
        { status: 'R', path: 'renamed file.txt', oldPath: 'a.txt', additions: 0, deletions: 0 }
      ]
    )
  } finally {
    repo.remove()
  }
})

test('readCommitDetails refuses anything but a commit hash', async () => {
  await assert.rejects(readCommitDetails('/', '--output=/tmp/x'), /not a commit hash/)
})

test('details count lines for a path that contains a tab', async () => {
  const repo = makeFixtureRepo()
  try {
    repo.git('checkout', '-q', 'main')
    writeFileSync(join(repo.dir, 'tab\tname.txt'), 'one\ntwo\n')
    repo.git('add', '-A')
    repo.git('commit', '-q', '-m', 'tabbed')
    const details = await readCommitDetails(repo.dir, repo.git('rev-parse', 'HEAD').trim())
    assert.deepEqual(details.files, [{ status: 'A', path: 'tab\tname.txt', additions: 2, deletions: 0 }])
  } finally {
    repo.remove()
  }
})

test('an annotated tag hash shows the commit it tags, not the tag', async () => {
  const repo = makeFixtureRepo()
  try {
    const tagObject = repo.git('rev-parse', 'v1').trim()
    const details = await readCommitDetails(repo.dir, tagObject)
    // Peeled to the tagged commit, the merge.
    assert.equal(details.message, 'Merge feature')
  } finally {
    repo.remove()
  }
})
