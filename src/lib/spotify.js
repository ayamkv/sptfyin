const SPOTIFY_TYPES = {
	track: { label: 'track', icon: 'lucide:music', badge: 'bg-primary/15 text-primary' },
	playlist: {
		label: 'playlist',
		icon: 'lucide:list-music',
		badge: 'bg-rd-yellow/15 text-rd-yellow'
	},
	album: {
		label: 'album',
		icon: 'lucide:disc-3',
		badge: 'bg-secondary/40 text-secondary-foreground'
	},
	artist: { label: 'artist', icon: 'lucide:mic-2', badge: 'bg-primary/15 text-primary' },
	show: {
		label: 'podcast',
		icon: 'lucide:podcast',
		badge: 'bg-secondary/40 text-secondary-foreground'
	},
	episode: {
		label: 'episode',
		icon: 'lucide:radio',
		badge: 'bg-secondary/40 text-secondary-foreground'
	},
	user: { label: 'profile', icon: 'lucide:user', badge: 'bg-rd-chip text-rd-ink-soft' },
	other: { label: 'spotify', icon: 'lucide:link-2', badge: 'bg-rd-chip text-rd-muted' }
};

/**
 * Extract the Spotify content type and ID from an open.spotify.com URL.
 * Supports optional locale segments like `/intl-id/track/...`.
 *
 * @param {string} url
 * @returns {{ type: keyof typeof SPOTIFY_TYPES, id: string | null }}
 */
export function parseSpotifyUrl(url) {
	if (!url || typeof url !== 'string') {
		return { type: 'other', id: null };
	}

	try {
		const parsed = new URL(url);
		if (
			parsed.hostname !== 'open.spotify.com' &&
			parsed.hostname !== 'spotify.com' &&
			!parsed.hostname.endsWith('.spotify.com')
		) {
			return { type: 'other', id: null };
		}

		const segments = parsed.pathname.split('/').filter(Boolean);
		const first = segments[0] || '';
		const offset = /^intl-[a-z]{2}(?:-[a-z]{2})?$/i.test(first) ? 1 : 0;
		const type = (segments[offset] || '').toLowerCase();
		const id = segments[offset + 1] || null;

		if (type && Object.prototype.hasOwnProperty.call(SPOTIFY_TYPES, type)) {
			return { type, id };
		}
	} catch {
		return { type: 'other', id: null };
	}

	return { type: 'other', id: null };
}

/**
 * Get display metadata (label, icon, badge class) for a Spotify content type or URL.
 *
 * @param {string} typeOrUrl
 */
export function getSpotifyTypeMeta(typeOrUrl) {
	if (typeOrUrl && Object.prototype.hasOwnProperty.call(SPOTIFY_TYPES, typeOrUrl)) {
		return { type: typeOrUrl, ...SPOTIFY_TYPES[typeOrUrl] };
	}
	const { type } = parseSpotifyUrl(typeOrUrl);
	return { type, ...SPOTIFY_TYPES[type] };
}

/**
 * Format display host + path for a short link record.
 *
 * @param {{ id_url?: string, subdomain?: string }} link
 */
export function formatShortUrlParts(link) {
	const slug = String(link?.id_url || '').trim();
	const rawSub = String(link?.subdomain || '').trim();
	const host = !rawSub || rawSub === 'sptfy.in' ? 'sptfy.in' : `${rawSub}.sptfy.in`;
	return {
		host,
		slug,
		display: `${host}/${slug}`,
		href: `https://${host}/${slug}`
	};
}
