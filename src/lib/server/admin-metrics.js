const DEFAULT_RANGE_DAYS = 30;
const SUPPORTED_RANGE_DAYS = new Set([0, 7, 30, 90]);
const CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes

/** @type {Map<number, { data: object, timestamp: number }>} */
const metricsCache = new Map();

/** Clear the metrics cache. Exported for testing. */
export function clearMetricsCache() {
	metricsCache.clear();
}

export function parseDaysParam(value) {
	if (value === null || value === undefined || value === '') {
		return DEFAULT_RANGE_DAYS;
	}
	const number = Number(value);
	if (!SUPPORTED_RANGE_DAYS.has(number)) return DEFAULT_RANGE_DAYS;
	return number;
}

export function formatAdminMetricsError(err) {
	if (err?.upstreamStatus === 403) {
		return 'Failed to load admin metrics (PocketBase returned 403 — check ADMIN_EMAIL_ALLOWLIST / ADMIN_USER_ID_ALLOWLIST in PocketBase .env).';
	}
	if (err?.upstreamStatus) {
		return `Failed to load admin metrics (PocketBase returned ${err.upstreamStatus}).`;
	}
	return 'Failed to load admin metrics';
}

/**
 * Fetch admin metrics from the PocketBase custom endpoint.
 * This replaces the old pagination + JS aggregation approach with a single
 * HTTP call to `/api/admin/stats` which runs SQL aggregation server-side.
 *
 * @param {{ pb: import('pocketbase').default, days?: number, refresh?: boolean }} options
 * @returns {Promise<object>}
 */
export async function buildAdminMetrics({ pb, days = DEFAULT_RANGE_DAYS, refresh = false }) {
	const rangeDays = parseDaysParam(days);

	if (!refresh) {
		const cached = metricsCache.get(rangeDays);
		if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
			return cached.data;
		}
	}

	const baseUrl = pb.baseUrl.replace(/\/+$/, '');
	const refreshQuery = refresh ? '&refresh=1' : '';
	const url = `${baseUrl}/api/admin/stats?days=${rangeDays}${refreshQuery}`;

	// The PB route checks the admin itself, so forward the caller's auth token.
	const headers = { 'Content-Type': 'application/json' };
	if (pb.authStore?.token) headers.Authorization = pb.authStore.token;

	const response = await fetch(url, {
		method: 'GET',
		headers
	});

	if (!response.ok) {
		const text = await response.text().catch(() => '');
		const err = new Error(
			`PB admin stats endpoint returned ${response.status}: ${text.slice(0, 200)}`
		);
		err.upstreamStatus = response.status;
		throw err;
	}

	const data = await response.json();

	metricsCache.set(rangeDays, { data, timestamp: Date.now() });

	return data;
}
