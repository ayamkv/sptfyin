#!/usr/bin/env node
/**
 * Rebuilds and uploads sharded redirect snapshots (512 deterministic shards + 1 manifest)
 * from PocketBase `viewList` into Cloudflare KV using the Bulk Write API.
 *
 * Initial backfill uses ~513 KV writes instead of 66,000+ per-slug writes.
 *
 * Environment variables:
 *   VITE_POCKETBASE_URL (or POCKETBASE_URL) - e.g. https://pb.sptfy.in
 *   CF_ACCOUNT_ID       - Cloudflare Account ID (required unless --dry-run)
 *   CF_KV_NAMESPACE_ID  - Cloudflare KV Namespace ID for PB_REDIRECT_CACHE (required unless --dry-run)
 *   CF_API_TOKEN        - Cloudflare API Token with Workers KV Storage:Edit (required unless --dry-run)
 *
 * Usage:
 *   node scripts/sync-kv-redirects.mjs [--dry-run]
 */

import { buildRedirectSnapshot, SHARD_COUNT } from '../src/lib/server/redirect-kv.js';

const dryRun = process.argv.includes('--dry-run');
const pbBaseUrl = (process.env.POCKETBASE_URL || process.env.VITE_POCKETBASE_URL || '').replace(
	/\/+$/,
	''
);

if (!pbBaseUrl) {
	console.error('Missing POCKETBASE_URL or VITE_POCKETBASE_URL');
	process.exit(1);
}

async function fetchAllActiveLinks() {
	const records = [];
	const perPage = 500;
	let page = 1;
	let totalPages = 1;

	while (page <= totalPages) {
		const url = `${pbBaseUrl}/api/collections/viewList/records?page=${page}&perPage=${perPage}&fields=id_url,from&skipTotal=${page > 1 ? '0' : '0'}`;
		const res = await fetch(url);
		if (!res.ok) {
			const text = await res.text().catch(() => '');
			throw new Error(`PocketBase fetch failed on page ${page} (${res.status}): ${text}`);
		}

		const data = await res.json();
		const items = Array.isArray(data.items) ? data.items : [];
		records.push(...items);

		totalPages = Number(data.totalPages) || 1;
		if (page === 1 || page % 25 === 0 || page === totalPages) {
			console.log(`Fetched page ${page}/${totalPages} (${records.length} links so far)`);
		}
		page++;
	}

	return records;
}

async function uploadBulkToCloudflareKv(entries) {
	const accountId = process.env.CF_ACCOUNT_ID;
	const namespaceId = process.env.CF_KV_NAMESPACE_ID;
	const apiToken = process.env.CF_API_TOKEN;

	if (!accountId || !namespaceId || !apiToken) {
		throw new Error('Missing CF_ACCOUNT_ID, CF_KV_NAMESPACE_ID, or CF_API_TOKEN');
	}

	// Cloudflare KV bulk endpoint supports up to 10,000 keys / ~100MB per request.
	// Upload in chunks of 128 shards to keep individual payload sizes modest and resilient.
	const chunkSize = 128;
	const endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/storage/kv/namespaces/${namespaceId}/bulk`;

	for (let i = 0; i < entries.length; i += chunkSize) {
		const chunk = entries.slice(i, i + chunkSize);
		const res = await fetch(endpoint, {
			method: 'PUT',
			headers: {
				Authorization: `Bearer ${apiToken}`,
				'Content-Type': 'application/json'
			},
			body: JSON.stringify(chunk)
		});

		const body = await res.json().catch(() => null);
		if (!res.ok || !body?.success) {
			throw new Error(
				`Cloudflare KV bulk upload failed (${res.status}): ${JSON.stringify(body?.errors || body)}`
			);
		}
		console.log(`Uploaded KV batch ${i + 1}-${i + chunk.length} of ${entries.length}`);
	}
}

async function main() {
	console.log(`Syncing active redirects from ${pbBaseUrl} across ${SHARD_COUNT} shards...`);
	const records = await fetchAllActiveLinks();
	const { manifest, entries } = buildRedirectSnapshot(records);

	const totalBytes = entries.reduce(
		(sum, entry) => sum + Buffer.byteLength(entry.value, 'utf8'),
		0
	);
	const maxShardBytes = entries
		.slice(0, SHARD_COUNT)
		.reduce((max, entry) => Math.max(max, Buffer.byteLength(entry.value, 'utf8')), 0);

	console.log(
		`Built snapshot ${manifest.version}: ${manifest.totalLinks} links across ${entries.length} KV entries (total ${(totalBytes / 1024 / 1024).toFixed(2)} MB, max shard ${(maxShardBytes / 1024).toFixed(1)} KB)`
	);

	if (dryRun) {
		console.log('Dry run complete; skipping Cloudflare KV upload.');
		return;
	}

	await uploadBulkToCloudflareKv(entries);
	console.log(`Snapshot ${manifest.version} uploaded and manifest updated.`);
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
