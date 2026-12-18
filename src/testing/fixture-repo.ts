// A throwaway repository for tests: two branches joined by a merge, an annotated tag on the
// merge, a side branch with one commit, and a stash.

import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export interface FixtureRepo {
  readonly dir: string
  git(...args: string[]): string
  remove(): void
}

const ISOLATED_ENV = {
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 't@example.com',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 't@example.com',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1'
}

export function emptyDir(prefix = 'orca-lanes-empty-'): { dir: string; remove(): void } {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  return { dir, remove: () => rmSync(dir, { recursive: true, force: true }) }
}

export function makeFixtureRepo(): FixtureRepo {
  const { dir, remove } = emptyDir('orca-lanes-')
  const git = (...args: string[]): string =>
    execFileSync('git', args, { cwd: dir, env: { ...process.env, ...ISOLATED_ENV }, encoding: 'utf8' })
  const commit = (file: string, message: string): void => {
    writeFileSync(join(dir, file), message)
    git('add', file)
    git('commit', '-q', '-m', message)
  }
  git('init', '-q', '-b', 'main')
  commit('a.txt', 'root')
  commit('a.txt', 'second')
  git('checkout', '-q', '-b', 'feature')
  commit('f.txt', 'feature one')
  commit('f.txt', 'feature two')
  git('checkout', '-q', 'main')
  commit('b.txt', 'main work')
  git('merge', '-q', '--no-ff', '-m', 'Merge feature', 'feature')
  git('tag', '-a', 'v1', '-m', 'release')
  git('checkout', '-q', '-b', 'side', 'HEAD~1')
  commit('s.txt', 'side work')
  writeFileSync(join(dir, 's.txt'), 'dirty')
  git('stash', '-q')
  return { dir, git, remove }
}
