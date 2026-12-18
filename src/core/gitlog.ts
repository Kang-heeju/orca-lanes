// Builds the git commands the graph needs and parses what they print.
//
// Commit text may hold any byte but NUL, so `git log` separates fields and commits with NUL
// (`-z`). Ref names cannot hold control characters, so `for-each-ref` uses the unit separator.

const LOG_FIELDS = ['%H', '%P', '%an', '%ae', '%at', '%s'] as const
const REF_FIELD = '\x1f'

/** `git log -z --format` value: NUL between fields; `-z` ends each commit with NUL. */
export const LOG_FORMAT = LOG_FIELDS.join('%x00')

/** `git for-each-ref --format` value: object, peeled object (annotated tags), ref name. */
export const REFS_FORMAT = '%(objectname)%1f%(*objectname)%1f%(refname)'

export interface Commit {
  readonly hash: string
  readonly parents: readonly string[]
  readonly author: string
  readonly email: string
  /** Author time, Unix seconds. */
  readonly time: number
  readonly subject: string
}

export type Ref =
  | {
      /** The commit the ref points at (annotated tags are peeled). */
      readonly hash: string
      /** Short name: `main`, `v1.0`, `stash`. */
      readonly name: string
      readonly kind: 'branch' | 'tag' | 'stash'
    }
  | {
      readonly hash: string
      /** `origin/main`. */
      readonly name: string
      readonly kind: 'remote'
      /** The remote's own name, which may contain slashes: `origin`. */
      readonly remote: string
    }

export type RefKind = Ref['kind']

export interface LogPage {
  readonly limit: number
  readonly skip: number
}

/** `git log` over the revisions written to its stdin (see `revisionsInput`). */
export function logArgs({ limit, skip }: LogPage): string[] {
  const page = skip > 0 ? [`--max-count=${limit}`, `--skip=${skip}`] : [`--max-count=${limit}`]
  return ['log', '--topo-order', '--no-color', '-z', `--format=${LOG_FORMAT}`, ...page, '--stdin']
}

export function refsArgs(): string[] {
  return ['for-each-ref', `--format=${REFS_FORMAT}`]
}

export interface BranchFilter {
  /**
   * Branch names to start from, local (`main`) or remote (`origin/main`). Left out, the graph
   * starts from every branch, tag and HEAD.
   */
  readonly branches?: readonly string[]
  /** Whether remote branches are included when no branches are chosen. Defaults to true. */
  readonly remotes?: boolean
}

/**
 * The commits the graph starts from: by default every branch, remote branch and tag, and HEAD;
 * with chosen branches, only those. Pinning them keeps pages consistent with the refs they were
 * read with, and leaves out what `--all` would add (notes, the stash's internal commits, other
 * worktrees' detached HEADs).
 */
export function revisionsInput(
  refs: readonly Ref[],
  headHash: string | null,
  filter: BranchFilter = {}
): string {
  const { branches, remotes = true } = filter
  const hashes =
    branches === undefined
      ? [
          ...refs
            .filter((r) => r.kind !== 'stash' && (remotes || r.kind !== 'remote'))
            .map((r) => r.hash),
          ...(headHash === null ? [] : [headHash])
        ]
      : refs
          .filter((r) => (r.kind === 'branch' || r.kind === 'remote') && branches.includes(r.name))
          .map((r) => r.hash)
  return [...new Set(hashes)].map((hash) => `${hash}\n`).join('')
}

export function parseLog(output: string): Commit[] {
  const tokens = output.split('\0')
  // -z ends the last commit with NUL too, which leaves one empty token.
  if (tokens[tokens.length - 1] === '') tokens.pop()
  if (tokens.length % LOG_FIELDS.length !== 0) {
    throw new Error(
      `malformed git log output: ${tokens.length} fields is not a multiple of ${LOG_FIELDS.length}`
    )
  }
  const commits: Commit[] = []
  for (let i = 0; i < tokens.length; i += LOG_FIELDS.length) {
    const [hash, parents, author, email, time, subject] = tokens.slice(
      i,
      i + LOG_FIELDS.length
    ) as [string, string, string, string, string, string]
    commits.push({
      hash,
      parents: parents === '' ? [] : parents.split(' '),
      author,
      email,
      time: Number(time),
      subject
    })
  }
  return commits
}

export function parseRefs(output: string, remotes: readonly string[]): Ref[] {
  // Longest first, so `team/origin` wins over `team` for `team/origin/main`.
  const byLength = [...remotes].sort((a, b) => b.length - a.length)
  return output
    .split('\n')
    .filter((line) => line.length > 0)
    .map((line) => parseRef(line, byLength))
    .filter((ref): ref is Ref => ref !== null)
}

function parseRef(line: string, remotes: readonly string[]): Ref | null {
  const [object = '', peeled = '', refname = ''] = line.split(REF_FIELD)
  const hash = peeled !== '' ? peeled : object
  if (refname === 'refs/stash') return { hash, name: 'stash', kind: 'stash' }
  if (refname.startsWith('refs/heads/')) {
    return { hash, name: refname.slice('refs/heads/'.length), kind: 'branch' }
  }
  if (refname.startsWith('refs/tags/')) {
    return { hash, name: refname.slice('refs/tags/'.length), kind: 'tag' }
  }
  if (!refname.startsWith('refs/remotes/')) return null
  const name = refname.slice('refs/remotes/'.length)
  const remote = remotes.find((r) => name.startsWith(`${r}/`)) ?? name.split('/')[0] ?? ''
  // <remote>/HEAD only mirrors the remote's default branch, so it is left out.
  if (name === `${remote}/HEAD`) return null
  return { hash, name, kind: 'remote', remote }
}
