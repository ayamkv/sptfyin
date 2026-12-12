const SPOTIFY_PLAYLIST_URL_RE =
	/https?:\/\/open\.spotify\.com\/(?:intl-[a-z]{2}(?:-[a-z]{2})?\/)?playlist\/([a-zA-Z0-9]{10,40})/i;
const SPOTIFY_PLAYLIST_URI_RE = /^spotify:playlist:([a-zA-Z0-9]{10,40})$/i;
const SPOTIFY_USER_URL_RE =
	/https?:\/\/open\.spotify\.com\/(?:intl-[a-z]{2}(?:-[a-z]{2})?\/)?user\/([a-zA-Z0-9._-]{1,128})/i;
const SPOTIFY_ID_RE = /^[a-zA-Z0-9._-]{1,128}$/;

export const MAX_IMPORT_PLAYLISTS = 25;
export const ALLOWED_SUBDOMAINS = new Set(['sptfy.in', 'playlist', 'artist', 'profile', 'track']);

/**
 * Extract and normalize a Spotify playlist URL or URI.
 *
 * @param {string} input
 * @returns {{ id: string, url: string } | null}
 */
export function normalizeSpotifyPlaylistUrl(input) {
	const trimmed = String(input || '').trim();
	if (!trimmed) return null;

	const uriMatch = trimmed.match(SPOTIFY_PLAYLIST_URI_RE);
	if (uriMatch) {
		const id = uriMatch[1];
		return { id, url: `https://open.spotify.com/playlist/${id}` };
	}

	const urlMatch = trimmed.match(SPOTIFY_PLAYLIST_URL_RE);
	if (urlMatch) {
		const id = urlMatch[1];
		return { id, url: `https://open.spotify.com/playlist/${id}` };
	}

	return null;
}

/**
 * Extract a Spotify user ID from a raw ID or open.spotify.com/user/{id} URL.
 *
 * @param {string} input
 * @returns {string}
 */
export function extractSpotifyUserId(input) {
	const trimmed = String(input || '').trim();
	if (!trimmed) return '';

	const urlMatch = trimmed.match(SPOTIFY_USER_URL_RE);
	if (urlMatch) {
		return urlMatch[1];
	}

	return SPOTIFY_ID_RE.test(trimmed) ? trimmed : '';
}

/**
 * Fetch playlist preview metadata from Spotify's public zero-auth oEmbed endpoint.
 *
 * @param {{ id: string, url: string }} playlist
 * @param {typeof fetch} fetchFn
 */
export async function fetchSpotifyOembedPlaylist(playlist, fetchFn = fetch) {
	try {
		const oembedUrl = `https://open.spotify.com/oembed?url=${encodeURIComponent(playlist.url)}`;
		const res = await fetchFn(oembedUrl, {
			headers: { Accept: 'application/json' }
		});
		if (!res.ok) {
			return {
				id: playlist.id,
				name: `Spotify Playlist (${playlist.id.slice(0, 8)})`,
				url: playlist.url,
				image: '',
				trackCount: null,
				owner: 'Spotify',
				source: 'fallback'
			};
		}

		const data = await res.json();
		return {
			id: playlist.id,
			name: String(data?.title || `Spotify Playlist (${playlist.id.slice(0, 8)})`).trim(),
			url: playlist.url,
			image: typeof data?.thumbnail_url === 'string' ? data.thumbnail_url : '',
			trackCount: null,
			owner: String(data?.provider_name || 'Spotify'),
			source: 'oembed'
		};
	} catch {
		return {
			id: playlist.id,
			name: `Spotify Playlist (${playlist.id.slice(0, 8)})`,
			url: playlist.url,
			image: '',
			trackCount: null,
			owner: 'Spotify',
			source: 'fallback'
		};
	}
}

async function getSpotifyAppAccessToken(clientId, clientSecret, fetchFn = fetch) {
	const credentials = btoa(`${clientId}:${clientSecret}`);
	const res = await fetchFn('https://accounts.spotify.com/api/token', {
		method: 'POST',
		headers: {
			Authorization: `Basic ${credentials}`,
			'Content-Type': 'application/x-www-form-urlencoded'
		},
		body: 'grant_type=client_credentials'
	});

	if (!res.ok) {
		throw new Error(`Spotify token request failed (${res.status})`);
	}

	const payload = await res.json();
	if (!payload?.access_token) {
		throw new Error('Spotify token missing access_token');
	}
	return payload.access_token;
}

/**
 * Fetch public playlists for a Spotify user ID.
 * Uses Spotify Web API when SPOTIFY_CLIENT_ID & SPOTIFY_CLIENT_SECRET are available,
 * otherwise falls back to extracting public playlists from the user's public Spotify page + oEmbed.
 *
 * @param {{ spotifyId: string, env?: Record<string, string>, fetchFn?: typeof fetch }} options
 */
export async function fetchUserPublicPlaylists({ spotifyId, env = {}, fetchFn = fetch }) {
	const clientId = String(env.SPOTIFY_CLIENT_ID || '').trim();
	const clientSecret = String(env.SPOTIFY_CLIENT_SECRET || '').trim();

	if (clientId && clientSecret) {
		try {
			const token = await getSpotifyAppAccessToken(clientId, clientSecret, fetchFn);
			const res = await fetchFn(
				`https://api.spotify.com/v1/users/${encodeURIComponent(spotifyId)}/playlists?limit=50`,
				{
					headers: {
						Authorization: `Bearer ${token}`,
						Accept: 'application/json'
					}
				}
			);

			if (res.ok) {
				const data = await res.json();
				const rawItems = Array.isArray(data?.items) ? data.items : [];
				const playlists = rawItems
					.filter((item) => item?.id && item?.external_urls?.spotify)
					.slice(0, MAX_IMPORT_PLAYLISTS)
					.map((item) => ({
						id: item.id,
						name: item.name || 'Untitled Playlist',
						url: item.external_urls.spotify,
						image: item.images?.[0]?.url || '',
						trackCount: typeof item.tracks?.total === 'number' ? item.tracks.total : null,
						owner: item.owner?.display_name || spotifyId,
						source: 'spotify-api'
					}));

				return {
					spotifyId,
					mode: 'spotify-api',
					playlists
				};
			}
		} catch (err) {
			console.warn('[Spotify Playlists] Web API fallback:', err?.message || err);
		}
	}

	// Fallback: inspect public Spotify user profile page for public playlist links,
	// then enrich each via Spotify's zero-auth oEmbed API.
	try {
		const profileRes = await fetchFn(
			`https://open.spotify.com/user/${encodeURIComponent(spotifyId)}`,
			{
				headers: {
					Accept: 'text/html',
					'User-Agent': 'Mozilla/5.0 (compatible; sptfy.in/1.0)'
				}
			}
		);

		if (profileRes.ok) {
			const html = await profileRes.text();
			const seen = new Set();
			const found = [];
			const matches = html.matchAll(
				/(?:open\.spotify\.com\/playlist\/|spotify:playlist:)([a-zA-Z0-9]{22})/g
			);
			for (const match of matches) {
				const id = match[1];
				if (!seen.has(id)) {
					seen.add(id);
					found.push({ id, url: `https://open.spotify.com/playlist/${id}` });
					if (found.length >= 15) break;
				}
			}

			if (found.length > 0) {
				const playlists = await Promise.all(
					found.map((pl) => fetchSpotifyOembedPlaylist(pl, fetchFn))
				);
				return {
					spotifyId,
					mode: 'public-fallback',
					playlists
				};
			}
		}
	} catch (err) {
		console.warn('[Spotify Playlists] Public profile scrape failed:', err?.message || err);
	}

	return {
		spotifyId,
		mode: 'paste-only',
		playlists: []
	};
}
