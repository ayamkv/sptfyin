/// <reference path="../pb_data/types.d.ts" />

// Username availability for the register form. The users collection is not
// publicly listable, so this answers only "is this username taken?".
// Format rules mirror validateUsernameFormat in src/lib/auth-validation.js.

routerAdd('GET', '/api/sptfyin/username-available/{username}', (e) => {
	const username = String(e.request.pathValue('username') || '')
		.trim()
		.toLowerCase();

	if (username.length < 3 || username.length > 40 || !/^[a-z0-9_][a-z0-9_.-]*$/.test(username)) {
		return e.json(400, { message: 'Invalid username format.' });
	}

	// COLLATE NOCASE matches the unique index on users.username.
	const matches = arrayOf(new DynamicModel({ id: '' }));
	$app
		.db()
		.newQuery('SELECT id FROM users WHERE username = {:username} COLLATE NOCASE LIMIT 1')
		.bind({ username })
		.all(matches);

	return e.json(200, { available: matches.length === 0 });
});

// Public user profile endpoint for /u/[username].
// Since the users collection restricts list/view to the authenticated owner,
// this route exposes only non-sensitive public profile fields + active links.
routerAdd('GET', '/api/sptfyin/public-profile/{username}', (e) => {
	const username = String(e.request.pathValue('username') || '').trim();

	if (
		username.length < 3 ||
		username.length > 150 ||
		!/^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/.test(username)
	) {
		return e.json(400, { message: 'Invalid username format.' });
	}

	const userRows = arrayOf(
		new DynamicModel({
			id: '',
			username: '',
			name: '',
			spotify_id: '',
			created: ''
		})
	);

	$app
		.db()
		.newQuery(
			'SELECT id, username, name, spotify_id, created ' +
				'FROM users WHERE username = {:username} COLLATE NOCASE LIMIT 1'
		)
		.bind({ username })
		.all(userRows);

	if (userRows.length === 0) {
		return e.json(404, { message: 'Profile not found.' });
	}

	const user = userRows[0];

	const statsRows = arrayOf(
		new DynamicModel({
			totalLinks: 0,
			totalClicks: 0
		})
	);
	$app
		.db()
		.newQuery(
			'SELECT COUNT(*) AS totalLinks, COALESCE(SUM(utm_view), 0) AS totalClicks ' +
				'FROM random_short WHERE "user" = {:userId} AND enable = 1'
		)
		.bind({ userId: user.id })
		.all(statsRows);

	const linkRows = arrayOf(
		new DynamicModel({
			id: '',
			id_url: '',
			from: '',
			subdomain: '',
			utm_view: 0,
			created: ''
		})
	);
	$app
		.db()
		.newQuery(
			"SELECT id, id_url, \"from\", COALESCE(NULLIF(TRIM(subdomain), ''), 'sptfy.in') AS subdomain, " +
				'COALESCE(utm_view, 0) AS utm_view, created ' +
				'FROM random_short ' +
				'WHERE "user" = {:userId} AND enable = 1 ' +
				'ORDER BY created DESC LIMIT 100'
		)
		.bind({ userId: user.id })
		.all(linkRows);

	const links = [];
	for (let i = 0; i < linkRows.length; i++) {
		links.push({
			id: linkRows[i].id,
			id_url: linkRows[i].id_url,
			from: linkRows[i].from,
			subdomain: linkRows[i].subdomain,
			utm_view: linkRows[i].utm_view,
			created: linkRows[i].created
		});
	}

	return e.json(200, {
		profile: {
			username: user.username,
			name: user.name || user.username,
			spotifyId: user.spotify_id || '',
			avatarSeed: user.id,
			joinedAt: user.created,
			isPro: false
		},
		stats: {
			totalLinks: statsRows.length > 0 ? statsRows[0].totalLinks : links.length,
			totalClicks: statsRows.length > 0 ? statsRows[0].totalClicks : 0
		},
		links: links
	});
});
