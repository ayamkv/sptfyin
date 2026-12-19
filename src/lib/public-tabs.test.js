import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/env', () => ({ browser: true }));

async function setup() {
	const tabs = await import('./public-tabs');
	tabs.enableTabNavigation();
	return tabs;
}

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.resetModules();
});

describe('public tab navigation', () => {
	it('awaits hydration and reuses its data after mounting', async () => {
		const { publicTab, enableTabNavigation } = await import('./public-tabs');
		const read = vi.fn().mockResolvedValue({ records: ['one'] });
		const load = publicTab('top', read);
		expect(await load({})).toEqual({ records: ['one'] });
		enableTabNavigation();
		expect(load({})).toEqual({ records: ['one'] });
		expect(read).toHaveBeenCalledTimes(1);
	});
	it('returns immediately, shares in-flight requests and expires after a minute', async () => {
		vi.useFakeTimers();
		const { publicTab } = await setup();
		const read = vi.fn().mockResolvedValue({ records: ['one'] });
		const load = publicTab('recent', read);
		const first = load({});
		expect(first.pending).toBeInstanceOf(Promise);
		expect(load({}).pending).toBe(first.pending);
		await first.pending;
		expect(load({}).records).toEqual(['one']);
		vi.advanceTimersByTime(60_000);
		await load({}).pending;
		expect(read).toHaveBeenCalledTimes(2);
	});
	it('does not restore old results after a mutation or cache failures', async () => {
		const { publicTab, invalidatePublicTabs } = await setup();
		const read = vi
			.fn()
			.mockResolvedValueOnce({ records: ['deleted'] })
			.mockResolvedValueOnce({ hasError: true })
			.mockResolvedValueOnce({ records: [] });
		const load = publicTab('home', read);
		const first = load({});
		invalidatePublicTabs();
		await first.pending;
		expect(await load({}).pending).toEqual({ hasError: true });
		expect(await load({}).pending).toEqual({ records: [] });
		expect(load({}).records).toEqual([]);
	});
	it('shares the stats request across visits and retries a failed refresh', async () => {
		vi.useFakeTimers();
		const { loadStats, STATS_INTERVAL } = await setup();
		const fetch = vi
			.fn()
			.mockResolvedValueOnce(Response.json({ totalClicks: 42 }))
			.mockResolvedValueOnce(new Response(null, { status: 502 }))
			.mockResolvedValueOnce(Response.json({ totalClicks: 45 }));
		vi.stubGlobal('fetch', fetch);
		expect(loadStats()).toBe(loadStats());
		expect(await loadStats()).toEqual({ totalClicks: 42 });
		expect(await loadStats()).toEqual({ totalClicks: 42 });
		expect(fetch).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(STATS_INTERVAL);
		await expect(loadStats()).rejects.toThrow();
		expect(await loadStats()).toEqual({ totalClicks: 45 });
	});
});
