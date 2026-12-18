// One commit's details: who and when, the full message, and the files it changed compared with
// its first parent (merges are shown against the branch they were merged into).

const DETAIL_FIELDS = ['%H', '%P', '%an', '%ae', '%at', '%cn', '%ce', '%ct', '%B'] as const

/** `git show -s -z --format` value: NUL between fields (commit text never holds NUL). */
export const DETAILS_FORMAT = DETAIL_FIELDS.join('%x00')

export interface Person {
  readonly name: string
  readonly email: string
  /** Unix seconds. */
  readonly time: number
}

export interface CommitInfo {
  readonly hash: string
  readonly parents: readonly string[]
  readonly author: Person
  readonly committer: Person
  /** Subject and body, without trailing blank lines. */
  readonly message: string
}

/** `A` added, `M` modified, `D` deleted, `R` renamed, `C` copied, `T` type changed. */
export type FileStatus = 'A' | 'M' | 'D' | 'R' | 'C' | 'T' | 'U' | 'X'

export interface StatusEntry {
  readonly status: FileStatus
  readonly path: string
  readonly oldPath?: string
}

export interface CountEntry {
  readonly path: string
  /** Null for a binary file. */
  readonly additions: number | null
  readonly deletions: number | null
}

export type ChangedFile = StatusEntry & Omit<CountEntry, 'path'>

export interface CommitDetails extends CommitInfo {
  readonly files: readonly ChangedFile[]
}

export function isCommitHash(value: string): boolean {
  return /^[0-9a-f]{7,64}$/.test(value)
}

export function detailsArgs(hash: string): string[] {
  // ^{commit} peels a tag to its commit and makes git refuse a tree or blob.
  return ['show', '-s', '-z', '--no-color', `--format=${DETAILS_FORMAT}`, `${hash}^{commit}`]
}

export function diffArgs(
  mode: '--numstat' | '--name-status',
  hash: string,
  parents: readonly string[]
): string[] {
  const base = ['diff-tree', '-r', '-z', '-M', '--no-commit-id', mode]
  const [first] = parents
  return first === undefined ? [...base, '--root', hash] : [...base, first, hash]
}

export function parseDetails(output: string): CommitInfo {
  const fields = output.replace(/\0$/, '').split('\0')
  if (fields.length !== DETAIL_FIELDS.length) {
    throw new Error(`malformed git show output: ${fields.length} fields`)
  }
  const [hash, parents, an, ae, at, cn, ce, ct, message] = fields as [
    string,
    string,
    string,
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
    author: { name: an, email: ae, time: Number(at) },
    committer: { name: cn, email: ce, time: Number(ct) },
    message: message.replace(/\s+$/, '')
  }
}

const tokensOf = (output: string): string[] => {
  const tokens = output.split('\0')
  if (tokens[tokens.length - 1] === '') tokens.pop()
  return tokens
}

export function parseNameStatus(output: string): StatusEntry[] {
  const tokens = tokensOf(output)
  const entries: StatusEntry[] = []
  for (let i = 0; i < tokens.length; ) {
    const status = (tokens[i] ?? '').charAt(0) as FileStatus
    if (status === 'R' || status === 'C') {
      entries.push({ status, oldPath: tokens[i + 1] ?? '', path: tokens[i + 2] ?? '' })
      i += 3
    } else {
      entries.push({ status, path: tokens[i + 1] ?? '' })
      i += 2
    }
  }
  return entries
}

export function parseNumstat(output: string): CountEntry[] {
  const tokens = tokensOf(output)
  const entries: CountEntry[] = []
  for (let i = 0; i < tokens.length; ) {
    // Split on the first two tabs only: a path may contain tabs itself.
    const match = /^([^\t]*)\t([^\t]*)\t([\s\S]*)$/.exec(tokens[i] ?? '')
    const [, added = '', deleted = '', path = ''] = match ?? []
    const count = (n: string): number | null => (n === '-' ? null : Number(n))
    if (path === '') {
      // A rename or copy: the old and new paths follow as their own fields.
      entries.push({ path: tokens[i + 2] ?? '', additions: count(added), deletions: count(deleted) })
      i += 3
    } else {
      entries.push({ path, additions: count(added), deletions: count(deleted) })
      i += 1
    }
  }
  return entries
}

export function mergeFileStats(
  statuses: readonly StatusEntry[],
  counts: readonly CountEntry[]
): ChangedFile[] {
  const byPath = new Map(counts.map((c) => [c.path, c]))
  return statuses.map((entry) => {
    const count = byPath.get(entry.path)
    return { ...entry, additions: count?.additions ?? null, deletions: count?.deletions ?? null }
  })
}
