import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSpotifyOembedCache } from '$lib/server/spotify-oembed';
import { GET } from './+server.js';

describe('GET /api/spotify/oembed', () => {
	beforeEach(() => {
		clearSpotifyOembedCache();
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('returns 400 when url parameter is missing', async () => {
		await expect(
			GET({
				url: new URL('https://sptfy.in/api/spotify/oembed'),
				fetch: vi.fn()
			})
		).rejects.toMatchObject({ status: 400 });
	});

	it('returns 400 when url is not a Spotify host', async () => {
		await expect(
			GET({
				url: new URL('https://sptfy.in/api/spotify/oembed?url=https://evil.example/track/123'),
				fetch: vi.fn()
			})
		).rejects.toMatchObject({ status: 400 });
	});

	it('fetches, normalizes, and caches Spotify oEmbed metadata', async () => {
		const mockFetch = vi.fn(
			async () =>
				new Response(
					JSON.stringify({
						title: 'Midnight Lo-Fi Study Beats',
						thumbnail_url: 'https://i.scdn.co/image/ab67706c0000da84abc123'
					}),
					{ status: 200, headers: { 'Content-Type': 'application/json' } }
				)
		);

		const res1 = await GET({
			url: new URL(
				'https://sptfy.in/api/spotify/oembed?url=https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=xyz'
			),
			fetch: mockFetch
		});
		const body1 = await res1.json();

		expect(res1.status).toBe(200);
		expect(res1.headers.get('Cache-Control')).toContain('s-maxage=86400');
		expect(body1).toEqual({
			found: true,
			title: 'Midnight Lo-Fi Study Beats',
			thumbnailUrl: 'https://i.scdn.co/image/ab67706c0000da84abc123',
			type: 'playlist',
			canonicalUrl: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M'
		});
		expect(mockFetch).toHaveBeenCalledOnce();

		// Second call with different query param hits cache without calling fetch again
		const res2 = await GET({
			url: new URL(
				'https://sptfy.in/api/spotify/oembed?url=https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=other'
			),
			fetch: mockFetch
		});
		expect(await res2.json()).toEqual(body1);
		expect(mockFetch).toHaveBeenCalledOnce();
	});

	it('returns graceful found:false payload when upstream fails', async () => {
		const mockFetch = vi.fn(async () => new Response('Not Found', { status: 404 }));

		const res = await GET({
			url: new URL(
				'https://sptfy.in/api/spotify/oembed?url=https://open.spotify.com/track/missing'
			),
			fetch: mockFetch
		});

		expect(res.status).toBe(200);
		expect(res.headers.get('Cache-Control')).toContain('max-age=300');
		await expect(res.json()).resolves.toEqual({
			found: false,
			title: null,
			thumbnailUrl: null,
			type: 'track',
			canonicalUrl: 'https://open.spotify.com/track/missing'
		});
	});
});
