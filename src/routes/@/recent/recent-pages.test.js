import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enableTabNavigation, invalidatePublicTabs, publicTab } from '$lib/public-tabs';
import { loadRecent, recentPage } from './recent-pages';

vi.mock('$app/env', () => ({ browser: true }));

beforeEach(() => {
	enableTabNavigation();
	invalidatePublicTabs();
});

afterEach(() => vi.useRealTimers());

describe('Recent pagination', () => {
	it('fills the first rows with fresh Home links only while loading', async () => {
		vi.useFakeTimers();
		const recent = [{ id_url: 'preview' }];
		const home = publicTab('home', async () => ({ recent }));
		await home({}).pending;
		const items = [{ id_url: 'latest' }];
		const fetch = vi.fn(async () => Response.json({ items, totalItems: 105 }));
		const page = loadRecent({ fetch });
		expect(page.preview).toEqual(recent);
		expect(await page.pending).toMatchObject({ records: items, totalPages: 11 });
		expect(loadRecent({ fetch }).records).toEqual(items);
		expect(fetch).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(60_000);
		const refresh = loadRecent({ fetch });
		expect(refresh.preview).toBeUndefined();
		await refresh.pending;
	});

	it('shares a preloaded page with clicks and revisits without recounting links', async () => {
		const items = [{ id_url: 'page2' }];
		const fetch = vi.fn(async () => Response.json({ items, totalPages: -1 }));
		const preload = recentPage(2, fetch);
		expect(recentPage(2, fetch).pending).toBe(preload.pending);
		await preload.pending;
		expect(recentPage(2, fetch).records).toEqual(items);
		expect(recentPage(2, fetch).totalPages).toBeUndefined();
		expect(fetch).toHaveBeenCalledTimes(1);
		const query = new URL(fetch.mock.calls[0][0], 'https://example.com').searchParams;
		expect(query.get('page')).toBe('2');
		expect(query.get('skipTotal')).toBe('1');
		expect(query.get('perPage')).toBe('11');
		invalidatePublicTabs();
		await recentPage(2, fetch).pending;
		expect(fetch).toHaveBeenCalledTimes(2);
	});

	it('retries a failed preload and keeps pages separate', async () => {
		const fetch = vi
			.fn()
			.mockResolvedValueOnce(new Response(null, { status: 502 }))
			.mockResolvedValueOnce(Response.json({ items: [{ id_url: 'second' }] }))
			.mockResolvedValueOnce(Response.json({ items: [{ id_url: 'first' }] }));
		expect((await recentPage(2, fetch).pending).hasError).toBe(true);
		await recentPage(2, fetch).pending;
		await loadRecent({ fetch }).pending;
		expect(recentPage(2, fetch).records[0].id_url).toBe('second');
		expect(loadRecent({ fetch }).records[0].id_url).toBe('first');
	});
});
