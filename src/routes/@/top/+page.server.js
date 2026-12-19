import { getTopLinks } from '$lib/pocketbase';

export async function load({ fetch }) {
	try {
		const result = await getTopLinks(10, 1, fetch);
		return { records: result.items || [], hasError: false };
	} catch {
		return { records: [], hasError: true };
	}
}
