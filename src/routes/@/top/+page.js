import { publicTab } from '$lib/public-tabs';
import { getTopLinks } from '$lib/pocketbase';

export const load = publicTab('top', async (fetch) => {
	try {
		const result = await getTopLinks(10, 1, fetch);
		return { records: result.items || [], hasError: false };
	} catch {
		return { records: [], hasError: true };
	}
});
