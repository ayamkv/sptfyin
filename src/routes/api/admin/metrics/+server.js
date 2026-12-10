import { json, error } from '@sveltejs/kit';
import { isAdminAuthorized } from '$lib/server/admin-auth';
import {
	buildAdminMetrics,
	formatAdminMetricsError,
	parseDaysParam
} from '$lib/server/admin-metrics';

export async function GET({ locals, url }) {
	if (!locals.user) throw error(401, 'Authentication required');

	const adminCheck = isAdminAuthorized(locals);
	if (!adminCheck.allowed) {
		throw error(403, 'Admin access required');
	}

	const rangeDays = parseDaysParam(url.searchParams.get('days'));
	const refresh = url.searchParams.get('refresh') === '1';

	try {
		const metrics = await buildAdminMetrics({
			pb: locals.pb,
			days: rangeDays,
			refresh
		});

		return json(metrics);
	} catch (err) {
		console.error('[Admin Metrics API] Failed to build metrics', {
			message: err?.message,
			upstreamStatus: err?.upstreamStatus
		});
		const status = err?.upstreamStatus === 403 ? 502 : 500;
		throw error(status, formatAdminMetricsError(err));
	}
}
