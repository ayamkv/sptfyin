import { getRecentRecords } from '$lib/pocketbase';
import { cachedPublicTab, publicTab } from '$lib/public-tabs';

export const PAGE_SIZE = 10;
export const MAX_LINK_PAGES = 25;

export function recentPage(page, fetcher = fetch) {
	const first = page === 1;
	const load = publicTab(`recent:${page}`, async (fetch) => {
		try {
			// The first page supplies the count for the rest of this visit.
			const result = await getRecentRecords('viewList', PAGE_SIZE, page, fetch, !first);
			if (!Array.isArray(result.items)) throw new Error('Invalid recent links');
			const totalPages = first
				? Math.max(1, result.totalPages || Math.ceil((result.totalItems || 0) / PAGE_SIZE))
				: undefined;
			return { records: result.items, totalPages, hasError: false };
		} catch {
			return { records: [], hasError: true };
		}
	});
	return load({ fetch: fetcher });
}

export function loadRecent({ fetch }) {
	const result = recentPage(1, fetch);
	// Reuse the four visible Home links while the full first page is in flight.
	if (result.pending) return { ...result, preview: cachedPublicTab('home')?.recent };
	return result;
}
