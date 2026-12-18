import { assert, test } from 'orca/testing'
import type { Ref } from '../core/gitlog'
import { labelsByHash } from './labels'

const refs: Ref[] = [
  { hash: 'h1', name: 'origin/main', kind: 'remote', remote: 'origin' },
  { hash: 'h1', name: 'v1', kind: 'tag' },
  { hash: 'h1', name: 'main', kind: 'branch' },
  { hash: 'h1', name: 'upstream/main', kind: 'remote', remote: 'upstream' },
  { hash: 'h1', name: 'zeta', kind: 'branch' },
  { hash: 'h2', name: 'origin/feature', kind: 'remote', remote: 'origin' },
  { hash: 'h3', name: 'stash', kind: 'stash' }
]

test('a remote whose name has a slash still merges into the local branch label', () => {
  const labels = labelsByHash(
    [
      { hash: 'h1', name: 'main', kind: 'branch' },
      { hash: 'h1', name: 'team/origin/main', kind: 'remote', remote: 'team/origin' }
    ],
    { hash: 'h1', branch: 'main' }
  )
  assert.deepEqual(labels.get('h1'), [
    { kind: 'branch', name: 'main', remotes: ['team/origin'], head: true }
  ])
})

test('a branch absorbs remotes of the same name on the same commit, HEAD first', () => {
  const labels = labelsByHash(refs, { hash: 'h1', branch: 'zeta' })
  assert.deepEqual(labels.get('h1'), [
    { kind: 'branch', name: 'zeta', remotes: [], head: true },
    { kind: 'branch', name: 'main', remotes: ['origin', 'upstream'], head: false },
    { kind: 'tag', name: 'v1' }
  ])
  assert.deepEqual(labels.get('h2'), [{ kind: 'remote', name: 'origin/feature' }])
  assert.deepEqual(labels.get('h3'), [{ kind: 'stash', name: 'stash' }])
})

test('a detached HEAD gets a HEAD label of its own', () => {
  const labels = labelsByHash([], { hash: 'h9', branch: null })
  assert.deepEqual(labels.get('h9'), [{ kind: 'head', name: 'HEAD' }])
})
