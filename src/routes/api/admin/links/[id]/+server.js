import { json, error } from '@sveltejs/kit';
import { proxyAdminEndpoint } from '$lib/server/admin-proxy';
import { clearMetricsCache } from '$lib/server/admin-metrics';
import { writeRedirectTombstone } from '$lib/server/redirect-kv';

export const DELETE = async ({ locals, params, platform, fetch }) => {
	const id = String(params.id || '').trim();
	if (!id) {
		throw error(400, 'Link id is required');
	}

	const result = await proxyAdminEndpoint({
		locals,
		path: `/api/admin/links/${encodeURIComponent(id)}`,
		method: 'DELETE',
		fetchFn: fetch
	});

	if (result?.id_url) {
		writeRedirectTombstone(platform, result.id_url);
	}
	clearMetricsCache();

	return json(result);
};
