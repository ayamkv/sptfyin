import { describe, expect, it, vi } from 'vitest';
import {
	MANIFEST_KEY,
	SHARD_COUNT,
	buildRedirectSnapshot,
	deltaKey,
	hashSlugToShard,
	resolveRedirectFromKv,
	shardKey,
	writeRedirectDelta,
	writeRedirectTombstone
} from './redirect-kv.js';

function createMemoryKv(initial = {}) {
	const store = new Map(Object.entries(initial));
	return {
		store,
		get: vi.fn(async (key, type) => {
			const val = store.get(key);
			if (val === undefined) return null;
			return type === 'json' ? JSON.parse(val) : val;
		}),
		put: vi.fn(async (key, value) => {
			store.set(key, value);
		})
	};
}

describe('redirect-kv sharding and lookup', () => {
	it('hashes slugs deterministically across 512 padded shard keys', () => {
		const shardA = hashSlugToShard('MySlug');
		const shardB = hashSlugToShard('myslug');
		expect(shardA).toBe(shardB);
		expect(shardA).toMatch(/^\d{3}$/);
		expect(Number(shardA)).toBeGreaterThanOrEqual(0);
		expect(Number(shardA)).toBeLessThan(SHARD_COUNT);
	});

	it('resolves a shard hit with a single shard read (no KV scan)', async () => {
		const { entries } = buildRedirectSnapshot(
			[{ id_url: 'hello', from: 'https://open.spotify.com/track/123' }],
			{ version: 'v2026', generatedAt: '2026-12-10T00:00:00.000Z' }
		);
		const kv = createMemoryKv(Object.fromEntries(entries.map((e) => [e.key, e.value])));

		const result = await resolveRedirectFromKv(kv, 'HELLO');

		expect(result).toEqual({
			status: 'hit',
			destination: 'https://open.spotify.com/track/123',
			source: 'shard'
		});
		// manifest + delta + 1 shard = 3 targeted gets, zero list/scan
		expect(kv.get).toHaveBeenCalledTimes(3);
	});

	it('prefers newer delta overlay over stale snapshot entry', async () => {
		const { entries } = buildRedirectSnapshot(
			[{ id_url: 'hello', from: 'https://open.spotify.com/track/old' }],
			{ version: 'v2026', generatedAt: '2026-12-10T00:00:00.000Z' }
		);
		const kv = createMemoryKv(Object.fromEntries(entries.map((e) => [e.key, e.value])));
		kv.store.set(
			deltaKey('hello'),
			JSON.stringify({
				from: 'https://open.spotify.com/track/new',
				updatedAt: '2026-12-10T01:00:00.000Z'
			})
		);

		const result = await resolveRedirectFromKv(kv, 'hello');

		expect(result).toEqual({
			status: 'hit',
			destination: 'https://open.spotify.com/track/new',
			source: 'delta'
		});
		// Short-circuits before reading shard
		expect(kv.get).toHaveBeenCalledTimes(2);
	});

	it('overrides stale snapshot entry with tombstone delta', async () => {
		const { entries } = buildRedirectSnapshot(
			[{ id_url: 'deleted-slug', from: 'https://open.spotify.com/track/stale' }],
			{ version: 'v2026', generatedAt: '2026-12-10T00:00:00.000Z' }
		);
		const kv = createMemoryKv(Object.fromEntries(entries.map((e) => [e.key, e.value])));
		kv.store.set(
			deltaKey('deleted-slug'),
			JSON.stringify({
				deleted: true,
				updatedAt: '2026-12-10T02:00:00.000Z'
			})
		);

		const result = await resolveRedirectFromKv(kv, 'deleted-slug');

		expect(result).toEqual({
			status: 'tombstone',
			source: 'delta'
		});
	});

	it('ignores older delta entries superseded by a newer snapshot', async () => {
		const { entries } = buildRedirectSnapshot(
			[{ id_url: 'recreated', from: 'https://open.spotify.com/track/fresh' }],
			{ version: 'v2026-new', generatedAt: '2026-12-10T05:00:00.000Z' }
		);
		const kv = createMemoryKv(Object.fromEntries(entries.map((e) => [e.key, e.value])));
		kv.store.set(
			deltaKey('recreated'),
			JSON.stringify({
				deleted: true,
				updatedAt: '2026-12-10T01:00:00.000Z'
			})
		);

		const result = await resolveRedirectFromKv(kv, 'recreated');

		expect(result).toEqual({
			status: 'hit',
			destination: 'https://open.spotify.com/track/fresh',
			source: 'shard'
		});
	});

	it('returns miss when slug is absent from both delta and shard', async () => {
		const { entries } = buildRedirectSnapshot([], {
			version: 'v1',
			generatedAt: '2026-12-10T00:00:00.000Z'
		});
		const kv = createMemoryKv(Object.fromEntries(entries.map((e) => [e.key, e.value])));

		const result = await resolveRedirectFromKv(kv, 'unknown');
		expect(result).toEqual({ status: 'miss' });
	});

	it('writes active delta and tombstone entries with waitUntil when available', async () => {
		const kv = createMemoryKv();
		const waitUntil = vi.fn();
		const platform = {
			env: { PB_REDIRECT_CACHE: kv },
			context: { waitUntil }
		};

		writeRedirectDelta(platform, 'NewSlug', 'https://open.spotify.com/track/abc');
		writeRedirectTombstone(platform, 'OldSlug');

		expect(waitUntil).toHaveBeenCalledTimes(2);
		await Promise.all(waitUntil.mock.calls.map((c) => c[0]));

		const active = JSON.parse(kv.store.get(deltaKey('newslug')));
		expect(active.from).toBe('https://open.spotify.com/track/abc');

		const tomb = JSON.parse(kv.store.get(deltaKey('oldslug')));
		expect(tomb.deleted).toBe(true);
	});

	it('builds exactly 512 shard entries plus 1 manifest entry', () => {
		const { manifest, entries } = buildRedirectSnapshot(
			[
				{ id_url: 'a', from: 'https://open.spotify.com/track/1' },
				{ id_url: 'b', from: 'https://open.spotify.com/track/2' }
			],
			{ version: 'v-test', generatedAt: '2026-12-10T00:00:00.000Z' }
		);

		expect(manifest.totalLinks).toBe(2);
		expect(entries).toHaveLength(SHARD_COUNT + 1);
		expect(entries[entries.length - 1].key).toBe(MANIFEST_KEY);
		expect(entries[0].key).toBe(shardKey('v-test', '000'));
	});
});
