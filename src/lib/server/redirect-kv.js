export const SHARD_COUNT = 512;
export const DEFAULT_SNAPSHOT_VERSION = 'v1';
export const MANIFEST_KEY = 'redirects:manifest';
export const DELTA_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days

/**
 * Normalize a slug for deterministic shard/delta key lookup.
 * Matches lowercase rerouting in src/hooks.js.
 * @param {string} slug
 */
export function normalizeSlug(slug) {
	return String(slug || '')
		.trim()
		.toLowerCase();
}

/**
 * Deterministically map a slug to a zero-padded shard id ("000".."511")
 * using 32-bit FNV-1a hashing.
 * @param {string} slug
 * @param {number} [shardCount]
 */
export function hashSlugToShard(slug, shardCount = SHARD_COUNT) {
	const normalized = normalizeSlug(slug);
	let hash = 0x811c9dc5;
	for (let i = 0; i < normalized.length; i++) {
		hash ^= normalized.charCodeAt(i);
		hash = Math.imul(hash, 0x01000193) >>> 0;
	}
	const index = hash % shardCount;
	return String(index).padStart(3, '0');
}

export function shardKey(version, shardId) {
	return `redirects:${version}:shard:${shardId}`;
}

export function deltaKey(slug) {
	return `redirects:delta:${normalizeSlug(slug)}`;
}

/**
 * Resolve the Cloudflare KV namespace binding from SvelteKit's platform object.
 * Supports both PB_REDIRECT_CACHE and pb_redirect_cache binding names.
 */
export function getRedirectKv(platform) {
	return platform?.env?.PB_REDIRECT_CACHE || platform?.env?.pb_redirect_cache || null;
}

function isDeltaNewerThanManifest(delta, manifest) {
	if (!delta || typeof delta !== 'object') return false;
	if (!manifest?.generatedAt) return true;
	if (!delta.updatedAt) return true;

	const deltaMs = Date.parse(delta.updatedAt);
	const manifestMs = Date.parse(manifest.generatedAt);
	if (Number.isNaN(deltaMs) || Number.isNaN(manifestMs)) return true;

	return deltaMs >= manifestMs;
}

/**
 * Look up a slug from sharded KV fallback + per-slug delta overlay.
 * Intended ONLY as a fallback after PocketBase lookup errors.
 *
 * @param {object | null} kv - Cloudflare KVNamespace binding
 * @param {string} slug
 * @returns {Promise<{ status: 'hit', destination: string, source: 'delta' | 'shard' } | { status: 'tombstone', source: 'delta' } | { status: 'miss' }>}
 */
export async function resolveRedirectFromKv(kv, slug) {
	const normalized = normalizeSlug(slug);
	if (!kv || !normalized) {
		return { status: 'miss' };
	}

	try {
		const [manifest, delta] = await Promise.all([
			kv.get(MANIFEST_KEY, 'json'),
			kv.get(deltaKey(normalized), 'json')
		]);

		if (isDeltaNewerThanManifest(delta, manifest)) {
			if (delta.deleted === true) {
				return { status: 'tombstone', source: 'delta' };
			}
			if (typeof delta.from === 'string' && delta.from.length > 0) {
				return { status: 'hit', destination: delta.from, source: 'delta' };
			}
		}

		const version =
			typeof manifest?.version === 'string' && manifest.version.length > 0
				? manifest.version
				: DEFAULT_SNAPSHOT_VERSION;
		const count =
			Number.isInteger(manifest?.shardCount) && manifest.shardCount > 0
				? manifest.shardCount
				: SHARD_COUNT;
		const shardId = hashSlugToShard(normalized, count);
		const shard = await kv.get(shardKey(version, shardId), 'json');

		const destination = shard && typeof shard === 'object' ? shard[normalized] : null;
		if (typeof destination === 'string' && destination.length > 0) {
			return { status: 'hit', destination, source: 'shard' };
		}

		return { status: 'miss' };
	} catch {
		return { status: 'miss' };
	}
}

function scheduleBestEffort(platform, taskPromise) {
	const safePromise = Promise.resolve(taskPromise).catch(() => {});
	if (typeof platform?.context?.waitUntil === 'function') {
		platform.context.waitUntil(safePromise);
		return;
	}
	return safePromise;
}

/**
 * Record a create/update destination in the KV delta overlay (best-effort).
 */
export function writeRedirectDelta(platform, slug, from) {
	const kv = getRedirectKv(platform);
	const normalized = normalizeSlug(slug);
	if (!kv || !normalized || !from) return;

	return scheduleBestEffort(
		platform,
		kv.put(
			deltaKey(normalized),
			JSON.stringify({
				from,
				updatedAt: new Date().toISOString()
			}),
			{ expirationTtl: DELTA_TTL_SECONDS }
		)
	);
}

/**
 * Record a delete/rename tombstone in the KV delta overlay (best-effort).
 */
export function writeRedirectTombstone(platform, slug) {
	const kv = getRedirectKv(platform);
	const normalized = normalizeSlug(slug);
	if (!kv || !normalized) return;

	return scheduleBestEffort(
		platform,
		kv.put(
			deltaKey(normalized),
			JSON.stringify({
				deleted: true,
				updatedAt: new Date().toISOString()
			}),
			{ expirationTtl: DELTA_TTL_SECONDS }
		)
	);
}

/**
 * Pack active link records into deterministic shard objects + manifest payload
 * ready for Cloudflare KV bulk upload.
 *
 * @param {Array<{ id_url?: string, from?: string }>} records
 * @param {{ version?: string, generatedAt?: string, shardCount?: number }} [options]
 */
export function buildRedirectSnapshot(
	records,
	{
		version = `v${new Date().toISOString().replace(/[:.]/g, '-')}`,
		generatedAt = new Date().toISOString(),
		shardCount = SHARD_COUNT
	} = {}
) {
	const shards = new Map();
	let totalLinks = 0;

	for (const rec of records || []) {
		const slug = normalizeSlug(rec?.id_url);
		const destination = typeof rec?.from === 'string' ? rec.from.trim() : '';
		if (!slug || !destination) continue;

		const shardId = hashSlugToShard(slug, shardCount);
		let bucket = shards.get(shardId);
		if (!bucket) {
			bucket = {};
			shards.set(shardId, bucket);
		}
		bucket[slug] = destination;
		totalLinks++;
	}

	const entries = [];
	for (let i = 0; i < shardCount; i++) {
		const shardId = String(i).padStart(3, '0');
		const bucket = shards.get(shardId) || {};
		entries.push({
			key: shardKey(version, shardId),
			value: JSON.stringify(bucket)
		});
	}

	const manifest = {
		version,
		shardCount,
		generatedAt,
		totalLinks
	};

	entries.push({
		key: MANIFEST_KEY,
		value: JSON.stringify(manifest)
	});

	return { manifest, entries };
}
