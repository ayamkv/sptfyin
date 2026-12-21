import { json, error } from '@sveltejs/kit';
import { proxyAdminEndpoint } from '$lib/server/admin-proxy';

export const POST = async ({ locals, params, url, fetch }) => {
	const id = String(params.id || '').trim();
	const targetUserId = String(url.searchParams.get('targetUserId') || '').trim();
	if (!id || !targetUserId) throw error(400, 'Source and target user ids are required');
	const searchParams = new URLSearchParams({ targetUserId });
	const linkIds = url.searchParams.get('linkIds');
	if (linkIds) searchParams.set('linkIds', linkIds);
	return json(
		await proxyAdminEndpoint({
			locals,
			path: `/api/admin/users/${encodeURIComponent(id)}/transfer`,
			method: 'POST',
			searchParams,
			fetchFn: fetch
		})
	);
};
