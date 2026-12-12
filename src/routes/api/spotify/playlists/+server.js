import { json, error } from '@sveltejs/kit';
import {
	MAX_IMPORT_PLAYLISTS,
	extractSpotifyUserId,
	fetchSpotifyOembedPlaylist,
	fetchUserPublicPlaylists,
	normalizeSpotifyPlaylistUrl
} from '$lib/server/spotify-playlists';

function readEnv(platform) {
	return {
		SPOTIFY_CLIENT_ID:
			platform?.env?.SPOTIFY_CLIENT_ID ??
			(typeof process !== 'undefined' ? process.env?.SPOTIFY_CLIENT_ID : ''),
		SPOTIFY_CLIENT_SECRET:
			platform?.env?.SPOTIFY_CLIENT_SECRET ??
			(typeof process !== 'undefined' ? process.env?.SPOTIFY_CLIENT_SECRET : '')
	};
}

export async function GET({ locals, url, platform, fetch }) {
	if (!locals.user) {
		throw error(401, 'Authentication required');
	}

	const rawInput = url.searchParams.get('spotifyId') || locals.user.spotify_id || '';
	const spotifyId = extractSpotifyUserId(rawInput);

	if (!spotifyId) {
		throw error(400, 'Please enter a valid Spotify user ID or profile URL');
	}

	const result = await fetchUserPublicPlaylists({
		spotifyId,
		env: readEnv(platform),
		fetchFn: fetch
	});

	return json(result);
}

export async function POST({ locals, request, fetch }) {
	if (!locals.user) {
		throw error(401, 'Authentication required');
	}

	let body;
	try {
		body = await request.json();
	} catch {
		throw error(400, 'Invalid JSON body');
	}

	const rawUrls = Array.isArray(body?.urls) ? body.urls : [];
	if (rawUrls.length === 0) {
		throw error(400, 'Provide at least one Spotify playlist URL');
	}

	const seen = new Set();
	const normalized = [];
	let invalidCount = 0;

	for (const entry of rawUrls) {
		const parsed = normalizeSpotifyPlaylistUrl(entry);
		if (!parsed) {
			if (String(entry || '').trim()) invalidCount++;
			continue;
		}
		if (seen.has(parsed.id)) continue;
		seen.add(parsed.id);
		normalized.push(parsed);
		if (normalized.length >= MAX_IMPORT_PLAYLISTS) break;
	}

	if (normalized.length === 0) {
		throw error(400, 'No valid Spotify playlist URLs found');
	}

	const playlists = await Promise.all(
		normalized.map((playlist) => fetchSpotifyOembedPlaylist(playlist, fetch))
	);

	return json({
		playlists,
		invalidCount
	});
}
