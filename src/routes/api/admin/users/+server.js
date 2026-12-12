import { json } from '@sveltejs/kit';
import { proxyAdminEndpoint } from '$lib/server/admin-proxy';

export const GET = async ({ locals, url, fetch }) => {
	const searchParams = new URLSearchParams();
	const q = url.searchParams.get('q');
	const page = url.searchParams.get('page');
	const perPage = url.searchParams.get('perPage');
	if (q) searchParams.set('q', q);
	if (page) searchParams.set('page', page);
	if (perPage) searchParams.set('perPage', perPage);

	const data = await proxyAdminEndpoint({
		locals,
		path: '/api/admin/users',
		searchParams,
		fetchFn: fetch
	});

	return json(data);
};
