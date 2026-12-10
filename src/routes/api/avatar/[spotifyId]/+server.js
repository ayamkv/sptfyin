import { json } from '@sveltejs/kit';

const SPOTIFY_ID_PATTERN = /^[a-zA-Z0-9._-]{1,128}$/;

function buildFallbackUrl(seed) {
	return `https://api.dicebear.com/9.x/glass/svg?seed=${encodeURIComponent(seed)}`;
}

export const GET = async ({ params, url, fetch }) => {
	const spotifyId = (params.spotifyId || '').trim();
	const fallbackSeed = (url.searchParams.get('seed') || spotifyId || 'user').trim();
	const fallbackUrl = buildFallbackUrl(fallbackSeed);

	if (!SPOTIFY_ID_PATTERN.test(spotifyId)) {
		return json(
			{ avatarUrl: fallbackUrl, source: 'fallback' },
			{
				status: 200,
				headers: {
					'Cache-Control': 'public, max-age=3600, s-maxage=3600'
				}
			}
		);
	}

	try {
		const target = `https://open.spotify.com/user/${encodeURIComponent(spotifyId)}`;
		const microlinkUrl = `https://api.microlink.io/?url=${encodeURIComponent(target)}`;
		const response = await fetch(microlinkUrl, {
			headers: {
				Accept: 'application/json'
			}
		});

		if (response.ok) {
			const payload = await response.json();
			const imageUrl = payload?.status === 'success' ? payload?.data?.image?.url : null;

			if (typeof imageUrl === 'string' && imageUrl.startsWith('https://')) {
				return json(
					{ avatarUrl: imageUrl, source: 'spotify' },
					{
						headers: {
							'Cache-Control': 'public, max-age=86400, s-maxage=86400'
						}
					}
				);
			}
		}
	} catch (err) {
		console.warn('[API Avatar] Failed to resolve Spotify avatar:', err?.message || err);
	}

	return json(
		{ avatarUrl: fallbackUrl, source: 'fallback' },
		{
			headers: {
				'Cache-Control': 'public, max-age=3600, s-maxage=3600'
			}
		}
	);
};
