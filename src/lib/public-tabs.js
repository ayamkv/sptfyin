import { browser } from '$app/env';

// Only the three public lists live here. Never share state across server requests.
const tabs = new Map();
let mounted = false;

export function enableTabNavigation() {
	mounted = true;
}

export function invalidatePublicTabs() {
	tabs.clear();
}

export function cachedPublicTab(key) {
	const entry = browser && tabs.get(key);
	if (entry?.expires > Date.now()) return entry.data;
}

export function publicTab(key, read) {
	return ({ fetch }) => {
		if (!browser) return read(fetch);

		const cached = cachedPublicTab(key);
		if (cached) return cached;
		let entry = tabs.get(key);
		if (!entry?.pending) {
			entry = {};
			tabs.set(key, entry);
			entry.pending = read(fetch).then((data) => {
				entry.pending = null;
				if (!data.hasError) {
					entry.data = data;
					entry.expires = Date.now() + 60_000;
				}
				return data;
			});
		}

		// Hydration reuses Kit's embedded fetch response. Later visits can paint
		// the destination immediately, even while its first request is in flight.
		return mounted ? { pending: entry.pending } : entry.pending;
	};
}

export const STATS_INTERVAL = 5 * 60_000;
let stats;
let statsRequest;

// Called only from onMount. A quick trip away and back reuses even a cold request.
export function loadStats() {
	if (stats?.expires > Date.now()) return Promise.resolve(stats.data);
	statsRequest ??= fetch('/api/home-data?section=stats', { credentials: 'omit' })
		.then(async (response) => {
			if (!response.ok) throw new Error('Could not load global counters');
			const data = await response.json();
			stats = { data, expires: Date.now() + STATS_INTERVAL };
			return data;
		})
		.finally(() => {
			statsRequest = null;
		});
	return statsRequest;
}

export async function fetchHomeLinks(fetch) {
	try {
		const response = await fetch('/api/home-data?section=links', { credentials: 'omit' });
		if (!response.ok) throw new Error('Could not load public links');
		const { top, recent } = await response.json();
		if (!Array.isArray(top) || !Array.isArray(recent)) throw new Error('Invalid public links');
		return { top, recent, hasError: false };
	} catch {
		return { top: [], recent: [], hasError: true };
	}
}
