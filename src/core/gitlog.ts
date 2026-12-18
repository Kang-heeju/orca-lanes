// Builds the git commands the graph needs and parses what they print.
// Fields are split by the ASCII unit separator (0x1f) and records by the record
// separator (0x1e): neither appears in commit subjects, names or ref names.

const FIELD = '\x1f'
const RECORD = '\x1e'

const LOG_FIELDS = ['%H', '%P', '%an', '%ae', '%at', '%s'] as const

/** `git log --format` value: one record per commit. */
export const LOG_FORMAT = LOG_FIELDS.join('%x1f') + '%x1e'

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

export type RefKind = 'branch' | 'remote' | 'tag' | 'stash'

export interface Ref {
  /** The commit the ref points at (annotated tags are peeled). */
  readonly hash: string
  /** Short name: `main`, `origin/main`, `v1.0`, `stash`. */
  readonly name: string
  readonly kind: RefKind
}

export interface LogPage {
  readonly limit: number
  readonly skip: number
}

export function logArgs({ limit, skip }: LogPage): string[] {
  const args = [
    'log',
    '--all',
    '--topo-order',
    '--no-color',
    `--format=${LOG_FORMAT}`,
    `--max-count=${limit}`
  ]
  return skip > 0 ? [...args, `--skip=${skip}`] : args
}

export function refsArgs(): string[] {
  return ['for-each-ref', `--format=${REFS_FORMAT}`]
}

export function parseLog(output: string): Commit[] {
  return output
    .split(RECORD)
    .map((chunk) => chunk.replace(/^\n/, ''))
    .filter((chunk) => chunk.length > 0)
    .map(parseCommit)
}

function parseCommit(raw: string): Commit {
  const fields = raw.split(FIELD)
  if (fields.length !== LOG_FIELDS.length) {
    throw new Error(
      `malformed git log record: expected ${LOG_FIELDS.length} fields, got ${fields.length}`
    )
  }
  const [hash, parents, author, email, time, subject] = fields as [
    string,
    string,
    string,
    string,
    string,
    string
  ]
  return {
    hash,
    parents: parents === '' ? [] : parents.split(' '),
    author,
    email,
    time: Number(time),
    subject
  }
}

const REF_PREFIXES: readonly (readonly [string, RefKind])[] = [
  ['refs/heads/', 'branch'],
  ['refs/remotes/', 'remote'],
  ['refs/tags/', 'tag']
]

export function parseRefs(output: string): Ref[] {
  return output
    .split('\n')
    .filter((line) => line.length > 0)
    .map(parseRef)
    .filter((ref): ref is Ref => ref !== null)
}

function parseRef(line: string): Ref | null {
  const [object = '', peeled = '', refname = ''] = line.split(FIELD)
  const hash = peeled !== '' ? peeled : object
  if (refname === 'refs/stash') return { hash, name: 'stash', kind: 'stash' }
  const match = REF_PREFIXES.find(([prefix]) => refname.startsWith(prefix))
  if (!match) return null
  const [prefix, kind] = match
  const name = refname.slice(prefix.length)
  // origin/HEAD only mirrors the remote's default branch, so it is left out.
  if (kind === 'remote' && name.endsWith('/HEAD')) return null
  return { hash, name, kind }
}
