import { describe, expect, it, vi } from 'vitest';
import { GET } from './+server.js';

describe('GET /api/avatar/[spotifyId]', () => {
	it('returns cached Spotify avatar image URL when Microlink succeeds', async () => {
		const fetchMock = vi.fn(async () => ({
			ok: true,
			json: async () => ({
				status: 'success',
				data: {
					image: { url: 'https://i.scdn.co/image/avatar123' }
				}
			})
		}));

		const response = await GET({
			params: { spotifyId: 'user_abc' },
			url: new URL('https://sptfy.in/api/avatar/user_abc?seed=u1'),
			fetch: fetchMock
		});

		expect(response.status).toBe(200);
		expect(response.headers.get('Cache-Control')).toContain('s-maxage=86400');
		await expect(response.json()).resolves.toEqual({
			avatarUrl: 'https://i.scdn.co/image/avatar123',
			source: 'spotify'
		});
	});

	it('falls back to DiceBear when Microlink fails or returns no image', async () => {
		const fetchMock = vi.fn(async () => ({
			ok: false,
			status: 429
		}));

		const response = await GET({
			params: { spotifyId: 'user_abc' },
			url: new URL('https://sptfy.in/api/avatar/user_abc?seed=u1'),
			fetch: fetchMock
		});

		expect(response.status).toBe(200);
		expect(response.headers.get('Cache-Control')).toContain('s-maxage=3600');
		await expect(response.json()).resolves.toEqual({
			avatarUrl: 'https://api.dicebear.com/9.x/glass/svg?seed=u1',
			source: 'fallback'
		});
	});

	it('rejects invalid spotify IDs without calling Microlink', async () => {
		const fetchMock = vi.fn();

		const response = await GET({
			params: { spotifyId: '../bad/id' },
			url: new URL('https://sptfy.in/api/avatar/bad?seed=u2'),
			fetch: fetchMock
		});

		expect(fetchMock).not.toHaveBeenCalled();
		await expect(response.json()).resolves.toEqual({
			avatarUrl: 'https://api.dicebear.com/9.x/glass/svg?seed=u2',
			source: 'fallback'
		});
	});
});
