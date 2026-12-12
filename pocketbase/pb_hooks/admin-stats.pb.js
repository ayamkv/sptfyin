/// <reference path="../pb_data/types.d.ts" />

// Admin stats endpoint — returns pre-computed analytics via SQL aggregation
// with in-process PocketBase store caching ($app.store()) and index-friendly queries.
// Callers must be superusers or allowlisted admins. The allowlists use the same
// env vars and rules as src/lib/server/admin-auth.js (either list may be unset).

routerAdd('GET', '/api/admin/stats', (e) => {
	function parseAllowlist(value, lowercase) {
		return String(value || '')
			.split(/[\n,;]/)
			.map((entry) => entry.trim())
			.filter(Boolean)
			.map((entry) => (lowercase ? entry.toLowerCase() : entry));
	}

	function isAdmin() {
		if (e.hasSuperuserAuth()) return true;
		if (!e.auth) return false;

		const userIds = parseAllowlist(process.env.ADMIN_USER_ID_ALLOWLIST, false);
		const emails = parseAllowlist(process.env.ADMIN_EMAIL_ALLOWLIST, true);
		const email = e.auth.getString('email').trim().toLowerCase();

		return userIds.includes(e.auth.id) || (email !== '' && emails.includes(email));
	}

	if (!isAdmin()) {
		return e.json(403, { message: 'Admin access required.' });
	}

	const query = e.request.url.query();
	const daysParam = query.get('days') || '30';
	const days = parseInt(daysParam, 10);
	const validDays = [0, 7, 30, 90];
	const rangeDays = validDays.includes(days) ? days : 30;
	const isAllTime = rangeDays === 0;
	const forceRefresh = query.get('refresh') === '1' || query.get('refresh') === 'true';

	const cacheKey = 'admin_stats_v2_' + rangeDays;
	const cacheTtlMs = isAllTime ? 15 * 60 * 1000 : 5 * 60 * 1000;

	if (!forceRefresh) {
		try {
			const rawCached = $app.store().get(cacheKey);
			if (typeof rawCached === 'string' && rawCached.length > 0) {
				const parsed = JSON.parse(rawCached);
				if (parsed && parsed.data && Date.now() - parsed.cachedAt < cacheTtlMs) {
					const hit = Object.assign({}, parsed.data, { cached: true });
					return e.json(200, hit);
				}
			}
		} catch {
			// Ignore malformed cache entries and recompute
		}
	}

	// Build date filter for SQL (matches PocketBase RFC3339-like UTC string format)
	let sinceISO = null;
	if (!isAllTime) {
		const since = new Date();
		since.setUTCDate(since.getUTCDate() - (rangeDays - 1));
		since.setUTCHours(0, 0, 0, 0);
		sinceISO = since.toISOString().replace('T', ' ').replace('Z', '');
	}

	// ------------------------------------------------------------------
	// 1. Determine aggregation mode for time series
	// Uses substr(created, ...) instead of date()/strftime() where possible
	// to avoid per-row calendar parsing in SQLite.
	// ------------------------------------------------------------------
	let aggregation = 'day';
	let groupByExpr = 'substr(created, 1, 10)';

	if (isAllTime) {
		// Hits idx_random_short_created and idx_analytics_created in O(log N)
		const earliestResult = arrayOf(new DynamicModel({ earliest: '' }));
		$app
			.db()
			.newQuery(
				'SELECT MIN(created) AS earliest FROM (' +
					'SELECT MIN(created) AS created FROM random_short ' +
					'UNION ALL ' +
					'SELECT MIN(created) AS created FROM analytics' +
					')'
			)
			.all(earliestResult);

		let totalSpanDays = 30;
		if (earliestResult.length > 0 && earliestResult[0].earliest) {
			const earliest = new Date(earliestResult[0].earliest);
			const now = new Date();
			totalSpanDays = Math.ceil((now - earliest) / 86400000) + 1;
		}

		if (totalSpanDays > 365) {
			aggregation = 'month';
			groupByExpr = 'substr(created, 1, 7)';
		} else if (totalSpanDays > 90) {
			aggregation = 'week';
			groupByExpr = "strftime('%Y-W%W', created)";
		}
	}

	// ------------------------------------------------------------------
	// 2. Links per bucket (also yields linksCreatedInRange — and totalLinks on all-time)
	// ------------------------------------------------------------------
	const linksByBucket = arrayOf(new DynamicModel({ bucket: '', count: 0 }));
	if (isAllTime) {
		$app
			.db()
			.newQuery(
				'SELECT ' +
					groupByExpr +
					' AS bucket, COUNT(*) AS count ' +
					'FROM random_short ' +
					'GROUP BY bucket ORDER BY bucket'
			)
			.all(linksByBucket);
	} else {
		$app
			.db()
			.newQuery(
				'SELECT ' +
					groupByExpr +
					' AS bucket, COUNT(*) AS count ' +
					'FROM random_short WHERE created >= {:since} ' +
					'GROUP BY bucket ORDER BY bucket'
			)
			.bind({ since: sinceISO })
			.all(linksByBucket);
	}

	let linksCreatedInRange = 0;
	for (let i = 0; i < linksByBucket.length; i++) {
		linksCreatedInRange += linksByBucket[i].count;
	}

	// ------------------------------------------------------------------
	// 3. Total links count (all-time, skip redundant scan when isAllTime)
	// ------------------------------------------------------------------
	let totalLinks = linksCreatedInRange;
	if (!isAllTime) {
		const totalLinksResult = arrayOf(new DynamicModel({ count: 0 }));
		$app.db().newQuery('SELECT COUNT(*) AS count FROM random_short').all(totalLinksResult);
		totalLinks = totalLinksResult.length > 0 ? totalLinksResult[0].count : 0;
	}

	// ------------------------------------------------------------------
	// 4. Clicks per bucket (also yields clicksInRange; avoids separate COUNT(*) scan)
	// ------------------------------------------------------------------
	const clicksByBucket = arrayOf(new DynamicModel({ bucket: '', count: 0 }));
	if (isAllTime) {
		$app
			.db()
			.newQuery(
				'SELECT ' +
					groupByExpr +
					' AS bucket, COUNT(*) AS count ' +
					'FROM analytics ' +
					'GROUP BY bucket ORDER BY bucket'
			)
			.all(clicksByBucket);
	} else {
		$app
			.db()
			.newQuery(
				'SELECT ' +
					groupByExpr +
					' AS bucket, COUNT(*) AS count ' +
					'FROM analytics WHERE created >= {:since} ' +
					'GROUP BY bucket ORDER BY bucket'
			)
			.bind({ since: sinceISO })
			.all(clicksByBucket);
	}

	let clicksInRange = 0;
	for (let i = 0; i < clicksByBucket.length; i++) {
		clicksInRange += clicksByBucket[i].count;
	}

	// ------------------------------------------------------------------
	// 5. Country breakdown (top 10; covered by idx_analytics_created_country)
	// ------------------------------------------------------------------
	const countryBreakdown = arrayOf(new DynamicModel({ key: '', count: 0 }));
	if (isAllTime) {
		$app
			.db()
			.newQuery(
				"SELECT COALESCE(NULLIF(UPPER(TRIM(utm_country)), ''), 'UN') AS key, COUNT(*) AS count " +
					'FROM analytics GROUP BY key ORDER BY count DESC LIMIT 10'
			)
			.all(countryBreakdown);
	} else {
		$app
			.db()
			.newQuery(
				"SELECT COALESCE(NULLIF(UPPER(TRIM(utm_country)), ''), 'UN') AS key, COUNT(*) AS count " +
					'FROM analytics WHERE created >= {:since} ' +
					'GROUP BY key ORDER BY count DESC LIMIT 10'
			)
			.bind({ since: sinceISO })
			.all(countryBreakdown);
	}

	// ------------------------------------------------------------------
	// 6. Browser breakdown (top 10)
	// ------------------------------------------------------------------
	const browserBreakdown = arrayOf(new DynamicModel({ key: '', count: 0 }));
	const browserCaseExpr =
		'CASE ' +
		"WHEN utm_userAgent IS NULL OR utm_userAgent = '' THEN 'Unknown' " +
		"WHEN utm_userAgent LIKE '%Instagram%' THEN 'Instagram' " +
		"WHEN utm_userAgent LIKE '%FBAN%' OR utm_userAgent LIKE '%FBAV%' THEN 'Facebook' " +
		"WHEN utm_userAgent LIKE '%Edg%' THEN 'Edge' " +
		"WHEN utm_userAgent LIKE '%Chrome%' THEN 'Chrome' " +
		"WHEN utm_userAgent LIKE '%Safari%' THEN 'Safari' " +
		"WHEN utm_userAgent LIKE '%Firefox%' THEN 'Firefox' " +
		"ELSE 'Other' " +
		'END';

	if (isAllTime) {
		$app
			.db()
			.newQuery(
				'SELECT ' +
					browserCaseExpr +
					' AS key, COUNT(*) AS count ' +
					'FROM analytics GROUP BY key ORDER BY count DESC LIMIT 10'
			)
			.all(browserBreakdown);
	} else {
		$app
			.db()
			.newQuery(
				'SELECT ' +
					browserCaseExpr +
					' AS key, COUNT(*) AS count ' +
					'FROM analytics WHERE created >= {:since} ' +
					'GROUP BY key ORDER BY count DESC LIMIT 10'
			)
			.bind({ since: sinceISO })
			.all(browserBreakdown);
	}

	// ------------------------------------------------------------------
	// 7. Subdomain breakdown (top 10)
	// ------------------------------------------------------------------
	const subdomainBreakdown = arrayOf(new DynamicModel({ key: '', count: 0 }));
	if (isAllTime) {
		$app
			.db()
			.newQuery(
				"SELECT COALESCE(NULLIF(TRIM(subdomain), ''), 'sptfy.in') AS key, COUNT(*) AS count " +
					'FROM random_short GROUP BY key ORDER BY count DESC LIMIT 10'
			)
			.all(subdomainBreakdown);
	} else {
		$app
			.db()
			.newQuery(
				"SELECT COALESCE(NULLIF(TRIM(subdomain), ''), 'sptfy.in') AS key, COUNT(*) AS count " +
					'FROM random_short WHERE created >= {:since} ' +
					'GROUP BY key ORDER BY count DESC LIMIT 10'
			)
			.bind({ since: sinceISO })
			.all(subdomainBreakdown);
	}

	// ------------------------------------------------------------------
	// 7b. Content type breakdown (Spotify track/playlist/album/artist/show/episode)
	// ------------------------------------------------------------------
	const contentTypeBreakdown = arrayOf(new DynamicModel({ key: '', count: 0 }));
	const contentTypeCaseExpr =
		'CASE ' +
		"WHEN \"from\" LIKE '%/track/%' THEN 'track' " +
		"WHEN \"from\" LIKE '%/playlist/%' THEN 'playlist' " +
		"WHEN \"from\" LIKE '%/album/%' THEN 'album' " +
		"WHEN \"from\" LIKE '%/artist/%' THEN 'artist' " +
		"WHEN \"from\" LIKE '%/show/%' THEN 'show' " +
		"WHEN \"from\" LIKE '%/episode/%' THEN 'episode' " +
		"WHEN \"from\" LIKE '%/user/%' THEN 'user' " +
		"ELSE 'other' " +
		'END';

	if (isAllTime) {
		$app
			.db()
			.newQuery(
				'SELECT ' +
					contentTypeCaseExpr +
					' AS key, COUNT(*) AS count ' +
					'FROM random_short GROUP BY key ORDER BY count DESC'
			)
			.all(contentTypeBreakdown);
	} else {
		$app
			.db()
			.newQuery(
				'SELECT ' +
					contentTypeCaseExpr +
					' AS key, COUNT(*) AS count ' +
					'FROM random_short WHERE created >= {:since} ' +
					'GROUP BY key ORDER BY count DESC'
			)
			.bind({ since: sinceISO })
			.all(contentTypeBreakdown);
	}

	// ------------------------------------------------------------------
	// 7c. User totals (all-time + signups in selected range)
	// ------------------------------------------------------------------
	const totalUsersResult = arrayOf(new DynamicModel({ count: 0 }));
	$app.db().newQuery('SELECT COUNT(*) AS count FROM users').all(totalUsersResult);
	const totalUsers = totalUsersResult.length > 0 ? totalUsersResult[0].count : 0;

	let newUsersInRange = totalUsers;
	if (!isAllTime) {
		const newUsersResult = arrayOf(new DynamicModel({ count: 0 }));
		$app
			.db()
			.newQuery('SELECT COUNT(*) AS count FROM users WHERE created >= {:since}')
			.bind({ since: sinceISO })
			.all(newUsersResult);
		newUsersInRange = newUsersResult.length > 0 ? newUsersResult[0].count : 0;
	}

	// ------------------------------------------------------------------
	// 8. Top links (by utm_view, all-time; uses idx_random_short_utm_view)
	// ------------------------------------------------------------------
	const topLinks = arrayOf(
		new DynamicModel({ id: '', id_url: '', subdomain: '', utm_view: 0, created: '' })
	);
	$app
		.db()
		.newQuery(
			"SELECT id, id_url, COALESCE(NULLIF(TRIM(subdomain), ''), 'sptfy.in') AS subdomain, " +
				'COALESCE(utm_view, 0) AS utm_view, created ' +
				'FROM random_short ORDER BY utm_view DESC LIMIT 10'
		)
		.all(topLinks);

	// ------------------------------------------------------------------
	// 9. Top creators (top 10 by links created in range)
	// ------------------------------------------------------------------
	const topCreators = arrayOf(new DynamicModel({ userId: '', linksCreated: 0, totalClicks: 0 }));
	if (isAllTime) {
		$app
			.db()
			.newQuery(
				"SELECT COALESCE(NULLIF(TRIM(\"user\"), ''), 'guest') AS userId, " +
					'COUNT(*) AS linksCreated, COALESCE(SUM(utm_view), 0) AS totalClicks ' +
					'FROM random_short GROUP BY userId ORDER BY linksCreated DESC, totalClicks DESC LIMIT 10'
			)
			.all(topCreators);
	} else {
		$app
			.db()
			.newQuery(
				"SELECT COALESCE(NULLIF(TRIM(\"user\"), ''), 'guest') AS userId, " +
					'COUNT(*) AS linksCreated, COALESCE(SUM(utm_view), 0) AS totalClicks ' +
					'FROM random_short WHERE created >= {:since} ' +
					'GROUP BY userId ORDER BY linksCreated DESC, totalClicks DESC LIMIT 10'
			)
			.bind({ since: sinceISO })
			.all(topCreators);
	}

	function buildFilledSeries(bucketData, daysCount, sinceStr) {
		const dataMap = {};
		for (let i = 0; i < bucketData.length; i++) {
			dataMap[bucketData[i].bucket] = bucketData[i].count;
		}

		if (daysCount > 0) {
			const sinceDate = new Date(sinceStr + 'Z');
			const result = [];
			for (let i = 0; i < daysCount; i++) {
				const d = new Date(sinceDate);
				d.setUTCDate(sinceDate.getUTCDate() + i);
				const key = d.toISOString().slice(0, 10);
				result.push({ date: key, count: dataMap[key] || 0 });
			}
			return result;
		}

		const result = [];
		for (let i = 0; i < bucketData.length; i++) {
			result.push({ date: bucketData[i].bucket, count: bucketData[i].count });
		}
		return result;
	}

	function formatBreakdown(data) {
		const result = [];
		for (let i = 0; i < data.length; i++) {
			result.push({ key: data[i].key, count: data[i].count });
		}
		return result;
	}

	function formatTopLinks(data) {
		const result = [];
		for (let i = 0; i < data.length; i++) {
			result.push({
				id: data[i].id,
				id_url: data[i].id_url,
				subdomain: data[i].subdomain,
				utm_view: data[i].utm_view,
				created: data[i].created
			});
		}
		return result;
	}

	function formatTopCreators(data) {
		const result = [];
		for (let i = 0; i < data.length; i++) {
			result.push({
				userId: data[i].userId,
				linksCreated: data[i].linksCreated,
				totalClicks: data[i].totalClicks
			});
		}
		return result;
	}

	const avgClicksPerLink =
		linksCreatedInRange > 0 ? Math.round((clicksInRange / linksCreatedInRange) * 100) / 100 : 0;

	const response = {
		rangeDays: rangeDays,
		aggregation: aggregation,
		generatedAt: new Date().toISOString(),
		cached: false,
		summary: {
			totalLinks: totalLinks,
			linksCreatedInRange: linksCreatedInRange,
			clicksInRange: clicksInRange,
			avgClicksPerLink: avgClicksPerLink,
			totalUsers: totalUsers,
			newUsersInRange: newUsersInRange
		},
		series: {
			linksByDay: buildFilledSeries(linksByBucket, rangeDays, sinceISO),
			clicksByDay: buildFilledSeries(clicksByBucket, rangeDays, sinceISO)
		},
		breakdowns: {
			countries: formatBreakdown(countryBreakdown),
			browsers: formatBreakdown(browserBreakdown),
			subdomains: formatBreakdown(subdomainBreakdown),
			contentTypes: formatBreakdown(contentTypeBreakdown)
		},
		leaderboards: {
			topLinks: formatTopLinks(topLinks),
			topCreators: formatTopCreators(topCreators)
		}
	};

	try {
		$app.store().set(
			cacheKey,
			JSON.stringify({
				cachedAt: Date.now(),
				data: response
			})
		);
	} catch {
		// Cache write failures must never break stats responses
	}

	return e.json(200, response);
});
