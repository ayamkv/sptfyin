import { parseSpotifyUrl } from '$lib/spotify';

const OEMBED_ENDPOINT = 'https://open.spotify.com/oembed';
const HIT_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const MISS_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_CACHE_ENTRIES = 500;
const FETCH_TIMEOUT_MS = 3500;

/** @type {Map<string, { value: any, expiresAt: number }>} */
const cache = new Map();

export function clearSpotifyOembedCache() {
	cache.clear();
}

/**
 * Validate and normalize a Spotify URL (stripping tracking query params like `si`).
 * Returns `null` if the URL is not a valid Spotify URL.
 *
 * @param {string} rawUrl
 * @returns {string | null}
 */
export function normalizeSpotifyUrl(rawUrl) {
	if (!rawUrl || typeof rawUrl !== 'string') return null;

	try {
		const parsed = new URL(rawUrl.trim());
		if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
			return null;
		}
		if (
			parsed.hostname !== 'open.spotify.com' &&
			parsed.hostname !== 'spotify.com' &&
			!parsed.hostname.endsWith('.spotify.com')
		) {
			return null;
		}

		const cleanPath = parsed.pathname.replace(/\/+$/, '');
		if (!cleanPath || cleanPath === '/') return null;

		return `https://open.spotify.com${cleanPath}`;
	} catch {
		return null;
	}
}

function getCached(key, now = Date.now()) {
	const entry = cache.get(key);
	if (!entry) return undefined;
	if (entry.expiresAt <= now) {
		cache.delete(key);
		return undefined;
	}
	return entry.value;
}

function setCached(key, value, ttlMs, now = Date.now()) {
	if (cache.size >= MAX_CACHE_ENTRIES) {
		const oldestKey = cache.keys().next().value;
		if (oldestKey !== undefined) {
			cache.delete(oldestKey);
		}
	}
	cache.set(key, { value, expiresAt: now + ttlMs });
}

/**
 * Fetch Spotify oEmbed metadata for a single Spotify URL with in-memory TTL caching.
 *
 * @param {string} rawUrl
 * @param {typeof fetch} [fetchFn]
 * @returns {Promise<{ found: boolean, title: string | null, thumbnailUrl: string | null, type: string, canonicalUrl: string } | null>}
 */
export async function fetchSpotifyOembed(rawUrl, fetchFn = fetch) {
	const canonicalUrl = normalizeSpotifyUrl(rawUrl);
	if (!canonicalUrl) return null;

	const cached = getCached(canonicalUrl);
	if (cached !== undefined) return cached;

	const { type } = parseSpotifyUrl(canonicalUrl);
	const miss = {
		found: false,
		title: null,
		thumbnailUrl: null,
		type,
		canonicalUrl
	};

	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

	try {
		const res = await fetchFn(`${OEMBED_ENDPOINT}?url=${encodeURIComponent(canonicalUrl)}`, {
			headers: { Accept: 'application/json' },
			signal: controller.signal
		});

		if (!res.ok) {
			setCached(canonicalUrl, miss, MISS_TTL_MS);
			return miss;
		}

		const payload = await res.json();
		const title =
			typeof payload?.title === 'string' && payload.title.trim() ? payload.title.trim() : null;
		const rawThumb = typeof payload?.thumbnail_url === 'string' ? payload.thumbnail_url.trim() : '';
		const thumbnailUrl = rawThumb.startsWith('https://') ? rawThumb : null;

		const result = {
			found: Boolean(title || thumbnailUrl),
			title,
			thumbnailUrl,
			type,
			canonicalUrl
		};

		setCached(canonicalUrl, result, result.found ? HIT_TTL_MS : MISS_TTL_MS);
		return result;
	} catch {
		setCached(canonicalUrl, miss, MISS_TTL_MS);
		return miss;
	} finally {
		clearTimeout(timer);
	}
}

/**
 * Enrich a list of Spotify URLs with bounded concurrency.
 * Returns a Map keyed by original raw URL -> oEmbed result.
 *
 * @param {string[]} urls
 * @param {typeof fetch} [fetchFn]
 * @param {{ concurrency?: number, limit?: number }} [options]
 */
export async function fetchSpotifyOembedBatch(urls, fetchFn = fetch, options = {}) {
	const concurrency = Math.max(1, Math.min(options.concurrency ?? 6, 12));
	const limit = Math.max(1, options.limit ?? 24);
	const uniqueNormalized = new Map();

	for (const raw of urls || []) {
		const norm = normalizeSpotifyUrl(raw);
		if (!norm) continue;
		if (!uniqueNormalized.has(norm) && uniqueNormalized.size < limit) {
			uniqueNormalized.set(norm, raw);
		}
	}

	const queue = Array.from(uniqueNormalized.keys());
	const resultsByNorm = new Map();

	const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
		while (queue.length > 0) {
			const norm = queue.shift();
			if (!norm) break;
			const data = await fetchSpotifyOembed(norm, fetchFn);
			if (data?.found) {
				resultsByNorm.set(norm, data);
			}
		}
	});

	await Promise.all(workers);

	const out = new Map();
	for (const raw of urls || []) {
		const norm = normalizeSpotifyUrl(raw);
		if (norm && resultsByNorm.has(norm)) {
			out.set(raw, resultsByNorm.get(norm));
		}
	}
	return out;
}
