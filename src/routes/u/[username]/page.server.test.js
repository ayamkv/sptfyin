import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSpotifyOembedCache } from '$lib/server/spotify-oembed';
import { load } from './+page.server.js';

describe('/u/[username] load', () => {
	beforeEach(() => {
		clearSpotifyOembedCache();
	});
	it('returns 404 for invalid usernames without calling PocketBase', async () => {
		const fetchMock = vi.fn();
		await expect(
			load({
				params: { username: 'a' },
				locals: { pb: { baseUrl: 'https://pb.example.com' }, user: null },
				fetch: fetchMock,
				setHeaders: vi.fn()
			})
		).rejects.toMatchObject({ status: 404 });

		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('returns 404 when PocketBase profile hook returns 404', async () => {
		const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 404 }));

		await expect(
			load({
				params: { username: 'missing_user' },
				locals: { pb: { baseUrl: 'https://pb.example.com' }, user: null },
				fetch: fetchMock,
				setHeaders: vi.fn()
			})
		).rejects.toMatchObject({ status: 404 });
	});

	it('loads public profile, resolves Spotify avatar, and marks owner', async () => {
		const setHeaders = vi.fn();
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(
				new Response(
					JSON.stringify({
						profile: {
							username: 'ayamkv',
							name: 'Ayam',
							spotifyId: 'ayam123',
							avatarSeed: 'user_1',
							joinedAt: '2026-01-01T00:00:00Z',
							isPro: false
						},
						stats: { totalLinks: 2, totalClicks: 42 },
						links: [
							{
								id: 'lnk1',
								id_url: 'chill',
								from: 'https://open.spotify.com/playlist/123',
								subdomain: 'playlist',
								utm_view: 42,
								created: '2026-01-02T00:00:00Z'
							}
						]
					}),
					{ status: 200, headers: { 'Content-Type': 'application/json' } }
				)
			)
			.mockResolvedValueOnce(
				new Response(
					JSON.stringify({ avatarUrl: 'https://i.scdn.co/image/avatar', source: 'spotify' }),
					{ status: 200, headers: { 'Content-Type': 'application/json' } }
				)
			)
			.mockResolvedValueOnce(
				new Response(
					JSON.stringify({
						title: 'Chill Vibes Playlist',
						thumbnail_url: 'https://i.scdn.co/image/playlist-cover'
					}),
					{ status: 200, headers: { 'Content-Type': 'application/json' } }
				)
			);

		const result = await load({
			params: { username: 'ayamkv' },
			locals: {
				pb: { baseUrl: 'https://pb.example.com' },
				user: { id: 'user_1', username: 'AYAMKV' }
			},
			fetch: fetchMock,
			setHeaders
		});

		expect(result.profile.username).toBe('ayamkv');
		expect(result.profile.avatarUrl).toBe('https://i.scdn.co/image/avatar');
		expect(result.profile.isPro).toBe(false);
		expect(result.stats).toEqual({ totalLinks: 2, totalClicks: 42 });
		expect(result.links).toHaveLength(1);
		expect(result.links[0].metaTitle).toBe('Chill Vibes Playlist');
		expect(result.links[0].metaImage).toBe('https://i.scdn.co/image/playlist-cover');
		expect(result.isOwner).toBe(true);
		expect(setHeaders).toHaveBeenCalledWith({
			'Cache-Control': 'public, max-age=60, s-maxage=300'
		});
	});
});
