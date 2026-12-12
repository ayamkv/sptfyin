import { describe, expect, it, vi } from 'vitest';
import { GET } from './+server.js';

function mockResponse(body, ok = true, status = 200) {
	return {
		ok,
		status,
		json: async () => body
	};
}

function createMockFetch(viewListTotal, analyticsTotal, topItems, recentItems = []) {
	return vi.fn(async (url) => {
		const urlStr = typeof url === 'string' ? url : url.toString();

		if (urlStr.includes('viewList') && urlStr.includes('sort=-utm_view')) {
			return mockResponse({
				items: topItems || [],
				totalItems: topItems?.length || 0
			});
		}
		if (urlStr.includes('viewList') && urlStr.includes('sort=-created')) {
			return mockResponse({
				items: recentItems || [],
				totalItems: recentItems?.length || 0
			});
		}
		if (urlStr.includes('analytics')) {
			return mockResponse({
				items: [],
				totalItems: analyticsTotal || 0
			});
		}
		return mockResponse({
			items: [],
			totalItems: viewListTotal || 0
		});
	});
}

describe('GET /api/home-data', () => {
	it('returns counters, top links, and recent links', async () => {
		const topItems = [
			{
				id_url: 'top1',
				from: 'https://spotify.com/track/3',
				created: '2026-01-01',
				subdomain: 'sptfy.in',
				utm_view: 100
			}
		];
		const recentItems = [
			{
				id_url: 'rec1',
				from: 'https://spotify.com/track/9',
				created: '2026-06-01',
				subdomain: 'sptfy.in'
			}
		];

		const mockFetch = createMockFetch(42, 500, topItems, recentItems);

		const response = await GET({ fetch: mockFetch, setHeaders: vi.fn() });
		const data = await response.json();

		expect(data.totalLinkCreated).toBe(42);
		expect(data.totalClicks).toBe(500);
		expect(data.top).toHaveLength(1);
		expect(data.top[0].utm_view).toBe(100);
		expect(data.recent).toHaveLength(1);
		expect(data.recent[0].id_url).toBe('rec1');
	});

	it('caps top and recent arrays at 4 items', async () => {
		const many = Array.from({ length: 6 }, (_, i) => ({
			id_url: `slug${i}`,
			from: `https://open.spotify.com/track/${i}`,
			created: '2026-06-01',
			subdomain: 'sptfy.in',
			utm_view: 10 - i
		}));

		const mockFetch = createMockFetch(10, 20, many, many);
		const response = await GET({ fetch: mockFetch, setHeaders: vi.fn() });
		const data = await response.json();

		expect(data.top).toHaveLength(4);
		expect(data.recent).toHaveLength(4);
	});

	it('handles empty state gracefully', async () => {
		const mockFetch = createMockFetch(0, 0, [], []);

		const response = await GET({ fetch: mockFetch, setHeaders: vi.fn() });
		const data = await response.json();

		expect(data.totalLinkCreated).toBe(0);
		expect(data.totalClicks).toBe(0);
		expect(data.top).toHaveLength(0);
		expect(data.recent).toHaveLength(0);
	});

	it('throws 502 on PocketBase failure', async () => {
		await expect(async () => {
			const fetch = vi.fn().mockResolvedValue(mockResponse({}, false, 502));
			await GET({ fetch, setHeaders: vi.fn() });
		}).rejects.toThrow();
	});

	it('sets edge cache headers', async () => {
		const setHeaders = vi.fn();
		const mockFetch = createMockFetch(0, 0, [], []);

		await GET({ fetch: mockFetch, setHeaders });

		expect(setHeaders).toHaveBeenCalledWith({
			'Cache-Control': expect.stringContaining('s-maxage=3600')
		});
	});
});
