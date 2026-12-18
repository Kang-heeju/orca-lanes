// Runs git in a repository and returns what it prints. Arguments go straight to git
// (no shell), so nothing in them is interpreted.

import { execFile } from 'node:child_process'

const MAX_OUTPUT_BYTES = 64 * 1024 * 1024

export class GitError extends Error {
  constructor(
    readonly args: readonly string[],
    readonly stderr: string,
    readonly exitCode: number | null
  ) {
    super(`git ${args[0] ?? ''} failed${exitCode === null ? '' : ` (exit ${exitCode})`}: ${stderr.trim()}`)
    this.name = 'GitError'
  }
}

export interface RunOptions {
  readonly signal?: AbortSignal
}

export function runGit(cwd: string, args: readonly string[], options: RunOptions = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      'git',
      // -c core.quotepath=off keeps non-ASCII paths readable; no pager, no colors.
      ['-c', 'core.quotepath=off', '--no-pager', ...args],
      { cwd, maxBuffer: MAX_OUTPUT_BYTES, signal: options.signal, encoding: 'utf8' },
      (error, stdout, stderr) => {
        if (error) {
          const code = typeof error.code === 'number' ? error.code : null
          reject(new GitError(args, stderr || error.message, code))
          return
        }
        resolve(stdout)
      }
    )
  })
}
