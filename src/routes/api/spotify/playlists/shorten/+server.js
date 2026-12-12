import { json, error } from '@sveltejs/kit';
import { generateRandomURL } from '$lib/pocketbase';
import { isMaintenanceActive, getMaintenanceState } from '$lib/maintenance';
import { isReservedRootSlug } from '$lib/reserved-slugs';
import { sanitizeCustomSlug } from '$lib/utils';
import { writeRedirectDelta } from '$lib/server/redirect-kv';
import {
	ALLOWED_SUBDOMAINS,
	MAX_IMPORT_PLAYLISTS,
	normalizeSpotifyPlaylistUrl
} from '$lib/server/spotify-playlists';

export async function POST({ locals, request, platform }) {
	if (!locals.user) {
		throw error(401, 'Authentication required');
	}

	if (isMaintenanceActive()) {
		const state = getMaintenanceState();
		throw error(503, state.message || 'Service temporarily unavailable for maintenance');
	}

	let body;
	try {
		body = await request.json();
	} catch {
		throw error(400, 'Invalid JSON body');
	}

	const items = Array.isArray(body?.items) ? body.items : [];
	if (items.length === 0) {
		throw error(400, 'Select at least one playlist to shorten');
	}
	if (items.length > MAX_IMPORT_PLAYLISTS) {
		throw error(400, `You can shorten at most ${MAX_IMPORT_PLAYLISTS} playlists at once`);
	}

	const defaultSubdomain = ALLOWED_SUBDOMAINS.has(body?.defaultSubdomain)
		? body.defaultSubdomain
		: 'playlist';

	const created = [];
	const failed = [];

	for (const item of items) {
		const parsed = normalizeSpotifyPlaylistUrl(item?.url);
		if (!parsed) {
			failed.push({
				url: String(item?.url || ''),
				name: item?.name || '',
				error: 'Invalid Spotify playlist URL'
			});
			continue;
		}

		const subdomain = ALLOWED_SUBDOMAINS.has(item?.subdomain) ? item.subdomain : defaultSubdomain;
		const customSlug = sanitizeCustomSlug(item?.slug || '');

		if (customSlug && customSlug.length < 4) {
			failed.push({
				url: parsed.url,
				name: item?.name || '',
				error: 'Custom slug must be at least 4 characters'
			});
			continue;
		}

		if (customSlug && isReservedRootSlug(customSlug)) {
			failed.push({
				url: parsed.url,
				name: item?.name || '',
				error: `Slug "${customSlug}" is reserved`
			});
			continue;
		}

		let id_url = customSlug;
		try {
			if (!id_url) {
				id_url = await generateRandomURL();
			}

			const record = await locals.pb.collection('random_short').create({
				from: parsed.url,
				id_url,
				subdomain,
				enable: true,
				user: locals.user.id
			});

			writeRedirectDelta(platform, record.id_url || id_url, record.from || parsed.url);

			created.push({
				id: record.id,
				id_url: record.id_url,
				from: record.from,
				subdomain: record.subdomain,
				utm_view: record.utm_view || 0,
				created: record.created,
				user: record.user,
				playlistName: item?.name || ''
			});
		} catch (err) {
			const code = err?.response?.data?.id_url?.code;
			failed.push({
				url: parsed.url,
				name: item?.name || '',
				error:
					code === 'validation_not_unique'
						? `Slug "${id_url}" is already taken`
						: err?.response?.message || err?.message || 'Failed to create short link'
			});
		}
	}

	return json(
		{
			created,
			failed
		},
		{ status: created.length > 0 ? 201 : 400 }
	);
}
