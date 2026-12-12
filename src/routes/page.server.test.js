import { describe, expect, it, vi } from 'vitest';
import { load } from './+page.server.js';

describe('GET / load', () => {
	it('hydrates SSR homeData from /api/home-data', async () => {
		const fetch = vi.fn(async () => ({
			ok: true,
			json: async () => ({
				totalLinkCreated: 66000,
				totalClicks: 1200000,
				top: [{ id_url: 'top1', utm_view: 500 }],
				recent: [{ id_url: 'rec1', created: '2026-12-01' }]
			})
		}));

		const result = await load({ fetch });

		expect(fetch).toHaveBeenCalledWith('/api/home-data');
		expect(result.homeDataLoaded).toBe(true);
		expect(result.homeData.totalLinkCreated).toBe(66000);
		expect(result.homeData.totalClicks).toBe(1200000);
		expect(result.homeData.top).toHaveLength(1);
		expect(result.homeData.recent).toHaveLength(1);
	});

	it('degrades gracefully when /api/home-data fails', async () => {
		const fetch = vi.fn(async () => ({ ok: false, status: 502 }));

		const result = await load({ fetch });

		expect(result).toEqual({
			homeData: null,
			homeDataLoaded: false
		});
	});

	it('degrades gracefully when fetch throws', async () => {
		const fetch = vi.fn(async () => {
			throw new Error('network down');
		});

		const result = await load({ fetch });

		expect(result).toEqual({
			homeData: null,
			homeDataLoaded: false
		});
	});
});
