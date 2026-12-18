import { assert, test } from 'orca/testing'
import { EXCLUDE_LINE, SENTINEL_DIR, SENTINEL_NAME, decodeSentinel, encodeSentinel, withExclude } from './sentinel'

test('the sentinel names its workspace and round-trips', () => {
  const text = encodeSentinel({ workspaceId: 'repo::/a/b' })
  assert.equal(decodeSentinel(text), 'repo::/a/b')
})

test('a sentinel that is not ours decodes to null', () => {
  for (const text of ['', 'hello', '{}', '{"workspaceId":3}', '{"kind":"other","workspaceId":"x"}']) {
    assert.equal(decodeSentinel(text), null, text)
  }
})

test('the sentinel lives in a hidden folder and the tab reads Git Graph', () => {
  assert.equal(SENTINEL_DIR, '.orca-lanes')
  assert.equal(SENTINEL_NAME, 'Git Graph')
  assert.equal(EXCLUDE_LINE, '/.orca-lanes/')
})

test('withExclude adds the line once and keeps what was there', () => {
  assert.equal(withExclude(''), '/.orca-lanes/\n')
  assert.equal(withExclude('# git ls-files --others\n*.log\n'), '# git ls-files --others\n*.log\n/.orca-lanes/\n')
  assert.equal(withExclude('*.log'), '*.log\n/.orca-lanes/\n')
  assert.equal(withExclude('*.log\n/.orca-lanes/\n'), null)
})
