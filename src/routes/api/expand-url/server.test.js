import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './+server.js';

function makeRequest(payload) {
	return new Request('https://sptfy.in/api/expand-url', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: typeof payload === 'string' ? payload : JSON.stringify(payload)
	});
}

describe('POST /api/expand-url (Microlink URL expansion)', () => {
	const originalFetch = globalThis.fetch;

	beforeEach(() => {
		vi.clearAllMocks();
	});

	afterEach(() => {
		globalThis.fetch = originalFetch;
	});

	it('returns 400 for malformed JSON body', async () => {
		await expect(POST({ request: makeRequest('{not-json') })).rejects.toMatchObject({
			status: 400
		});
	});

	it('returns 400 when url is missing', async () => {
		await expect(POST({ request: makeRequest({}) })).rejects.toMatchObject({
			status: 400
		});
	});

	it('returns 400 for invalid URL format', async () => {
		await expect(POST({ request: makeRequest({ url: 'not a valid url' }) })).rejects.toMatchObject({
			status: 400
		});
	});

	it('returns 400 for unsupported or spoofed domains', async () => {
		await expect(
			POST({ request: makeRequest({ url: 'https://example.com/track/123' }) })
		).rejects.toMatchObject({ status: 400 });

		await expect(
			POST({ request: makeRequest({ url: 'https://evil-spotify.link/abc' }) })
		).rejects.toMatchObject({ status: 400 });
	});

	it('passes through direct open.spotify.com URLs without calling Microlink', async () => {
		const fetchMock = vi.fn();
		globalThis.fetch = fetchMock;

		const url = 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT';
		const res = await POST({ request: makeRequest({ url }) });
		const body = await res.json();

		expect(body).toEqual({
			expanded: url,
			original: url,
			wasExpanded: false
		});
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('expands a 1-step spotify.link URL using redirects array', async () => {
		const finalUrl = 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT?si=abc';
		const fetchMock = vi.fn().mockResolvedValueOnce(
			new Response(
				JSON.stringify({
					status: 'success',
					redirects: [{ url: finalUrl }],
					data: { url: 'https://spotify.link/abc123' }
				}),
				{ status: 200 }
			)
		);
		globalThis.fetch = fetchMock;

		const res = await POST({
			request: makeRequest({ url: 'https://spotify.link/abc123' })
		});
		const body = await res.json();

		expect(body).toEqual({
			expanded: finalUrl,
			original: 'https://spotify.link/abc123',
			wasExpanded: true
		});
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(fetchMock.mock.calls[0][0]).toContain(
			'https://api.microlink.io/?url=https%3A%2F%2Fspotify.link%2Fabc123'
		);
	});

	it('falls back to data.url when redirects array is empty', async () => {
		const finalUrl = 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M';
		const fetchMock = vi.fn().mockResolvedValueOnce(
			new Response(
				JSON.stringify({
					status: 'success',
					redirects: [],
					data: { url: finalUrl }
				}),
				{ status: 200 }
			)
		);
		globalThis.fetch = fetchMock;

		const res = await POST({
			request: makeRequest({ url: 'https://spotify.link/pl999' })
		});
		const body = await res.json();

		expect(body).toEqual({
			expanded: finalUrl,
			original: 'https://spotify.link/pl999',
			wasExpanded: true
		});
	});

	it('performs 2-step expansion from spotify.link -> spotify.app.link -> open.spotify.com', async () => {
		const intermediateUrl = 'https://spotify.app.link/step2xyz';
		const finalUrl = 'https://open.spotify.com/album/1DFixLWuPkv3KT3TnV35m3';

		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce(
				new Response(
					JSON.stringify({
						status: 'success',
						redirects: [{ url: intermediateUrl }],
						data: { url: intermediateUrl }
					}),
					{ status: 200 }
				)
			)
			.mockResolvedValueOnce(
				new Response(
					JSON.stringify({
						status: 'success',
						redirects: [{ url: 'https://spotify.app.link/another' }],
						data: { url: finalUrl }
					}),
					{ status: 200 }
				)
			);
		globalThis.fetch = fetchMock;

		const res = await POST({
			request: makeRequest({ url: 'https://spotify.link/twoStep' })
		});
		const body = await res.json();

		expect(body).toEqual({
			expanded: finalUrl,
			original: 'https://spotify.link/twoStep',
			wasExpanded: true
		});
		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(fetchMock.mock.calls[1][0]).toContain(encodeURIComponent(intermediateUrl));
	});

	it('rejects non-Spotify final destinations with 400', async () => {
		globalThis.fetch = vi.fn().mockResolvedValueOnce(
			new Response(
				JSON.stringify({
					status: 'success',
					redirects: [{ url: 'https://evil.example.com/phish' }],
					data: { url: 'https://evil.example.com/phish' }
				}),
				{ status: 200 }
			)
		);

		await expect(
			POST({ request: makeRequest({ url: 'https://spotify.link/phish' }) })
		).rejects.toMatchObject({ status: 400 });
	});

	it('returns 500 when Microlink responds with HTTP error', async () => {
		globalThis.fetch = vi.fn().mockResolvedValueOnce(new Response('rate limited', { status: 429 }));

		await expect(
			POST({ request: makeRequest({ url: 'https://spotify.link/rate' }) })
		).rejects.toMatchObject({ status: 500 });
	});

	it('returns 500 when Microlink returns status !== success', async () => {
		globalThis.fetch = vi.fn().mockResolvedValueOnce(
			new Response(JSON.stringify({ status: 'fail', message: 'cannot resolve' }), {
				status: 200
			})
		);

		await expect(
			POST({ request: makeRequest({ url: 'https://spotify.link/fail' }) })
		).rejects.toMatchObject({ status: 500 });
	});

	it('returns 500 with timeout error when Microlink request aborts', async () => {
		const abortErr = new Error('aborted');
		abortErr.name = 'AbortError';
		globalThis.fetch = vi.fn().mockRejectedValueOnce(abortErr);

		await expect(
			POST({ request: makeRequest({ url: 'https://spotify.link/slow' }) })
		).rejects.toMatchObject({
			status: 500,
			body: expect.objectContaining({ message: expect.stringContaining('timed out') })
		});
	});
});
