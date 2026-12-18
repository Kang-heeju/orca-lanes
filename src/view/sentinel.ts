// The graph opens as an editor tab on a small file inside the workspace (Orca opens only
// workspace files). The file names the workspace it shows, and git is told to ignore its folder
// through the repository's own info/exclude, so it never shows up as a change.

export const SENTINEL_DIR = '.orca-lanes'
/** Also the tab title, and the file name the custom editor claims. */
export const SENTINEL_NAME = 'Git Graph'
/** Not anchored, so it also matches when the workspace is a subfolder of the repository. */
export const EXCLUDE_LINE = `${SENTINEL_DIR}/`

const KIND = 'orca-lanes.graph'

export interface SentinelData {
  readonly workspaceId: string
}

export function encodeSentinel(data: SentinelData): string {
  return `${JSON.stringify({ kind: KIND, workspaceId: data.workspaceId }, null, 2)}\n`
}

/** The workspace id the file names, or null when it is not a sentinel this plugin wrote. */
export function decodeSentinel(text: string): string | null {
  try {
    const value: unknown = JSON.parse(text)
    if (typeof value !== 'object' || value === null) return null
    const { kind, workspaceId } = value as Record<string, unknown>
    return kind === KIND && typeof workspaceId === 'string' && workspaceId !== '' ? workspaceId : null
  } catch {
    return null
  }
}

/** Text to append to info/exclude, or null when the sentinel folder is already listed. */
export function excludeAddition(current: string): string | null {
  if (current.split('\n').some((line) => line.trim() === EXCLUDE_LINE)) return null
  const separator = current === '' || current.endsWith('\n') ? '' : '\n'
  return `${separator}${EXCLUDE_LINE}\n`
}
