import { publicTab } from '$lib/public-tabs';

export const load = publicTab('home', async (fetch) => {
	try {
		const response = await fetch('/api/home-data?section=links', { credentials: 'omit' });
		if (!response.ok) throw new Error('Could not load public links');
		const { top, recent } = await response.json();
		return { top, recent, hasError: false };
	} catch {
		return { top: [], recent: [], hasError: true };
	}
});
