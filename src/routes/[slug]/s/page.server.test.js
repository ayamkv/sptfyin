import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSpotifyOembedCache } from '$lib/server/spotify-oembed';
import { load } from './+page.server.js';

function createContext({ viewListGetList, analyticsGetList } = {}) {
	const viewListGetListMock = viewListGetList || vi.fn(async () => ({ items: [] }));
	const analyticsGetListMock =
		analyticsGetList || vi.fn(async () => ({ items: [], page: 1, totalItems: 0, totalPages: 1 }));
	const filterMock = vi.fn(
		(expression, params) => `FILTER:${expression}:${JSON.stringify(params ?? {})}`
	);

	const locals = {
		pb: {
			filter: filterMock,
			collection: vi.fn((name) => {
				if (name === 'viewList') {
					return { getList: viewListGetListMock };
				}
				if (name === 'analytics') {
					return { getList: analyticsGetListMock };
				}
				throw new Error(`Unexpected collection ${name}`);
			})
		}
	};

	return {
		locals,
		filter: filterMock,
		viewListGetList: viewListGetListMock,
		analyticsGetList: analyticsGetListMock
	};
}

describe('GET /[slug]/s load', () => {
	beforeEach(() => {
		vi.restoreAllMocks();
		clearSpotifyOembedCache();
	});

	it('loads slug stats, pre-parses analytics, resolves oEmbed, and returns pagination + breakdowns', async () => {
		const setHeaders = vi.fn();
		const context = createContext({
			viewListGetList: vi.fn(async () => ({
				items: [
					{
						id: 'url_1',
						id_url: 'stats-slug',
						subdomain: 'playlist',
						from: 'https://open.spotify.com/playlist/abc',
						utm_view: 99,
						created: '2026-01-12T00:00:00.000Z'
					}
				]
			})),
			analyticsGetList: vi.fn(async () => ({
				items: [
					{
						id: 'a1',
						utm_country: 'VN',
						utm_userAgent:
							'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/136.0.0.0 Mobile Safari/537.36',
						created: '2026-02-28T08:00:00.000Z'
					},
					{
						id: 'a2',
						utm_country: 'US',
						utm_userAgent:
							'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/137.0.0.0 Safari/537.36',
						created: '2026-02-28T07:00:00.000Z'
					}
				],
				page: 1,
				totalItems: 2,
				totalPages: 1
			}))
		});

		const mockFetch = vi.fn(
			async () =>
				new Response(
					JSON.stringify({
						title: 'Focus Playlist',
						thumbnail_url: 'https://i.scdn.co/image/cover'
					}),
					{ status: 200, headers: { 'Content-Type': 'application/json' } }
				)
		);

		const result = await load({
			params: { slug: 'stats-slug' },
			locals: context.locals,
			url: new URL('http://127.0.0.1/stats-slug/s'),
			fetch: mockFetch,
			setHeaders
		});

		expect(context.viewListGetList).toHaveBeenCalledWith(1, 1, {
			filter: 'FILTER:id_url = {:slug}:{"slug":"stats-slug"}'
		});
		expect(context.analyticsGetList).toHaveBeenCalledWith(1, 10, {
			filter: 'FILTER:author = {:recordId}:{"recordId":"url_1"}',
			sort: '-created',
			fields: 'id,utm_country,utm_userAgent,created'
		});
		expect(result.slug).toBe('stats-slug');
		expect(result.subdomain).toBe('playlist');
		expect(result.utmView).toBe(99);
		expect(result.destinationMeta).toEqual({
			title: 'Focus Playlist',
			thumbnailUrl: 'https://i.scdn.co/image/cover'
		});
		expect(result.pagination).toEqual({ page: 1, perPage: 10, totalItems: 2, totalPages: 1 });
		expect(result.analytics).toHaveLength(2);
		expect(result.analytics[0]).toMatchObject({
			countryCode: 'VN',
			countryLabel: 'Vietnam',
			browserName: 'Chrome',
			osName: 'Android'
		});
		expect(result.analytics[0]).not.toHaveProperty('utm_userAgent');
		expect(result.breakdowns.topBrowser).toMatchObject({ label: 'Chrome', count: 2 });
		expect(setHeaders).toHaveBeenCalledWith({
			'Cache-Control': 'public, max-age=15, s-maxage=30'
		});
	});

	it('supports ?page=N server pagination and fetches breakdown sample when totalItems > perPage', async () => {
		const analyticsGetList = vi
			.fn()
			.mockResolvedValueOnce({
				items: [
					{ id: 'a11', utm_country: 'DE', utm_userAgent: '', created: '2026-02-28T06:00:00.000Z' }
				],
				page: 2,
				totalItems: 25,
				totalPages: 3
			})
			.mockResolvedValueOnce({
				items: [
					{ id: 'a1', utm_country: 'VN', utm_userAgent: '', created: '2026-02-28T08:00:00.000Z' }
				]
			});

		const context = createContext({
			viewListGetList: vi.fn(async () => ({
				items: [
					{ id: 'url_1', id_url: 'big', from: 'https://open.spotify.com/track/1', utm_view: 500 }
				]
			})),
			analyticsGetList
		});

		const result = await load({
			params: { slug: 'big' },
			locals: context.locals,
			url: new URL('http://127.0.0.1/big/s?page=2'),
			fetch: vi.fn(async () => new Response(null, { status: 404 })),
			setHeaders: vi.fn()
		});

		expect(analyticsGetList).toHaveBeenNthCalledWith(1, 2, 10, {
			filter: 'FILTER:author = {:recordId}:{"recordId":"url_1"}',
			sort: '-created',
			fields: 'id,utm_country,utm_userAgent,created'
		});
		expect(analyticsGetList).toHaveBeenNthCalledWith(2, 1, 50, {
			filter: 'FILTER:author = {:recordId}:{"recordId":"url_1"}',
			sort: '-created',
			fields: 'id,utm_country,utm_userAgent,created'
		});
		expect(result.pagination).toEqual({ page: 2, perPage: 10, totalItems: 25, totalPages: 3 });
		expect(result.breakdowns.topCountry?.countryCode).toBe('VN');
	});

	it('supports ?mock=1 on localhost with paginated parsed mock events', async () => {
		const context = createContext();
		const result = await load({
			params: { slug: 'demo' },
			locals: context.locals,
			url: new URL('http://127.0.0.1/demo/s?mock=1&page=2')
		});

		expect(context.viewListGetList).not.toHaveBeenCalled();
		expect(result.pagination).toEqual({ page: 2, perPage: 10, totalItems: 11, totalPages: 2 });
		expect(result.analytics).toHaveLength(1);
	});

	it('returns 404 when the slug does not exist', async () => {
		const context = createContext({
			viewListGetList: vi.fn(async () => ({ items: [] }))
		});

		await expect(
			load({
				params: { slug: 'missing' },
				locals: context.locals,
				url: new URL('http://127.0.0.1/missing/s')
			})
		).rejects.toMatchObject({ status: 404 });
	});

	it('returns 500 on unexpected PocketBase errors', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const context = createContext({
			viewListGetList: vi.fn(async () => ({
				items: [{ id: 'url_2', from: 'https://open.spotify.com/album/xyz', utm_view: 2 }]
			})),
			analyticsGetList: vi.fn(async () => {
				const err = new Error('db failed');
				err.status = 503;
				throw err;
			})
		});

		await expect(
			load({
				params: { slug: 'failure' },
				locals: context.locals,
				url: new URL('http://127.0.0.1/failure/s')
			})
		).rejects.toMatchObject({ status: 500 });
	});
});
