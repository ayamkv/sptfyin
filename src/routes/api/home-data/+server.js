import { error, json } from '@sveltejs/kit';
import { getRecentRecords, getTopLinks } from '$lib/pocketbase';
import { fetchPocketBase, pocketBaseURL } from '$lib/pocketbase-url';

const STATS_TTL = 600;

async function count(fetch, collection) {
	const response = await fetchPocketBase(
		fetch,
		`${pocketBaseURL}/api/collections/${collection}/records?perPage=1&page=1&fields=id`,
		{ credentials: 'omit' }
	);
	if (!response.ok) error(502, 'Failed to fetch counters');
	const { totalItems } = await response.json();
	if (!Number.isSafeInteger(totalItems) || totalItems < 0) error(502, 'Invalid counter');
	return totalItems;
}

async function statistics(fetch, url) {
	// Cache only the public numbers, never the request's headers, cookies or page response.
	const cache = globalThis.caches?.default;
	const key = url && new URL('/api/home-data?section=stats', url).href;
	if (cache && key) {
		try {
			const hit = await cache.match(key);
			if (hit) return await hit.json();
		} catch (err) {
			console.warn('Stats cache read failed', err);
		}
	}
	const [totalLinkCreated, totalClicks] = await Promise.all([
		count(fetch, 'viewList'),
		count(fetch, 'analytics')
	]);
	const stats = { totalLinkCreated, totalClicks };
	if (cache && key) {
		try {
			await cache.put(
				key,
				json(stats, { headers: { 'Cache-Control': `public, max-age=${STATS_TTL}` } })
			);
		} catch (err) {
			console.warn('Stats cache write failed', err);
		}
	}
	return stats;
}

async function links(fetch) {
	const [top, recent] = await Promise.all([
		getTopLinks(4, 1, fetch),
		getRecentRecords('viewList', 4, 1, fetch, true)
	]);
	return { top: top.items.slice(0, 4), recent: recent.items.slice(0, 4) };
}

export async function GET({ fetch, setHeaders, url }) {
	const section = url?.searchParams.get('section');
	// Keep the combined response for existing clients.
	try {
		const [lists, stats] = await Promise.all([
			section === 'stats' ? null : links(fetch),
			section === 'links' ? null : statistics(fetch, url)
		]);
		setHeaders({ 'Cache-Control': section === 'stats' ? 'private, max-age=60' : 'no-store' });
		return json({ ...lists, ...stats });
	} catch {
		error(502, 'Failed to fetch data from PocketBase');
	}
}
