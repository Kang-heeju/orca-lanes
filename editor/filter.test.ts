import { assert, test } from 'orca/testing'
import { SHOW_ALL, summary, toggled } from './filter'

test('the button sums up the chosen branches', () => {
  assert.equal(summary(SHOW_ALL), 'Show All')
  assert.equal(summary({ branches: ['main'], remotes: true }), 'main')
  assert.equal(summary({ branches: ['main', 'dev'], remotes: true }), 'main, dev')
  assert.equal(summary({ branches: ['main', 'dev', 'x'], remotes: true }), 'main +2')
  assert.equal(summary({ branches: [], remotes: true }), 'None')
})

test('ticking a branch from Show All shows just that branch, and unticking the last shows all', () => {
  const one = toggled(SHOW_ALL, 'main', true)
  assert.deepEqual(one, { branches: ['main'], remotes: true })
  const two = toggled(one, 'origin/dev', true)
  assert.deepEqual(two.branches, ['main', 'origin/dev'])
  assert.deepEqual(toggled(two, 'main', false).branches, ['origin/dev'])
  assert.deepEqual(toggled(one, 'main', false), SHOW_ALL)
  // Ticking twice does not list a branch twice.
  assert.deepEqual(toggled(one, 'main', true).branches, ['main'])
})
