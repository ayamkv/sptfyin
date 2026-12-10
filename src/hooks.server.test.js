import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/environment', () => ({ dev: true }));

import { shouldRefreshAuth } from './hooks.server.js';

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
