import { getRecentRecords } from '$lib/pocketbase';
import { cachedPublicTab, publicTab } from '$lib/public-tabs';

export const PAGE_SIZE = 10;
export const MAX_LINK_PAGES = 25;

export function recentPage(page, fetcher = fetch) {
	const first = page === 1;
	const load = publicTab(`recent:${page}`, async (fetch) => {
		try {
			// Fetch one extra row so pagination does not need a full public-view count.
			const result = await getRecentRecords('viewList', PAGE_SIZE + 1, page, fetch, true);
			if (!Array.isArray(result.items)) throw new Error('Invalid recent links');
			const totalItems = Number(result.totalItems);
			const reportedTotalPages = Number(result.totalPages);
			const totalPages = first
				? reportedTotalPages > 0
					? reportedTotalPages
					: totalItems > 0
						? Math.ceil(totalItems / PAGE_SIZE)
						: undefined
				: undefined;
			return {
				records: result.items.slice(0, PAGE_SIZE),
				totalPages,
				hasNext: result.items.length > PAGE_SIZE,
				hasError: false
			};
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
