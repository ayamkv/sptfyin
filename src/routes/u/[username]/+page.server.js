import { error } from '@sveltejs/kit';
import { fetchSpotifyOembedBatch } from '$lib/server/spotify-oembed';

function buildFallbackAvatar(seed) {
	return `https://api.dicebear.com/9.x/glass/svg?seed=${encodeURIComponent(seed || 'user')}`;
}

export const load = async ({ params, locals, fetch, setHeaders }) => {
	const username = String(params.username || '').trim();
	if (!username || username.length < 3 || !/^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/.test(username)) {
		throw error(404, 'Profile not found');
	}

	const baseUrl = String(locals.pb?.baseUrl || '').replace(/\/+$/, '');
	if (!baseUrl) {
		throw error(503, 'Profile service unavailable');
	}

	let payload;
	try {
		const res = await fetch(
			`${baseUrl}/api/sptfyin/public-profile/${encodeURIComponent(username)}`,
			{
				headers: { Accept: 'application/json' }
			}
		);

		if (res.status === 404 || res.status === 400) {
			throw error(404, 'Profile not found');
		}

		if (!res.ok) {
			throw error(502, 'Failed to load profile');
		}

		payload = await res.json();
	} catch (err) {
		if (err?.status) throw err;
		console.error('[Public Profile] Failed to fetch profile:', err);
		throw error(502, 'Failed to load profile');
	}

	const profile = payload?.profile || {};
	const seed = profile.avatarSeed || profile.username || username;
	let avatarUrl = buildFallbackAvatar(seed);

	if (profile.spotifyId) {
		try {
			const avatarRes = await fetch(
				`/api/avatar/${encodeURIComponent(profile.spotifyId)}?seed=${encodeURIComponent(seed)}`
			);
			if (avatarRes.ok) {
				const avatarData = await avatarRes.json();
				if (avatarData?.avatarUrl) {
					avatarUrl = avatarData.avatarUrl;
				}
			}
		} catch (avatarErr) {
			console.warn('[Public Profile] Avatar lookup failed:', avatarErr?.message || avatarErr);
		}
	}

	const isOwner = Boolean(
		locals.user?.username &&
			profile.username &&
			locals.user.username.toLowerCase() === profile.username.toLowerCase()
	);

	const rawLinks = Array.isArray(payload?.links) ? payload.links : [];
	let oembedMap = new Map();
	if (rawLinks.length > 0) {
		try {
			oembedMap = await fetchSpotifyOembedBatch(
				rawLinks.map((link) => link.from),
				fetch,
				{ concurrency: 6, limit: 24 }
			);
		} catch (oembedErr) {
			console.warn(
				'[Public Profile] Spotify oEmbed batch failed:',
				oembedErr?.message || oembedErr
			);
		}
	}

	const enrichedLinks = rawLinks.map((link) => {
		const meta = oembedMap.get(link.from);
		if (!meta) return link;
		return {
			...link,
			metaTitle: meta.title || null,
			metaImage: meta.thumbnailUrl || null
		};
	});

	setHeaders({
		'Cache-Control': 'public, max-age=60, s-maxage=300'
	});

	return {
		profile: {
			username: profile.username || username,
			name: profile.name || profile.username || username,
			spotifyId: profile.spotifyId || '',
			joinedAt: profile.joinedAt || '',
			isPro: Boolean(profile.isPro),
			avatarUrl
		},
		stats: {
			totalLinks: Number(payload?.stats?.totalLinks || 0),
			totalClicks: Number(payload?.stats?.totalClicks || 0)
		},
		links: enrichedLinks,
		isOwner
	};
};
