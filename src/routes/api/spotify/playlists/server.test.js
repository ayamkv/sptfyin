import { describe, expect, it, vi } from 'vitest';
import { GET, POST } from './+server.js';

describe('/api/spotify/playlists', () => {
	it('rejects unauthenticated GET requests with 401', async () => {
		await expect(
			GET({
				locals: { user: null },
				url: new URL('https://sptfy.in/api/spotify/playlists'),
				platform: {},
				fetch: vi.fn()
			})
		).rejects.toMatchObject({ status: 401 });
	});

	it('loads playlists via Spotify Web API when credentials are configured', async () => {
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(
				new Response(JSON.stringify({ access_token: 'tok_123' }), { status: 200 })
			)
			.mockResolvedValueOnce(
				new Response(
					JSON.stringify({
						items: [
							{
								id: '37i9dQZF1DXcBWIGoYBM5M',
								name: 'Today Top Hits',
								external_urls: {
									spotify: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M'
								},
								images: [{ url: 'https://i.scdn.co/image/cover.jpg' }],
								tracks: { total: 50 },
								owner: { display_name: 'Spotify' }
							}
						]
					}),
					{ status: 200 }
				)
			);

		const res = await GET({
			locals: { user: { id: 'u1', spotify_id: 'ayamkv' } },
			url: new URL('https://sptfy.in/api/spotify/playlists'),
			platform: {
				env: {
					SPOTIFY_CLIENT_ID: 'cid',
					SPOTIFY_CLIENT_SECRET: 'csec'
				}
			},
			fetch: fetchMock
		});

		const body = await res.json();
		expect(body.mode).toBe('spotify-api');
		expect(body.playlists).toEqual([
			{
				id: '37i9dQZF1DXcBWIGoYBM5M',
				name: 'Today Top Hits',
				url: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
				image: 'https://i.scdn.co/image/cover.jpg',
				trackCount: 50,
				owner: 'Spotify',
				source: 'spotify-api'
			}
		]);
	});

	it('resolves pasted playlist URLs via Spotify oEmbed and deduplicates', async () => {
		const fetchMock = vi.fn().mockResolvedValue(
			new Response(
				JSON.stringify({
					title: 'Late Night Coding',
					thumbnail_url: 'https://i.scdn.co/image/lofi.jpg',
					provider_name: 'Spotify'
				}),
				{ status: 200 }
			)
		);

		const req = new Request('https://sptfy.in/api/spotify/playlists', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				urls: [
					'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?si=123',
					'spotify:playlist:37i9dQZF1DXcBWIGoYBM5M',
					'https://example.com/not-spotify'
				]
			})
		});

		const res = await POST({
			locals: { user: { id: 'u1' } },
			request: req,
			fetch: fetchMock
		});

		const body = await res.json();
		expect(body.invalidCount).toBe(1);
		expect(body.playlists).toHaveLength(1);
		expect(body.playlists[0]).toMatchObject({
			id: '37i9dQZF1DXcBWIGoYBM5M',
			name: 'Late Night Coding',
			url: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
			image: 'https://i.scdn.co/image/lofi.jpg'
		});
	});
});
