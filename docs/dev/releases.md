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

## How the draft works

On pushes to main, release-please sets the version from conventional commits. The next step looks for a reviewed Markdown file at `docs/releases/<version>.md`. If present, it uses that file verbatim apart from surrounding whitespace. See [0.4.0](../releases/0.4.0.md).

Otherwise GitHub Models drafts a short introduction and groups related changes under reader-facing headings. The workflow sends up to 900 characters per merged commit message since the previous tag to GitHub Models using the workflow token and `models: read`. No separate API key is required. Keep commit messages free of sensitive information.

To correct a draft, copy the notes into the version file and merge that file to main before merging the release PR. Omit the version heading and use third-level headings for sections. Direct edits on the release branch can be overwritten. Check the file again if new changes land before release.

If model access is disabled, the input exceeds the limit or generation fails, the workflow reports a failure. Add the reviewed version file on main and run **Release Please** again. The workflow never merges the release PR. The release heading retains the full comparison link for technical details.

## Web update notes

Each public update needs:

- metadata in `src/lib/updates/releases.js`
- a markdown/mdsvex note in `src/lib/updates/`
- a component import in `src/lib/updates/components.js`

Use the latest release entry's `chip` text for the short homepage notification.
