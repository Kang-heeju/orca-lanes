# orca-lanes

An Orca plugin that brings the [VS Code Git Graph](https://github.com/mhutchie/vscode-git-graph) experience to [Orca](https://github.com/stablyai/orca).

The goal is to behave the same way as VS Code Git Graph: a lane-colored commit graph, inline commit details, commit comparison, and branch, tag and commit actions run straight from the graph.

> This project is an independent implementation written from scratch for Orca. It contains no code from VS Code Git Graph and is not affiliated with its author or with Orca.

## Status

Early development. Not ready for use yet.

## Planned features

- Commit graph with one color per branch lane, and branch, tag, remote and HEAD labels inline
- All local and remote branches, with a branch filter, stashes and an "Uncommitted changes" row
- Click a commit to see its details and changed files; click a file to open its diff
- Compare two commits
- Context menus on commits, branches and tags: checkout, create branch, merge, rebase, cherry-pick, revert, reset, tags, push, copy hash
- Find bar for messages, hashes and authors
- Incremental loading for large histories
- Keyboard shortcuts

## License

[MIT](LICENSE)
