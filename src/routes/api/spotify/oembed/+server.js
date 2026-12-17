import { json, error } from '@sveltejs/kit';
import { fetchSpotifyOembed, normalizeSpotifyUrl } from '$lib/server/spotify-oembed';

export const GET = async ({ url, fetch }) => {
	const rawUrl = (url.searchParams.get('url') || '').trim();
	if (!rawUrl) {
		throw error(400, 'url query parameter is required');
	}

	const normalized = normalizeSpotifyUrl(rawUrl);
	if (!normalized) {
		throw error(400, 'url must be a valid open.spotify.com link');
	}

	const result = await fetchSpotifyOembed(normalized, fetch);
	if (!result || !result.found) {
		return json(
			{
				found: false,
				title: null,
				thumbnailUrl: null,
				type: result?.type || 'other',
				canonicalUrl: normalized
			},
			{
				headers: {
					'Cache-Control': 'public, max-age=300, s-maxage=300'
				}
			}
		);
	}

	return json(result, {
		headers: {
			'Cache-Control': 'public, max-age=3600, s-maxage=86400'
		}
	});
};
