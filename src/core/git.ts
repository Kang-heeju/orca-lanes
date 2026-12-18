// Runs git in a repository and returns what it prints. Arguments go straight to git (no
// shell), so nothing in them is interpreted. Agents often run git in the same repository, so
// git is told never to prompt and never to take optional locks.

import { execFile } from 'node:child_process'

const MAX_OUTPUT_BYTES = 64 * 1024 * 1024
const DEFAULT_TIMEOUT_MS = 30_000

export class GitError extends Error {
  constructor(
    readonly args: readonly string[],
    readonly stderr: string,
    readonly exitCode: number | null
  ) {
    super(
      `git ${args[0] ?? ''} failed${exitCode === null ? '' : ` (exit ${exitCode})`}: ${stderr.trim()}`
    )
    this.name = 'GitError'
  }
}

export interface RunOptions {
  readonly signal?: AbortSignal
  readonly timeoutMs?: number
  /** Written to git's stdin, for commands such as `log --stdin`. */
  readonly input?: string
}

/** The caller's environment without GIT_* overrides, plus settings that keep git unattended. */
export function gitEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const kept = Object.fromEntries(Object.entries(base).filter(([name]) => !name.startsWith('GIT_')))
  return {
    ...kept,
    GIT_TERMINAL_PROMPT: '0',
    GIT_OPTIONAL_LOCKS: '0',
    GIT_ASKPASS: 'echo',
    SSH_ASKPASS: 'echo',
    GIT_EDITOR: 'true',
    GIT_SEQUENCE_EDITOR: 'true',
    GIT_PAGER: 'cat'
  }
}

export function runGit(
  cwd: string,
  args: readonly string[],
  options: RunOptions = {}
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      'git',
      // core.quotepath=off keeps non-ASCII paths readable.
      ['-c', 'core.quotepath=off', '--no-pager', ...args],
      {
        cwd,
        env: gitEnv(),
        maxBuffer: MAX_OUTPUT_BYTES,
        timeout: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        signal: options.signal,
        encoding: 'utf8'
      },
      (error, stdout, stderr) => {
        if (error) {
          const code = typeof error.code === 'number' ? error.code : null
          reject(new GitError(args, stderr || error.message, code))
          return
        }
        resolve(stdout)
      }
    )
    // Always close stdin, so a command that reads it never waits for more.
    child.stdin?.on('error', () => {
      // git may exit before reading everything; the exit status reports what went wrong.
    })
    child.stdin?.end(options.input ?? '')
  })
}
