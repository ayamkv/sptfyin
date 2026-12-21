/// <reference path="../pb_data/types.d.ts" />

// Admin management endpoints (user search, link moderation, system health).
// Callers must be superusers or allowlisted admins using the same env vars as admin-stats.pb.js.

routerAdd('GET', '/api/admin/users', (e) => {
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
	const q = String(query.get('q') || '').trim();
	const page = Math.max(1, parseInt(query.get('page') || '1', 10) || 1);
	const perPage = Math.min(50, Math.max(1, parseInt(query.get('perPage') || '20', 10) || 20));
	const offset = (page - 1) * perPage;

	const countResult = arrayOf(new DynamicModel({ count: 0 }));
	const rows = arrayOf(
		new DynamicModel({
			id: '',
			username: '',
			name: '',
			email: '',
			spotify_id: '',
			created: '',
			linksCount: 0,
			totalClicks: 0
		})
	);

	if (q) {
		const pattern = '%' + q + '%';
		$app
			.db()
			.newQuery(
				'SELECT COUNT(*) AS count FROM users ' +
					'WHERE username LIKE {:q} COLLATE NOCASE ' +
					'OR email LIKE {:q} COLLATE NOCASE ' +
					'OR name LIKE {:q} COLLATE NOCASE ' +
					'OR id LIKE {:q} COLLATE NOCASE'
			)
			.bind({ q: pattern })
			.all(countResult);

		$app
			.db()
			.newQuery(
				'SELECT u.id, u.username, u.name, u.email, u.spotify_id, u.created, ' +
					'COUNT(r.id) AS linksCount, COALESCE(SUM(r.utm_view), 0) AS totalClicks ' +
					'FROM users u ' +
					'LEFT JOIN random_short r ON r."user" = u.id ' +
					'WHERE u.username LIKE {:q} COLLATE NOCASE ' +
					'OR u.email LIKE {:q} COLLATE NOCASE ' +
					'OR u.name LIKE {:q} COLLATE NOCASE ' +
					'OR u.id LIKE {:q} COLLATE NOCASE ' +
					'GROUP BY u.id ' +
					'ORDER BY u.created DESC LIMIT {:limit} OFFSET {:offset}'
			)
			.bind({ q: pattern, limit: perPage, offset: offset })
			.all(rows);
	} else {
		$app.db().newQuery('SELECT COUNT(*) AS count FROM users').all(countResult);

		$app
			.db()
			.newQuery(
				'SELECT u.id, u.username, u.name, u.email, u.spotify_id, u.created, ' +
					'COUNT(r.id) AS linksCount, COALESCE(SUM(r.utm_view), 0) AS totalClicks ' +
					'FROM users u ' +
					'LEFT JOIN random_short r ON r."user" = u.id ' +
					'GROUP BY u.id ' +
					'ORDER BY u.created DESC LIMIT {:limit} OFFSET {:offset}'
			)
			.bind({ limit: perPage, offset: offset })
			.all(rows);
	}

	const totalItems = countResult.length > 0 ? countResult[0].count : 0;
	const items = [];
	for (let i = 0; i < rows.length; i++) {
		items.push({
			id: rows[i].id,
			username: rows[i].username,
			name: rows[i].name,
			email: rows[i].email,
			spotify_id: rows[i].spotify_id,
			created: rows[i].created,
			linksCount: rows[i].linksCount,
			totalClicks: rows[i].totalClicks
		});
	}

	return e.json(200, {
		items: items,
		page: page,
		perPage: perPage,
		totalItems: totalItems,
		totalPages: Math.max(1, Math.ceil(totalItems / perPage))
	});
});

routerAdd('GET', '/api/admin/links', (e) => {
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
	const q = String(query.get('q') || '').trim();
	const page = Math.max(1, parseInt(query.get('page') || '1', 10) || 1);
	const perPage = Math.min(50, Math.max(1, parseInt(query.get('perPage') || '20', 10) || 20));
	const offset = (page - 1) * perPage;

	const countResult = arrayOf(new DynamicModel({ count: 0 }));
	const rows = arrayOf(
		new DynamicModel({
			id: '',
			id_url: '',
			from: '',
			subdomain: '',
			utm_view: 0,
			user: '',
			username: '',
			created: ''
		})
	);

	if (q) {
		const pattern = '%' + q + '%';
		$app
			.db()
			.newQuery(
				'SELECT COUNT(*) AS count FROM random_short r ' +
					'LEFT JOIN users u ON u.id = r."user" ' +
					'WHERE r.id_url LIKE {:q} COLLATE NOCASE ' +
					'OR r."from" LIKE {:q} COLLATE NOCASE ' +
					'OR r.subdomain LIKE {:q} COLLATE NOCASE ' +
					'OR u.username LIKE {:q} COLLATE NOCASE'
			)
			.bind({ q: pattern })
			.all(countResult);

		$app
			.db()
			.newQuery(
				"SELECT r.id, r.id_url, r.\"from\", COALESCE(NULLIF(TRIM(r.subdomain), ''), 'sptfy.in') AS subdomain, " +
					'COALESCE(r.utm_view, 0) AS utm_view, COALESCE(r."user", \'\') AS "user", ' +
					"COALESCE(u.username, '') AS username, r.created " +
					'FROM random_short r ' +
					'LEFT JOIN users u ON u.id = r."user" ' +
					'WHERE r.id_url LIKE {:q} COLLATE NOCASE ' +
					'OR r."from" LIKE {:q} COLLATE NOCASE ' +
					'OR r.subdomain LIKE {:q} COLLATE NOCASE ' +
					'OR u.username LIKE {:q} COLLATE NOCASE ' +
					'ORDER BY r.created DESC LIMIT {:limit} OFFSET {:offset}'
			)
			.bind({ q: pattern, limit: perPage, offset: offset })
			.all(rows);
	} else {
		$app.db().newQuery('SELECT COUNT(*) AS count FROM random_short').all(countResult);

		$app
			.db()
			.newQuery(
				"SELECT r.id, r.id_url, r.\"from\", COALESCE(NULLIF(TRIM(r.subdomain), ''), 'sptfy.in') AS subdomain, " +
					'COALESCE(r.utm_view, 0) AS utm_view, COALESCE(r."user", \'\') AS "user", ' +
					"COALESCE(u.username, '') AS username, r.created " +
					'FROM random_short r ' +
					'LEFT JOIN users u ON u.id = r."user" ' +
					'ORDER BY r.created DESC LIMIT {:limit} OFFSET {:offset}'
			)
			.bind({ limit: perPage, offset: offset })
			.all(rows);
	}

	const totalItems = countResult.length > 0 ? countResult[0].count : 0;
	const items = [];
	for (let i = 0; i < rows.length; i++) {
		items.push({
			id: rows[i].id,
			id_url: rows[i].id_url,
			from: rows[i].from,
			subdomain: rows[i].subdomain,
			utm_view: rows[i].utm_view,
			user: rows[i].user,
			username: rows[i].username,
			created: rows[i].created
		});
	}

	return e.json(200, {
		items: items,
		page: page,
		perPage: perPage,
		totalItems: totalItems,
		totalPages: Math.max(1, Math.ceil(totalItems / perPage))
	});
});

routerAdd('DELETE', '/api/admin/links/{id}', (e) => {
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

	const id = String(e.request.pathValue('id') || '').trim();
	if (!id) {
		return e.json(400, { message: 'Link id is required.' });
	}

	let record;
	try {
		record = $app.findRecordById('random_short', id);
	} catch {
		return e.json(404, { message: 'Link not found.' });
	}

	const slug = record.getString('id_url');
	$app.delete(record);

	// Invalidate cached admin stats windows
	const ranges = [0, 7, 30, 90];
	for (let i = 0; i < ranges.length; i++) {
		try {
			$app.store().remove('admin_stats_v2_' + ranges[i]);
		} catch {
			// Ignore cache eviction errors
		}
	}

	return e.json(200, { deleted: true, id: id, id_url: slug });
});

routerAdd('GET', '/api/admin/health', (e) => {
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

	const startedAt = Date.now();

	const usersCount = arrayOf(new DynamicModel({ count: 0 }));
	$app.db().newQuery('SELECT COUNT(*) AS count FROM users').all(usersCount);

	const linksCount = arrayOf(new DynamicModel({ count: 0 }));
	$app.db().newQuery('SELECT COUNT(*) AS count FROM random_short').all(linksCount);

	const analyticsCount = arrayOf(new DynamicModel({ count: 0 }));
	$app.db().newQuery('SELECT COUNT(*) AS count FROM analytics').all(analyticsCount);

	const ranges = [0, 7, 30, 90];
	const cacheStatus = [];
	for (let i = 0; i < ranges.length; i++) {
		const key = 'admin_stats_v2_' + ranges[i];
		let cachedAt = null;
		try {
			const raw = $app.store().get(key);
			if (typeof raw === 'string' && raw.length > 0) {
				const parsed = JSON.parse(raw);
				if (parsed && parsed.cachedAt) cachedAt = new Date(parsed.cachedAt).toISOString();
			}
		} catch {
			cachedAt = null;
		}
		cacheStatus.push({
			days: ranges[i],
			warm: cachedAt !== null,
			cachedAt: cachedAt
		});
	}

	return e.json(200, {
		status: 'ok',
		checkedAt: new Date().toISOString(),
		queryLatencyMs: Date.now() - startedAt,
		counts: {
			users: usersCount.length > 0 ? usersCount[0].count : 0,
			links: linksCount.length > 0 ? linksCount[0].count : 0,
			analytics: analyticsCount.length > 0 ? analyticsCount[0].count : 0
		},
		statsCache: cacheStatus
	});
});

// Ownership workspace endpoints. These are intentionally admin-only and use query params so
// the PocketBase hook stays compatible with the existing proxy transport.
function adminToolsIsAuthorized(e) {
	if (e.hasSuperuserAuth()) return true;
	if (!e.auth) return false;
	const ids = String(process.env.ADMIN_USER_ID_ALLOWLIST || '')
		.split(/[\n,;]/)
		.map((v) => v.trim())
		.filter(Boolean);
	const emails = String(process.env.ADMIN_EMAIL_ALLOWLIST || '')
		.split(/[\n,;]/)
		.map((v) => v.trim().toLowerCase())
		.filter(Boolean);
	return ids.includes(e.auth.id) || emails.includes(e.auth.getString('email').trim().toLowerCase());
}

routerAdd('GET', '/api/admin/users/{id}/links', (e) => {
	if (!adminToolsIsAuthorized(e)) return e.json(403, { message: 'Admin access required.' });
	const userId = String(e.request.pathValue('id') || '').trim();
	let user;
	try {
		user = $app.findRecordById('users', userId);
	} catch {
		return e.json(404, { message: 'User not found.' });
	}
	const rows = arrayOf(
		new DynamicModel({
			id: '',
			id_url: '',
			from: '',
			subdomain: '',
			utm_view: 0,
			created: '',
			updated: ''
		})
	);
	$app
		.db()
		.newQuery(
			'SELECT id, id_url, "from", COALESCE(NULLIF(TRIM(subdomain), \'\'), \'sptfy.in\') AS subdomain, COALESCE(utm_view, 0) AS utm_view, created, updated FROM random_short WHERE "user" = {:userId} ORDER BY created DESC'
		)
		.bind({ userId })
		.all(rows);
	const links = [];
	for (let i = 0; i < rows.length; i++)
		links.push({
			id: rows[i].id,
			id_url: rows[i].id_url,
			from: rows[i].from,
			subdomain: rows[i].subdomain,
			utm_view: rows[i].utm_view,
			created: rows[i].created,
			updated: rows[i].updated
		});
	return e.json(200, {
		user: {
			id: user.id,
			username: user.getString('username'),
			name: user.getString('name'),
			email: user.getString('email'),
			created: user.created
		},
		links
	});
});

routerAdd('POST', '/api/admin/users/{id}/transfer', (e) => {
	if (!adminToolsIsAuthorized(e)) return e.json(403, { message: 'Admin access required.' });
	const sourceUserId = String(e.request.pathValue('id') || '').trim();
	const targetUserId = String(e.request.url.query().get('targetUserId') || '').trim();
	if (!sourceUserId || !targetUserId || sourceUserId === targetUserId)
		return e.json(400, { message: 'Choose a different target user.' });
	try {
		$app.findRecordById('users', sourceUserId);
		$app.findRecordById('users', targetUserId);
	} catch {
		return e.json(404, { message: 'Source or target user not found.' });
	}
	const rows = arrayOf(new DynamicModel({ id: '' }));
	const ids = String(e.request.url.query().get('linkIds') || '')
		.split(',')
		.map((v) => v.trim())
		.filter(Boolean);
	if (ids.length) {
		$app
			.db()
			.newQuery(
				'SELECT id FROM random_short WHERE "user" = {:sourceUserId} AND id IN (' +
					ids.map((_, i) => '{:id' + i + '}').join(',') +
					')'
			)
			.bind(
				Object.fromEntries([['sourceUserId', sourceUserId], ...ids.map((id, i) => ['id' + i, id])])
			)
			.all(rows);
	} else {
		$app
			.db()
			.newQuery('SELECT id FROM random_short WHERE "user" = {:sourceUserId}')
			.bind({ sourceUserId })
			.all(rows);
	}
	let transferred = 0;
	for (let i = 0; i < rows.length; i++) {
		try {
			const link = $app.findRecordById('random_short', rows[i].id);
			link.set('user', targetUserId);
			$app.save(link);
			transferred++;
		} catch (err) {
			$app.logger().error('Admin transfer failed', 'linkId', rows[i].id, 'message', String(err));
		}
	}
	return e.json(200, { transferred, sourceUserId, targetUserId });
});
