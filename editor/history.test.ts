import { assert, test } from 'orca/testing'
import type { Commit } from '../src/core/gitlog'
import type { HistoryResult } from '../src/protocol'
import { fetchPages, type Loaded, type PageRequest } from './history'

const commit = (n: number): Commit => ({
  hash: `c${n}`,
  parents: [],
  author: 'A',
  email: 'a@x',
  time: n,
  subject: `s${n}`
})

/** A fake worker over `total` commits; `tokenAt` may change the token per call. */
function fakeWorker(total: number, tokenAt: (call: number) => string = () => 't1') {
  const calls: { skip: number; limit: number }[] = []
  const request: PageRequest = async (skip, limit) => {
    calls.push({ skip, limit })
    const commits = Array.from({ length: Math.max(0, Math.min(limit, total - skip)) }, (_, i) => commit(skip + i))
    const result: HistoryResult = {
      kind: 'history',
      workspaceId: 'w',
      repoPath: '/r',
      head: { hash: 'c0', branch: 'main' },
      refs: [],
      commits,
      hasMore: skip + commits.length < total,
      token: tokenAt(calls.length)
    }
    return result
  }
  return { calls, request }
}

const loadedOf = (fetched: Awaited<ReturnType<typeof fetchPages>>): Loaded => {
  if (fetched.kind !== 'loaded') throw new Error(`expected loaded, got ${fetched.kind}`)
  return fetched.loaded
}

test('a refresh reads as many commits as were loaded before, in pages of at most 1000', async () => {
  const { calls, request } = fakeWorker(2500)
  const loaded = loadedOf(await fetchPages(request, 1500, null))
  assert.equal(loaded.commits.length, 1500)
  assert.equal(loaded.fetched, 1500)
  assert.equal(loaded.hasMore, true)
  assert.deepEqual(calls, [
    { skip: 0, limit: 1000 },
    { skip: 1000, limit: 500 }
  ])
})

test('loading more continues after what is already loaded', async () => {
  const { calls, request } = fakeWorker(400)
  const first = loadedOf(await fetchPages(request, 300, null))
  const both = loadedOf(await fetchPages(request, 600, first))
  assert.equal(both.commits.length, 400)
  assert.equal(both.hasMore, false)
  assert.deepEqual(calls.at(-1), { skip: 300, limit: 300 })
})

test('a short history stops at its end', async () => {
  const { calls, request } = fakeWorker(5)
  assert.equal(loadedOf(await fetchPages(request, 300, null)).commits.length, 5)
  assert.equal(calls.length, 1)
})

test('refs moving between pages is reported so the view starts over', async () => {
  const { request } = fakeWorker(2000, (call) => (call === 1 ? 't1' : 't2'))
  assert.deepEqual(await fetchPages(request, 1500, null), { kind: 'moved' })
})

test('an unavailable answer passes through', async () => {
  const request: PageRequest = async () => ({ kind: 'unavailable', reason: 'gone' })
  assert.deepEqual(await fetchPages(request, 300, null), { kind: 'unavailable', reason: 'gone' })
})
