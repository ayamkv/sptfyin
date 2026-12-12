import { beforeEach, describe, expect, it, vi } from 'vitest';

const { generateRandomURLMock, writeRedirectDeltaMock } = vi.hoisted(() => ({
	generateRandomURLMock: vi.fn(),
	writeRedirectDeltaMock: vi.fn()
}));

vi.mock('$lib/pocketbase', () => ({
	generateRandomURL: generateRandomURLMock
}));

vi.mock('$lib/maintenance', () => ({
	isMaintenanceActive: () => false,
	getMaintenanceState: () => ({ active: false })
}));

vi.mock('$lib/server/redirect-kv', () => ({
	writeRedirectDelta: writeRedirectDeltaMock
}));

import { POST } from './+server.js';

describe('POST /api/spotify/playlists/shorten', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		generateRandomURLMock.mockResolvedValue('ab12');
	});

	it('requires authentication', async () => {
		const req = new Request('https://sptfy.in/api/spotify/playlists/shorten', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ items: [] })
		});

		await expect(
			POST({ locals: { user: null }, request: req, platform: {} })
		).rejects.toMatchObject({ status: 401 });
	});

	it('creates short links for valid playlists and reports invalid/reserved items separately', async () => {
		const createMock = vi.fn().mockImplementation(async (data) => ({
			id: `rec_${data.id_url}`,
			...data,
			utm_view: 0,
			created: '2026-03-01T00:00:00Z'
		}));

		const req = new Request('https://sptfy.in/api/spotify/playlists/shorten', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				defaultSubdomain: 'playlist',
				items: [
					{
						url: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
						name: 'Top Hits',
						slug: 'my-top-hits'
					},
					{
						url: 'https://open.spotify.com/playlist/37i9dQZF1DX4WYpdgoIcn6',
						name: 'Chill Hits'
					},
					{
						url: 'https://open.spotify.com/playlist/37i9dQZF1DX0XUsuxWHRQd',
						name: 'Reserved',
						slug: 'about'
					},
					{
						url: 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT',
						name: 'Not a playlist'
					}
				]
			})
		});

		const res = await POST({
			locals: {
				user: { id: 'user_42' },
				pb: { collection: () => ({ create: createMock }) }
			},
			request: req,
			platform: {}
		});

		expect(res.status).toBe(201);
		const body = await res.json();
		expect(body.created).toHaveLength(2);
		expect(body.created[0]).toMatchObject({
			id_url: 'my-top-hits',
			subdomain: 'playlist',
			user: 'user_42'
		});
		expect(body.created[1]).toMatchObject({
			id_url: 'ab12',
			subdomain: 'playlist',
			user: 'user_42'
		});
		expect(body.failed).toHaveLength(2);
		expect(writeRedirectDeltaMock).toHaveBeenCalledTimes(2);
	});
});
