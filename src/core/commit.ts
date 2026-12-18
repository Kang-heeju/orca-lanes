// Reads one commit's details from a repository.

import {
  type CommitDetails,
  detailsArgs,
  diffArgs,
  isCommitHash,
  mergeFileStats,
  parseDetails,
  parseNameStatus,
  parseNumstat
} from './details'
import { runGit } from './git'

export async function readCommitDetails(
  path: string,
  hash: string,
  signal?: AbortSignal
): Promise<CommitDetails> {
  if (!isCommitHash(hash)) throw new Error(`not a commit hash: ${hash}`)
  const info = parseDetails(await runGit(path, detailsArgs(hash), { signal }))
  const [statuses, counts] = await Promise.all([
    runGit(path, diffArgs('--name-status', info.hash, info.parents), { signal }),
    runGit(path, diffArgs('--numstat', info.hash, info.parents), { signal })
  ])
  return { ...info, files: mergeFileStats(parseNameStatus(statuses), parseNumstat(counts)) }
}
