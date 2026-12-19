import { existsSync, readFileSync } from 'node:fs';

const versionPattern = /^## \[(\d+\.\d+\.\d+)\].*$/m;

export function replaceNotes(text, version, notes) {
	const header = versionPattern.exec(text);
	if (header?.[1] !== version) throw new Error('Unexpected release heading for ' + version);
	const start = header.index + header[0].length;
	const tail = text.slice(start);
	const end = tail.search(/^(?:## |### \[\d+\.\d+\.\d+\]|---\s*$)/m);
	if (!notes.trim() || /^(?:#{1,2} |---\s*$)/m.test(notes))
		throw new Error('Invalid release notes');
	return (
		text.slice(0, start) + '\n\n' + notes.trim() + '\n' + (end < 0 ? '' : '\n' + tail.slice(end))
	);
}

export async function prepare(
	{ github, context },
	previous = JSON.parse(readFileSync('.release-please-manifest.json', 'utf8'))['.']
) {
	const repo = context.repo;
	const branch = 'release-please--branches--main--components--sptfyin';
	const {
		data: [pr]
	} = await github.rest.pulls.list({
		...repo,
		base: 'main',
		head: repo.owner + ':' + branch,
		state: 'open'
	});
	if (!pr || pr.head.repo.full_name !== pr.base.repo.full_name) return;
	const version = versionPattern.exec(pr.body)?.[1];
	if (!version || version === previous) throw new Error('Check the pending release version');
	const path = 'docs/releases/' + version + '.md';
	if (!existsSync(path)) {
		console.warn('No reviewed notes at ' + path + '. Keeping the release-please draft.');
		return;
	}
	const notes = readFileSync(path, 'utf8');
	const { data: file } = await github.rest.repos.getContent({
		...repo,
		path: 'CHANGELOG.md',
		ref: pr.head.sha
	});
	const original = Buffer.from(file.content, 'base64').toString('utf8');

	const changelog = replaceNotes(original, version, notes);
	const body = replaceNotes(pr.body, version, notes);
	if (changelog !== original)
		await github.rest.repos.createOrUpdateFileContents({
			...repo,
			path: 'CHANGELOG.md',
			branch,
			sha: file.sha,
			message: 'docs: prepare reader-friendly notes for ' + version,
			content: Buffer.from(changelog).toString('base64')
		});
	if (body !== pr.body) await github.rest.pulls.update({ ...repo, pull_number: pr.number, body });
}
