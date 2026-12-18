// The Git Graph tab's styles, drawn from Orca's theme variables.

export const STYLE = `
html, body { height: 100%; margin: 0; }
body {
  display: flex; flex-direction: column;
  font: 12px var(--orca-font-sans, system-ui, sans-serif);
  color: var(--orca-foreground); background: var(--orca-background);
}
header {
  display: flex; align-items: center; gap: 8px; padding: 6px 10px;
  border-bottom: 1px solid var(--orca-border);
}
header .repo { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--orca-muted-foreground); }
button {
  font: inherit; color: var(--orca-secondary-foreground); background: var(--orca-secondary);
  border: 1px solid var(--orca-border); border-radius: var(--orca-radius, 6px); padding: 3px 10px; cursor: pointer;
}
button:disabled { opacity: 0.5; cursor: default; }
.status { margin: 0; padding: 6px 10px; color: var(--orca-muted-foreground); }
main { flex: 1; overflow: auto; }
table { width: 100%; border-collapse: collapse; table-layout: auto; }
th {
  position: sticky; top: 0; z-index: 1; text-align: left; font-weight: 600; padding: 4px 8px;
  background: var(--orca-card); border-bottom: 1px solid var(--orca-border);
}
td { padding: 0 8px; height: 24px; white-space: nowrap; }
td.col-graph { padding: 0 4px; line-height: 0; }
td.col-description { width: 100%; max-width: 0; overflow: hidden; text-overflow: ellipsis; }
td.col-date, td.col-author { color: var(--orca-muted-foreground); }
td.col-hash { font-family: var(--orca-font-mono, ui-monospace, monospace); color: var(--orca-muted-foreground); }
tr.commit { cursor: default; }
tr.commit:hover { background: var(--orca-muted); }
tr.commit.selected { background: var(--orca-accent); color: var(--orca-accent-foreground); }
path.lane { fill: none; stroke-width: 2; }
circle.node { stroke-width: 2; }
.ref {
  display: inline-flex; align-items: center; gap: 4px; margin-right: 4px; padding: 0 5px;
  border: 1px solid var(--lane); border-radius: 4px; line-height: 16px; font-size: 11px;
}
.ref-current { font-weight: 700; }
.ref-remote { opacity: 0.7; font-style: italic; }
.ref-tag::before { content: '#'; opacity: 0.6; }
.ref-stash, .ref-head { border-style: dashed; }
.more { display: block; margin: 8px auto 16px; }
[hidden] { display: none !important; }
`
