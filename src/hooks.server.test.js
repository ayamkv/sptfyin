import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/environment', () => ({ dev: true }));

import { handle, shouldRefreshAuth } from './hooks.server.js';
import { GUEST_SESSION_COOKIE } from './lib/server/guest-links';

function createEvent({ routeId, pathname, accept = 'text/html' }) {
	return {
		route: { id: routeId },
		url: new URL(`https://sptfy.in${pathname}`),
		request: new Request(`https://sptfy.in${pathname}`, {
			headers: accept ? { accept } : {}
		})
	};
}

describe('shouldRefreshAuth', () => {
	it('skips authRefresh on /[slug] redirect routes', () => {
		expect(
			shouldRefreshAuth(
				createEvent({ routeId: '/[slug]', pathname: '/abc123', accept: 'text/html' })
			)
		).toBe(false);
	});

	it('keeps authRefresh enabled for stats, dashboard, and API routes', () => {
		expect(
			shouldRefreshAuth(
				createEvent({ routeId: '/[slug]/s', pathname: '/abc123/s', accept: 'text/html' })
			)
		).toBe(true);
		expect(
			shouldRefreshAuth(
				createEvent({ routeId: '/@/dash/links', pathname: '/@/dash/links', accept: 'text/html' })
			)
		).toBe(true);
		expect(
			shouldRefreshAuth(
				createEvent({ routeId: '/api/links', pathname: '/api/links', accept: 'application/json' })
			)
		).toBe(true);
	});
});

describe('guest links after sign-in', () => {
	afterEach(() => vi.restoreAllMocks());

	async function signIn(items, update) {
		const event = createEvent({ routeId: '/@/login', pathname: '/@/login' });
		event.locals = {};
		event.cookies = {
			get: (name) => (name === GUEST_SESSION_COOKIE ? 'guest-test' : undefined),
			serialize: vi.fn((name, value, options) => `${name}=${value}; Max-Age=${options.maxAge}`)
		};
		const response = await handle({
			event,
			resolve: async ({ locals }) => {
				// The login action authenticates during resolve, after the initial hook checks.
				const pb = locals.pb;
				vi.spyOn(pb.authStore, 'isValid', 'get').mockReturnValue(true);
				pb.authStore.save('test-auth', { id: 'account' });
				vi.spyOn(pb.authStore, 'exportToCookie').mockReturnValue('pb_auth=test; Path=/');
				vi.spyOn(pb, 'collection').mockReturnValue({
					getList: async () => ({ items, totalPages: 1 }),
					update
				});
				return new Response(null, {
					status: 302,
					headers: { location: '/@/dash/links', 'set-cookie': 'pb_onboarding=1; Path=/' }
				});
			}
		});
		return { cookies: response.headers.getSetCookie(), serialize: event.cookies.serialize };
	}

	it.each([0, 4])('expires the guest cookie after transferring %i links', async (count) => {
		const update = vi.fn();
		const { cookies, serialize } = await signIn(
			Array.from({ length: count }, (_, id) => ({ id })),
			update
		);
		expect(update).toHaveBeenCalledTimes(count);
		expect(serialize).toHaveBeenCalledWith(
			GUEST_SESSION_COOKIE,
			'',
			expect.objectContaining({ path: '/', httpOnly: true, maxAge: 0 })
		);
		expect(cookies).toEqual([
			'pb_onboarding=1; Path=/',
			'sptfyin_guest=; Max-Age=0',
			'pb_auth=test; Path=/'
		]);
	});

	it('keeps the guest cookie for retry after a partial transfer', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const update = vi.fn().mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('offline'));
		const { cookies, serialize } = await signIn([{ id: 'first' }, { id: 'second' }], update);
		expect(update).toHaveBeenCalledTimes(2);
		expect(serialize).not.toHaveBeenCalled();
		expect(cookies).toEqual(['pb_onboarding=1; Path=/', 'pb_auth=test; Path=/']);
	});
});
