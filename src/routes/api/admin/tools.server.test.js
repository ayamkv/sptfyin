import { beforeEach, describe, expect, it, vi } from 'vitest';

const { isAdminAuthorizedMock, writeRedirectTombstoneMock } = vi.hoisted(() => ({
	isAdminAuthorizedMock: vi.fn(),
	writeRedirectTombstoneMock: vi.fn()
}));

vi.mock('$lib/server/admin-auth', () => ({
	isAdminAuthorized: isAdminAuthorizedMock
}));

vi.mock('$lib/server/redirect-kv', () => ({
	writeRedirectTombstone: writeRedirectTombstoneMock
}));

import { GET as getUsers } from './users/+server.js';
import { GET as getLinks } from './links/+server.js';
import { DELETE as deleteLink } from './links/[id]/+server.js';
import { GET as getHealth } from './health/+server.js';

describe('admin tool proxy endpoints', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('blocks unauthorized users with 403 across all admin tool routes', async () => {
		isAdminAuthorizedMock.mockReturnValue(false);
		const locals = { pb: { baseUrl: 'https://pb.example.com' }, user: null };

		await expect(
			getUsers({
				locals,
				url: new URL('https://sptfy.in/api/admin/users'),
				fetch: vi.fn()
			})
		).rejects.toMatchObject({ status: 403 });

		await expect(
			getLinks({
				locals,
				url: new URL('https://sptfy.in/api/admin/links'),
				fetch: vi.fn()
			})
		).rejects.toMatchObject({ status: 403 });

		await expect(
			deleteLink({
				locals,
				params: { id: 'rec1' },
				platform: {},
				fetch: vi.fn()
			})
		).rejects.toMatchObject({ status: 403 });

		await expect(
			getHealth({
				locals,
				fetch: vi.fn()
			})
		).rejects.toMatchObject({ status: 403 });
	});

	it('forwards user search queries and auth token to PocketBase', async () => {
		isAdminAuthorizedMock.mockReturnValue(true);
		const fetchMock = vi.fn().mockResolvedValue(
			new Response(
				JSON.stringify({
					items: [{ id: 'u1', username: 'ayamkv', linksCount: 12 }],
					page: 1,
					perPage: 20,
					totalItems: 1,
					totalPages: 1
				}),
				{ status: 200 }
			)
		);

		const res = await getUsers({
			locals: {
				pb: { baseUrl: 'https://pb.example.com/', authStore: { token: 'pb_tok' } }
			},
			url: new URL('https://sptfy.in/api/admin/users?q=ayam&page=2'),
			fetch: fetchMock
		});

		expect(fetchMock).toHaveBeenCalledWith(
			'https://pb.example.com/api/admin/users?q=ayam&page=2',
			expect.objectContaining({
				method: 'GET',
				headers: expect.objectContaining({ Authorization: 'pb_tok' })
			})
		);
		expect(await res.json()).toMatchObject({ totalItems: 1 });
	});

	it('deletes a moderated link and writes KV redirect tombstone', async () => {
		isAdminAuthorizedMock.mockReturnValue(true);
		const fetchMock = vi.fn().mockResolvedValue(
			new Response(JSON.stringify({ deleted: true, id: 'rec1', id_url: 'spam-slug' }), {
				status: 200
			})
		);

		const platform = { env: {} };
		const res = await deleteLink({
			locals: {
				pb: { baseUrl: 'https://pb.example.com', authStore: { token: 'pb_tok' } }
			},
			params: { id: 'rec1' },
			platform,
			fetch: fetchMock
		});

		expect(await res.json()).toEqual({ deleted: true, id: 'rec1', id_url: 'spam-slug' });
		expect(writeRedirectTombstoneMock).toHaveBeenCalledWith(platform, 'spam-slug');
	});

	it('returns system health diagnostics for authorized admins', async () => {
		isAdminAuthorizedMock.mockReturnValue(true);
		const fetchMock = vi.fn().mockResolvedValue(
			new Response(
				JSON.stringify({
					status: 'ok',
					queryLatencyMs: 4,
					counts: { users: 10, links: 200, analytics: 5000 },
					statsCache: []
				}),
				{ status: 200 }
			)
		);

		const res = await getHealth({
			locals: {
				pb: { baseUrl: 'https://pb.example.com', authStore: { token: 'pb_tok' } }
			},
			fetch: fetchMock
		});

		expect(await res.json()).toMatchObject({
			status: 'ok',
			counts: { users: 10, links: 200, analytics: 5000 }
		});
	});
});
