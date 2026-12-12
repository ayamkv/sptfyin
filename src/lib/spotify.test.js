import { describe, expect, it } from 'vitest';
import { formatShortUrlParts, getSpotifyTypeMeta, parseSpotifyUrl } from './spotify';

describe('spotify helpers', () => {
	it('parses standard open.spotify.com URLs across content types', () => {
		expect(parseSpotifyUrl('https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT')).toEqual({
			type: 'track',
			id: '4cOdK2wGLETKBW3PvgPWqT'
		});
		expect(parseSpotifyUrl('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M')).toEqual({
			type: 'playlist',
			id: '37i9dQZF1DXcBWIGoYBM5M'
		});
		expect(parseSpotifyUrl('https://open.spotify.com/album/1DFixLWuPkv3KT3TnV35m3')).toEqual({
			type: 'album',
			id: '1DFixLWuPkv3KT3TnV35m3'
		});
	});

	it('handles locale-prefixed Spotify URLs', () => {
		expect(
			parseSpotifyUrl('https://open.spotify.com/intl-id/artist/0OdUWJ0sBjDrqHygGUXeCF?si=abc')
		).toEqual({
			type: 'artist',
			id: '0OdUWJ0sBjDrqHygGUXeCF'
		});
	});

	it('falls back to other for non-Spotify or malformed URLs', () => {
		expect(parseSpotifyUrl('https://example.com/track/123')).toEqual({ type: 'other', id: null });
		expect(parseSpotifyUrl('not-a-url')).toEqual({ type: 'other', id: null });
		expect(getSpotifyTypeMeta('https://example.com').label).toBe('spotify');
	});

	it('formats short URL parts for root and subdomains', () => {
		expect(formatShortUrlParts({ id_url: 'vibes', subdomain: 'sptfy.in' })).toEqual({
			host: 'sptfy.in',
			slug: 'vibes',
			display: 'sptfy.in/vibes',
			href: 'https://sptfy.in/vibes'
		});

		expect(formatShortUrlParts({ id_url: 'lofi', subdomain: 'playlist' })).toEqual({
			host: 'playlist.sptfy.in',
			slug: 'lofi',
			display: 'playlist.sptfy.in/lofi',
			href: 'https://playlist.sptfy.in/lofi'
		});
	});
});
