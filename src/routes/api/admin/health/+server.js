import { json } from '@sveltejs/kit';
import { proxyAdminEndpoint } from '$lib/server/admin-proxy';

export const GET = async ({ locals, fetch }) => {
	const data = await proxyAdminEndpoint({
		locals,
		path: '/api/admin/health',
		fetchFn: fetch
	});

	return json(data);
};
