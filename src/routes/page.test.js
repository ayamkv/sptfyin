import { describe, expect, it, vi } from 'vitest';
import { load } from './+page.js';

describe('GET / load', () => {
	it('renders home lists without waiting for global counts', async () => {
		const fetch = vi.fn(async () => ({
			ok: true,
			json: async () => ({
				top: [{ id_url: 'top1', utm_view: 500 }],
				recent: [{ id_url: 'rec1', created: '2026-12-01' }]
			})
		}));

		const result = await load({ fetch });

		expect(fetch).toHaveBeenCalledWith('/api/home-data?section=links', { credentials: 'omit' });
		expect(result.hasError).toBe(false);
		expect(result.top).toHaveLength(1);
		expect(result.recent).toHaveLength(1);
	});

	it('degrades gracefully when /api/home-data fails', async () => {
		const fetch = vi.fn(async () => ({ ok: false, status: 502 }));

		const result = await load({ fetch });

		expect(result).toEqual({
			top: [],
			recent: [],
			hasError: true
		});
	});

	it('degrades gracefully when fetch throws', async () => {
		const fetch = vi.fn(async () => {
			throw new Error('network down');
		});

		const result = await load({ fetch });

		expect(result).toEqual({
			top: [],
			recent: [],
			hasError: true
		});
	});
});
