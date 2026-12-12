import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildRedirectSnapshot, deltaKey } from '$lib/server/redirect-kv.js';
import { _isBot as isBot, load } from './+page.server.js';

function createKvFromEntries(entries, extra = {}) {
	const store = new Map(entries.map((e) => [e.key, e.value]));
	for (const [k, v] of Object.entries(extra)) {
		store.set(k, v);
	}
	return {
		get: vi.fn(async (key, type) => {
			const val = store.get(key);
			if (val === undefined) return null;
			return type === 'json' ? JSON.parse(val) : val;
		})
	};
}

function createRouteContext({ viewListGetList, analyticsCreate, randomShortUpdate } = {}) {
	const viewListGetListMock = viewListGetList || vi.fn(async () => ({ items: [] }));
	const analyticsCreateMock = analyticsCreate || vi.fn(async () => ({}));
	const randomShortUpdateMock = randomShortUpdate || vi.fn(async () => ({}));
	const filterMock = vi.fn(
		(expression, params) => `FILTER:${expression}:${JSON.stringify(params ?? {})}`
	);

	const locals = {
		pb: {
			filter: filterMock,
			collection: vi.fn((name) => {
				if (name === 'viewList') {
					return {
						getList: viewListGetListMock
					};
				}

				if (name === 'analytics') {
					return {
						create: analyticsCreateMock
					};
				}

				if (name === 'random_short') {
					return {
						update: randomShortUpdateMock
					};
				}

				throw new Error(`Unexpected collection ${name}`);
			})
		}
	};

	return {
		locals,
		filter: filterMock,
		viewListGetList: viewListGetListMock,
		analyticsCreate: analyticsCreateMock,
		randomShortUpdate: randomShortUpdateMock
	};
}

function createRequest(userAgent = 'Mozilla/5.0') {
	return new Request('https://sptfy.in/test-slug', {
		headers: {
			'user-agent': userAgent,
			'CF-IPCountry': 'ID',
			'x-forwarded-for': '127.0.0.1'
		}
	});
}

describe('isBot', () => {
	it('matches known crawlers, link previewers, and scripted HTTP clients', () => {
		expect(isBot('Googlebot/2.1 (+http://www.google.com/bot.html)')).toBe(true);
		expect(isBot('WhatsApp/2.23.20.0 A')).toBe(true);
		expect(isBot('facebookexternalhit/1.1')).toBe(true);
		expect(isBot('Twitterbot/1.0')).toBe(true);
		expect(isBot('TelegramBot (like TwitterBot)')).toBe(true);
		expect(isBot('node-fetch/2.6.7')).toBe(true);
		expect(isBot('python-requests/2.32.3')).toBe(true);
		expect(isBot('axios/1.7.0')).toBe(true);
		expect(isBot('Discordbot/2.0')).toBe(true);
	});

	it('does not false-positive on real browsers or benign substrings', () => {
		expect(
			isBot(
				'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
			)
		).toBe(false);
		expect(
			isBot(
				'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'
			)
		).toBe(false);
		expect(isBot('Mozilla/5.0 (Linux; Android 14; NothingNode) Mobile Safari/537.36')).toBe(false);
		expect(isBot('Mozilla/5.0 CustomRoboticBrowser/1.0')).toBe(false);
		expect(isBot('')).toBe(false);
	});
});

describe('GET /[slug] load', () => {
	beforeEach(() => {
		vi.restoreAllMocks();
	});

	it('uses locals.pb and 302-redirects for a valid non-bot request', async () => {
		const context = createRouteContext({
			viewListGetList: vi.fn(async () => ({
				items: [
					{
						id: 'rec_1',
						from: 'https://open.spotify.com/track/123',
						utm_view: 10
					}
				]
			}))
		});

		await expect(
			load({
				params: { slug: 'hello' },
				request: createRequest('Mozilla/5.0'),
				locals: context.locals
			})
		).rejects.toMatchObject({
			status: 302,
			location: 'https://open.spotify.com/track/123'
		});

		expect(context.viewListGetList).toHaveBeenCalledWith(1, 1, {
			filter: 'FILTER:id_url = {:slug}:{"slug":"hello"}'
		});

		expect(context.filter).toHaveBeenCalledWith('id_url = {:slug}', { slug: 'hello' });

		expect(context.analyticsCreate).toHaveBeenCalledWith(
			expect.objectContaining({
				author: 'rec_1',
				utm_country: 'ID',
				utm_userAgent: 'Mozilla/5.0',
				url_id: 'rec_1'
			})
		);

		expect(context.randomShortUpdate).toHaveBeenCalledWith('rec_1', {
			'utm_view+': 1
		});
	});

	it('schedules analytics writes via platform.context.waitUntil without blocking redirect', async () => {
		let resolveAnalytics;
		const analyticsPromise = new Promise((resolve) => {
			resolveAnalytics = resolve;
		});
		const waitUntil = vi.fn();

		const context = createRouteContext({
			viewListGetList: vi.fn(async () => ({
				items: [
					{
						id: 'rec_bg',
						from: 'https://open.spotify.com/track/bg',
						utm_view: 1
					}
				]
			})),
			analyticsCreate: vi.fn(() => analyticsPromise)
		});

		await expect(
			load({
				params: { slug: 'bg-slug' },
				request: createRequest('Mozilla/5.0'),
				locals: context.locals,
				platform: { context: { waitUntil } }
			})
		).rejects.toMatchObject({
			status: 302,
			location: 'https://open.spotify.com/track/bg'
		});

		expect(waitUntil).toHaveBeenCalledTimes(1);
		resolveAnalytics({});
		await waitUntil.mock.calls[0][0];

		expect(context.analyticsCreate).toHaveBeenCalledTimes(1);
		expect(context.randomShortUpdate).toHaveBeenCalledWith('rec_bg', { 'utm_view+': 1 });
	});

	it('skips analytics and count updates for bots', async () => {
		const context = createRouteContext({
			viewListGetList: vi.fn(async () => ({
				items: [
					{
						id: 'rec_2',
						from: 'https://open.spotify.com/album/abc',
						utm_view: 22
					}
				]
			}))
		});

		await expect(
			load({
				params: { slug: 'bot-path' },
				request: createRequest('Googlebot/2.1'),
				locals: context.locals
			})
		).rejects.toMatchObject({
			status: 302,
			location: 'https://open.spotify.com/album/abc'
		});

		expect(context.analyticsCreate).not.toHaveBeenCalled();
		expect(context.randomShortUpdate).not.toHaveBeenCalled();
	});

	it('returns 404 when slug is missing', async () => {
		const context = createRouteContext({
			viewListGetList: vi.fn(async () => ({ items: [] }))
		});

		await expect(
			load({
				params: { slug: 'missing' },
				request: createRequest('Mozilla/5.0'),
				locals: context.locals
			})
		).rejects.toMatchObject({
			status: 404
		});
	});

	it('returns 503 when slug lookup is unavailable', async () => {
		const context = createRouteContext({
			viewListGetList: vi.fn(async () => {
				throw new Error('db unavailable');
			})
		});

		await expect(
			load({
				params: { slug: 'lookup-fails' },
				request: createRequest('Mozilla/5.0'),
				locals: context.locals
			})
		).rejects.toMatchObject({
			status: 503
		});
	});

	it('redirects when analytics creation fails', async () => {
		const context = createRouteContext({
			viewListGetList: vi.fn(async () => ({
				items: [
					{
						id: 'rec_analytics_fails',
						from: 'https://open.spotify.com/track/analytics',
						utm_view: 3
					}
				]
			})),
			analyticsCreate: vi.fn(async () => {
				throw new Error('analytics unavailable');
			})
		});

		await expect(
			load({
				params: { slug: 'analytics-fails' },
				request: createRequest('Mozilla/5.0'),
				locals: context.locals
			})
		).rejects.toMatchObject({
			status: 302,
			location: 'https://open.spotify.com/track/analytics'
		});

		expect(context.randomShortUpdate).toHaveBeenCalledWith('rec_analytics_fails', {
			'utm_view+': 1
		});
	});

	it('redirects when view count increment fails', async () => {
		const context = createRouteContext({
			viewListGetList: vi.fn(async () => ({
				items: [
					{
						id: 'rec_view_fails',
						from: 'https://open.spotify.com/track/views',
						utm_view: 4
					}
				]
			})),
			randomShortUpdate: vi.fn(async () => {
				throw new Error('view update unavailable');
			})
		});

		await expect(
			load({
				params: { slug: 'view-fails' },
				request: createRequest('Mozilla/5.0'),
				locals: context.locals
			})
		).rejects.toMatchObject({
			status: 302,
			location: 'https://open.spotify.com/track/views'
		});

		expect(context.analyticsCreate).toHaveBeenCalledWith(
			expect.objectContaining({
				author: 'rec_view_fails'
			})
		);
	});

	it('does not leak redirect target across requests', async () => {
		const context = createRouteContext({
			viewListGetList: vi
				.fn()
				.mockResolvedValueOnce({
					items: [{ id: 'rec_a', from: 'https://open.spotify.com/track/aaa', utm_view: 1 }]
				})
				.mockResolvedValueOnce({
					items: [{ id: 'rec_b', from: 'https://open.spotify.com/track/bbb', utm_view: 2 }]
				})
		});

		await expect(
			load({
				params: { slug: 'first' },
				request: createRequest('Mozilla/5.0'),
				locals: context.locals
			})
		).rejects.toMatchObject({
			status: 302,
			location: 'https://open.spotify.com/track/aaa'
		});

		await expect(
			load({
				params: { slug: 'second' },
				request: createRequest('Mozilla/5.0'),
				locals: context.locals
			})
		).rejects.toMatchObject({
			status: 302,
			location: 'https://open.spotify.com/track/bbb'
		});
	});

	it('never reads KV when PocketBase is healthy (even on 404)', async () => {
		const { entries } = buildRedirectSnapshot(
			[{ id_url: 'missing', from: 'https://open.spotify.com/track/stale' }],
			{ version: 'v1', generatedAt: '2026-12-10T00:00:00.000Z' }
		);
		const kv = createKvFromEntries(entries);
		const context = createRouteContext({
			viewListGetList: vi.fn(async () => ({ items: [] }))
		});

		await expect(
			load({
				params: { slug: 'missing' },
				request: createRequest('Mozilla/5.0'),
				locals: context.locals,
				platform: { env: { PB_REDIRECT_CACHE: kv } }
			})
		).rejects.toMatchObject({ status: 404 });

		expect(kv.get).not.toHaveBeenCalled();
	});

	it('falls back to sharded KV snapshot on PocketBase outage (shard hit)', async () => {
		const { entries } = buildRedirectSnapshot(
			[{ id_url: 'cached-slug', from: 'https://open.spotify.com/track/from-shard' }],
			{ version: 'v1', generatedAt: '2026-12-10T00:00:00.000Z' }
		);
		const kv = createKvFromEntries(entries);
		const context = createRouteContext({
			viewListGetList: vi.fn(async () => {
				throw new Error('pocketbase down');
			})
		});

		await expect(
			load({
				params: { slug: 'cached-slug' },
				request: createRequest('Mozilla/5.0'),
				locals: context.locals,
				platform: { env: { PB_REDIRECT_CACHE: kv } }
			})
		).rejects.toMatchObject({
			status: 302,
			location: 'https://open.spotify.com/track/from-shard'
		});

		expect(context.analyticsCreate).not.toHaveBeenCalled();
		expect(context.randomShortUpdate).not.toHaveBeenCalled();
	});

	it('falls back to newer delta overlay on PocketBase outage (delta hit)', async () => {
		const { entries } = buildRedirectSnapshot(
			[{ id_url: 'edited-slug', from: 'https://open.spotify.com/track/old' }],
			{ version: 'v1', generatedAt: '2026-12-10T00:00:00.000Z' }
		);
		const kv = createKvFromEntries(entries, {
			[deltaKey('edited-slug')]: JSON.stringify({
				from: 'https://open.spotify.com/track/updated',
				updatedAt: '2026-12-10T02:00:00.000Z'
			})
		});
		const context = createRouteContext({
			viewListGetList: vi.fn(async () => {
				throw new Error('pocketbase down');
			})
		});

		await expect(
			load({
				params: { slug: 'edited-slug' },
				request: createRequest('Mozilla/5.0'),
				locals: context.locals,
				platform: { env: { PB_REDIRECT_CACHE: kv } }
			})
		).rejects.toMatchObject({
			status: 302,
			location: 'https://open.spotify.com/track/updated'
		});
	});

	it('returns 404 on PocketBase outage when delta tombstone overrides stale shard', async () => {
		const { entries } = buildRedirectSnapshot(
			[{ id_url: 'removed-slug', from: 'https://open.spotify.com/track/stale' }],
			{ version: 'v1', generatedAt: '2026-12-10T00:00:00.000Z' }
		);
		const kv = createKvFromEntries(entries, {
			[deltaKey('removed-slug')]: JSON.stringify({
				deleted: true,
				updatedAt: '2026-12-10T02:00:00.000Z'
			})
		});
		const context = createRouteContext({
			viewListGetList: vi.fn(async () => {
				throw new Error('pocketbase down');
			})
		});

		await expect(
			load({
				params: { slug: 'removed-slug' },
				request: createRequest('Mozilla/5.0'),
				locals: context.locals,
				platform: { env: { PB_REDIRECT_CACHE: kv } }
			})
		).rejects.toMatchObject({ status: 404 });
	});

	it('returns 503 on PocketBase outage when slug misses KV cache', async () => {
		const { entries } = buildRedirectSnapshot([], {
			version: 'v1',
			generatedAt: '2026-12-10T00:00:00.000Z'
		});
		const kv = createKvFromEntries(entries);
		const context = createRouteContext({
			viewListGetList: vi.fn(async () => {
				throw new Error('pocketbase down');
			})
		});

		await expect(
			load({
				params: { slug: 'never-existed' },
				request: createRequest('Mozilla/5.0'),
				locals: context.locals,
				platform: { env: { PB_REDIRECT_CACHE: kv } }
			})
		).rejects.toMatchObject({ status: 503 });
	});
});
