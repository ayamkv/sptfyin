import { error } from '@sveltejs/kit';
import { isAdminAuthorized } from '$lib/server/admin-auth';

/**
 * Guard and proxy an authenticated admin request to PocketBase custom admin hooks.
 *
 * @param {{ locals: any, path: string, method?: string, searchParams?: URLSearchParams, fetchFn?: typeof fetch }} options
 */
export async function proxyAdminEndpoint({
	locals,
	path,
	method = 'GET',
	searchParams,
	fetchFn = fetch
}) {
	if (!isAdminAuthorized(locals)) {
		throw error(403, 'Admin access required.');
	}

	const baseUrl = String(locals.pb?.baseUrl || '').replace(/\/+$/, '');
	if (!baseUrl) {
		throw error(503, 'PocketBase unavailable');
	}

	const queryStr = searchParams && searchParams.toString() ? `?${searchParams.toString()}` : '';
	const targetUrl = `${baseUrl}${path}${queryStr}`;
	const headers = { Accept: 'application/json' };
	if (locals.pb?.authStore?.token) {
		headers.Authorization = locals.pb.authStore.token;
	}

	const response = await fetchFn(targetUrl, {
		method,
		headers
	});

	if (!response.ok) {
		const payload = await response.json().catch(() => null);
		const message = payload?.message || `PocketBase returned ${response.status}`;
		throw error(response.status >= 400 ? response.status : 502, message);
	}

	return response.json();
}
