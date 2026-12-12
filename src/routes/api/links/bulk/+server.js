import { json, error } from '@sveltejs/kit';
import { isMaintenanceActive, getMaintenanceState } from '$lib/maintenance';
import { writeRedirectTombstone } from '$lib/server/redirect-kv';

const MAX_BULK_DELETE = 5; // Free tier limit

export async function DELETE({ locals, request, platform }) {
	if (isMaintenanceActive()) {
		const state = getMaintenanceState();
		throw error(503, state.message || 'Service temporarily unavailable for maintenance');
	}
	if (!locals.user) throw error(401, 'Authentication required');

	let body;
	try {
		body = await request.json();
	} catch {
		throw error(400, 'Invalid JSON body');
	}

	const { ids } = body ?? {};

	if (!ids || !Array.isArray(ids) || ids.length === 0) {
		throw error(400, 'ids array is required');
	}

	const sanitizedIds = [...new Set(ids)]
		.filter((id) => typeof id === 'string')
		.map((id) => id.trim())
		.filter(Boolean);

	if (sanitizedIds.length === 0) {
		throw error(400, 'ids array must contain valid record ids');
	}

	if (sanitizedIds.length > MAX_BULK_DELETE) {
		throw error(400, `Cannot delete more than ${MAX_BULK_DELETE} links at once (free tier limit)`);
	}

	const results = {
		deleted: [],
		failed: []
	};

	for (const id of sanitizedIds) {
		try {
			// Verify ownership
			const record = await locals.pb.collection('random_short').getOne(id);

			if (record.user !== locals.user.id) {
				results.failed.push({ id, reason: 'Not authorized' });
				continue;
			}

			// Delete the record
			await locals.pb.collection('random_short').delete(id);
			if (record?.id_url) {
				writeRedirectTombstone(platform, record.id_url);
			}
			results.deleted.push(id);
		} catch (e) {
			console.error(`[API Bulk Delete] Failed to delete ${id}:`, e);
			results.failed.push({ id, reason: e?.message || 'Delete failed' });
		}
	}

	return json(results);
}
