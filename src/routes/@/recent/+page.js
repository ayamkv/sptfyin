import { publicTab } from '$lib/public-tabs';
import { getRecentRecords } from '$lib/pocketbase';

export const load = publicTab('recent', async (fetch) => {
	try {
		const result = await getRecentRecords('viewList', 10, 1, fetch);
		return {
			records: result.items || [],
			totalPages: Math.max(1, result.totalPages || Math.ceil((result.totalItems || 0) / 10)),
			hasError: false
		};
	} catch {
		return { records: [], totalPages: 1, hasError: true };
	}
});
