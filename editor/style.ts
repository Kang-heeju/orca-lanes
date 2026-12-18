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
tr.details-row > td { height: auto; padding: 0; white-space: normal; }
.details {
  display: flex; gap: 16px; padding: 10px 12px 12px 12px;
  background: var(--orca-card); color: var(--orca-card-foreground);
  border-top: 1px solid var(--orca-border); border-bottom: 1px solid var(--orca-border);
}
.details-note { padding: 8px 12px; color: var(--orca-muted-foreground); background: var(--orca-card); }
.details-info { flex: 1 1 55%; min-width: 0; }
.details-files { flex: 1 1 45%; min-width: 0; border-left: 1px solid var(--orca-border); padding-left: 16px; }
.field { display: flex; gap: 8px; line-height: 20px; }
.field-label { flex: 0 0 76px; color: var(--orca-muted-foreground); }
.hash { font-family: var(--orca-font-mono, ui-monospace, monospace); }
.message {
  margin: 8px 0 0; padding-top: 8px; border-top: 1px solid var(--orca-border);
  font: inherit; white-space: pre-wrap; word-break: break-word;
}
.files-title { color: var(--orca-muted-foreground); margin-bottom: 4px; }
.files { list-style: none; margin: 0; padding: 0; max-height: 260px; overflow: auto; }
.file { display: flex; align-items: center; gap: 8px; line-height: 20px; }
.file-status { flex: 0 0 14px; font-weight: 700; font-family: var(--orca-font-mono, ui-monospace, monospace); }
.status-A { color: #57ab5a; } .status-M { color: #c69026; } .status-D { color: #e5534b; }
.status-R, .status-C { color: #3b8eea; }
.file-path { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: left; }
.file-stats { flex: none; font-family: var(--orca-font-mono, ui-monospace, monospace); color: var(--orca-muted-foreground); }
.file-stats .add { color: #57ab5a; } .file-stats .del { color: #e5534b; }
button.link {
  padding: 0; border: 0; background: none; color: inherit; cursor: pointer; font: inherit;
}
button.link:hover:not(:disabled) { text-decoration: underline; color: var(--orca-primary); }
button.link:disabled { opacity: 0.6; cursor: default; }
.branch-filter { position: relative; display: flex; align-items: center; gap: 6px; }
.filter-label { color: var(--orca-muted-foreground); }
.filter-button { max-width: 260px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.filter-remotes { display: inline-flex; align-items: center; gap: 4px; margin-left: 6px; color: var(--orca-muted-foreground); cursor: pointer; }
.filter-popover {
  position: absolute; top: calc(100% + 4px); left: 0; z-index: 10; width: 300px;
  padding: 6px; border: 1px solid var(--orca-border); border-radius: var(--orca-radius, 6px);
  background: var(--orca-popover); color: var(--orca-popover-foreground);
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.3);
}
.filter-search {
  box-sizing: border-box; width: 100%; margin-bottom: 6px; padding: 4px 6px; font: inherit;
  color: var(--orca-foreground); background: var(--orca-input, var(--orca-background));
  border: 1px solid var(--orca-border); border-radius: 4px;
}
.filter-list { max-height: 320px; overflow: auto; }
.filter-group { margin: 6px 2px 2px; font-size: 11px; color: var(--orca-muted-foreground); text-transform: uppercase; }
.filter-option { display: flex; align-items: center; gap: 6px; padding: 2px; line-height: 20px; cursor: pointer; border-radius: 4px; }
.filter-option:hover { background: var(--orca-muted); }
.filter-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.filter-empty { padding: 4px 2px; color: var(--orca-muted-foreground); }
.find-bar {
  position: fixed; top: 40px; right: 16px; z-index: 20; display: flex; align-items: center; gap: 4px;
  padding: 4px 6px; border: 1px solid var(--orca-border); border-radius: var(--orca-radius, 6px);
  background: var(--orca-popover); color: var(--orca-popover-foreground);
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.3);
}
.find-input {
  width: 220px; padding: 3px 6px; font: inherit; color: var(--orca-foreground);
  background: var(--orca-input, var(--orca-background)); border: 1px solid var(--orca-border); border-radius: 4px;
}
.find-bar.find-error .find-input { border-color: var(--orca-destructive); }
.find-count { min-width: 72px; text-align: center; color: var(--orca-muted-foreground); font-size: 11px; }
.find-toggle, .find-step, .find-close { padding: 1px 6px; min-width: 24px; }
.find-toggle { font-family: var(--orca-font-mono, ui-monospace, monospace); }
.find-toggle[aria-pressed="true"] { background: var(--orca-primary); color: var(--orca-primary-foreground); }
tr.commit.match { background: color-mix(in srgb, #c69026 18%, transparent); }
tr.commit.match-current { background: color-mix(in srgb, #c69026 40%, transparent); }
.more { display: block; margin: 8px auto 16px; }
[hidden] { display: none !important; }
`
