// Finds the local folder of a workspace: the one named, or the one focused in Orca.

import type { OrcaWorkerApi } from 'orca/worker'

export interface Workspace {
  readonly id: string
  readonly path: string
}

export type Located =
  | { readonly ok: true; readonly workspace: Workspace }
  | { readonly ok: false; readonly reason: string }

export async function locateWorkspace(orca: OrcaWorkerApi, workspaceId?: string): Promise<Located> {
  const id = workspaceId ?? (await orca.host.call('workspace.readContext'))?.workspaceId
  if (!id) return { ok: false, reason: 'No workspace is focused in Orca.' }
  const { workspaces } = await orca.host.call('workspace.list')
  const row = workspaces.find((w) => w.id === id)
  if (!row) return { ok: false, reason: 'This workspace no longer exists in Orca.' }
  if (row.hostId !== null && row.hostId !== 'local') {
    return {
      ok: false,
      reason: 'Remote workspaces (SSH or a paired Orca server) are not supported yet.'
    }
  }
  return { ok: true, workspace: { id, path: row.path } }
}
