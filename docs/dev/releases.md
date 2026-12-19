Owner: ayamkv
Last updated: 2026-12-19
Audience: maintainers
Status: active

# Releases

Releases use two layers:

1. `release-please` handles version bumps, GitHub releases, and the version headings in `CHANGELOG.md`. The release workflow writes the same reader-facing notes to the release PR and changelog.
2. `src/lib/updates/*.md` handles the public, personal update notes shown on `/@/updates`.

## Normal workflow

1. Merge normal PRs with conventional titles like `feat: add account links` or `fix: handle login redirect`.
2. `release-please` opens or updates a release PR on `main`.
3. Review the draft in the release PR. Check each claim against the changes since the last tag. Verify button names, links and any steps readers need to take. Confirm the Release Please workflow completed successfully.
4. Before merging the release PR, edit the latest web note in `src/lib/updates/` if you want a personal intro, GIF, or extra context.
5. Merge the release PR.
6. The new version deploys. The homepage chip requires a matching web update.

## Writing release notes

Ask Codex to review the changes since the last tag and write the release notes, or write them yourself. Save the result in `docs/releases/<version>.md` and merge it into main before merging the release PR. See [0.4.0](../releases/0.4.0.md).

Lead with what people can do now. Use the labels they’ll see in the app, group related changes under third-level headings and mention any steps they need to take. Skip the version heading. Release-please supplies it and the full comparison link.

After release-please runs on main, the workflow copies the matching file into the release PR description and the latest changelog entry. If the file is missing, the original draft stays in place. To revise the notes, update the version file on main. Direct edits to the release branch can be overwritten. Check for changes since the draft was written before publishing.

## Web update notes

Each public update needs:

- metadata in `src/lib/updates/releases.js`
- a markdown/mdsvex note in `src/lib/updates/`
- a component import in `src/lib/updates/components.js`

Use the latest release entry's `chip` text for the short homepage notification.
