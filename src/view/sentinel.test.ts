import { assert, test } from 'orca/testing'
import {
  EXCLUDE_LINE,
  SENTINEL_DIR,
  SENTINEL_NAME,
  decodeSentinel,
  encodeSentinel,
  excludeAddition
} from './sentinel'

test('the sentinel names its workspace and round-trips', () => {
  const text = encodeSentinel({ workspaceId: 'repo::/a/b' })
  assert.equal(decodeSentinel(text), 'repo::/a/b')
})

test('a sentinel that is not ours decodes to null', () => {
  for (const text of ['', 'hello', '{}', '{"workspaceId":3}', '{"kind":"other","workspaceId":"x"}']) {
    assert.equal(decodeSentinel(text), null, text)
  }
})

test('the sentinel lives in a hidden folder, ignored at any depth, and the tab reads Git Graph', () => {
  assert.equal(SENTINEL_DIR, '.orca-lanes')
  assert.equal(SENTINEL_NAME, 'Git Graph')
  // Not anchored, so it also matches when the workspace is a subfolder of the repository.
  assert.equal(EXCLUDE_LINE, '.orca-lanes/')
})

test('excludeAddition is the text to append, or null when the folder is already ignored', () => {
  assert.equal(excludeAddition(''), '.orca-lanes/\n')
  assert.equal(excludeAddition('*.log\n'), '.orca-lanes/\n')
  assert.equal(excludeAddition('*.log'), '\n.orca-lanes/\n')
  assert.equal(excludeAddition('*.log\n.orca-lanes/\n'), null)
  assert.equal(excludeAddition('  .orca-lanes/  \n'), null)
})
