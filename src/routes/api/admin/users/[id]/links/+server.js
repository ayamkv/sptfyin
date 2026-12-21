import { json, error } from '@sveltejs/kit';
import { proxyAdminEndpoint } from '$lib/server/admin-proxy';

export const GET = async ({ locals, params, fetch }) => {
	const id = String(params.id || '').trim();
	if (!id) throw error(400, 'User id is required');
	return json(
		await proxyAdminEndpoint({
			locals,
			path: `/api/admin/users/${encodeURIComponent(id)}/links`,
			fetchFn: fetch
		})
	);
};
