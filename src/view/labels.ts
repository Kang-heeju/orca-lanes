// The ref labels drawn before a commit's subject.

import type { Ref } from '../core/gitlog'
import type { Head } from '../protocol'

export type Label =
  | {
      readonly kind: 'branch'
      readonly name: string
      /** Remotes whose branch of the same name points at the same commit. */
      readonly remotes: readonly string[]
      readonly head: boolean
    }
  | { readonly kind: 'remote' | 'tag' | 'stash' | 'head'; readonly name: string }

const ORDER: Record<Label['kind'], number> = { head: 0, branch: 1, remote: 2, tag: 3, stash: 4 }

function splitRemote(name: string): { remote: string; branch: string } {
  const slash = name.indexOf('/')
  return { remote: name.slice(0, slash), branch: name.slice(slash + 1) }
}

function labelsFor(refs: readonly Ref[], head: Head, hash: string): Label[] {
  const branches = new Set(refs.filter((r) => r.kind === 'branch').map((r) => r.name))
  const labels: Label[] = refs.flatMap((ref): Label[] => {
    if (ref.kind === 'branch') {
      const remotes = refs
        .filter((r) => r.kind === 'remote' && splitRemote(r.name).branch === ref.name)
        .map((r) => splitRemote(r.name).remote)
        .sort()
      return [{ kind: 'branch', name: ref.name, remotes, head: head.branch === ref.name }]
    }
    if (ref.kind === 'remote' && branches.has(splitRemote(ref.name).branch)) return []
    return [{ kind: ref.kind, name: ref.name }]
  })
  if (head.hash === hash && head.branch === null) labels.push({ kind: 'head', name: 'HEAD' })
  const rank = (l: Label): number => (l.kind === 'branch' && l.head ? -1 : ORDER[l.kind])
  return labels.sort((a, b) => rank(a) - rank(b))
}

export function labelsByHash(refs: readonly Ref[], head: Head): Map<string, Label[]> {
  const byHash = new Map<string, Ref[]>()
  for (const ref of refs) byHash.set(ref.hash, [...(byHash.get(ref.hash) ?? []), ref])
  if (head.hash !== null && !byHash.has(head.hash)) byHash.set(head.hash, [])
  const result = new Map<string, Label[]>()
  for (const [hash, group] of byHash) {
    const labels = labelsFor(group, head, hash)
    if (labels.length > 0) result.set(hash, labels)
  }
  return result
}
