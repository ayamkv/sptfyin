import { dev } from '$app/environment';
import { error } from '@sveltejs/kit';
import { computeAnalyticsBreakdowns, parseAnalyticsEvent } from '$lib/analytics-parser';
import { fetchSpotifyOembed } from '$lib/server/spotify-oembed';

const LINK_NOT_FOUND_MESSAGE =
	'Link does not exist, but may be available in the future.\nyeehaw 🔍🤠';

const PER_PAGE = 10;
const BREAKDOWN_SAMPLE_SIZE = 50;

const MOCK_ANALYTICS = [
	{
		id: 'mock_1',
		utm_country: 'VN',
		utm_userAgent:
			'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Mobile Safari/537.36',
		created: '2026-02-28T09:58:00.000Z'
	},
	{
		id: 'mock_2',
		utm_country: 'US',
		utm_userAgent:
			'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Mobile Safari/537.36',
		created: '2026-02-28T09:46:00.000Z'
	},
	{
		id: 'mock_3',
		utm_country: 'UA',
		utm_userAgent:
			'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36',
		created: '2026-02-28T09:32:00.000Z'
	},
	{
		id: 'mock_4',
		utm_country: 'CA',
		utm_userAgent:
			'Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 320.0.0.0',
		created: '2026-02-28T09:00:00.000Z'
	},
	{
		id: 'mock_5',
		utm_country: 'ID',
		utm_userAgent:
			'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_4) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
		created: '2026-02-28T08:45:00.000Z'
	},
	{
		id: 'mock_6',
		utm_country: 'GB',
		utm_userAgent: 'Mozilla/5.0 (X11; Linux x86_64; rv:138.0) Gecko/20100101 Firefox/138.0',
		created: '2026-02-28T08:30:00.000Z'
	},
	{
		id: 'mock_7',
		utm_country: 'DE',
		utm_userAgent:
			'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Edg/137.0.0.0',
		created: '2026-02-28T08:15:00.000Z'
	},
	{
		id: 'mock_8',
		utm_country: '??',
		utm_userAgent:
			'Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/134.0.0.0 Mobile Safari/537.36',
		created: '2026-02-28T08:00:00.000Z'
	},
	{
		id: 'mock_9',
		utm_country: 'JP',
		utm_userAgent:
			'Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
		created: '2026-02-28T07:45:00.000Z'
	},
	{
		id: 'mock_10',
		utm_country: 'BR',
		utm_userAgent:
			'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Mobile Safari/537.36',
		created: '2026-02-28T07:30:00.000Z'
	},
	{
		id: 'mock_11',
		utm_country: 'VN',
		utm_userAgent:
			'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Mobile Safari/537.36',
		created: '2026-02-28T07:00:00.000Z'
	}
];

function parsePageParam(raw) {
	const num = Number.parseInt(String(raw || '1'), 10);
	if (!Number.isFinite(num) || num < 1) return 1;
	return num;
}

export const load = async ({ params, locals, url, fetch, setHeaders }) => {
	const slug = String(params.slug || '').trim();
	const page = parsePageParam(url.searchParams.get('page'));
	const isLocalHost = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
	const mockMode = url.searchParams.get('mock') === '1' && (dev || isLocalHost);

	if (mockMode) {
		const parsedAll = MOCK_ANALYTICS.map((rec, i) => parseAnalyticsEvent(rec, i));
		const totalItems = parsedAll.length;
		const totalPages = Math.max(1, Math.ceil(totalItems / PER_PAGE));
		const safePage = Math.min(page, totalPages);
		const start = (safePage - 1) * PER_PAGE;

		return {
			slug,
			subdomain: 'playlist',
			from: `https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M`,
			created: '2026-01-12T10:00:00.000Z',
			utmView: 25364,
			destinationMeta: {
				title: 'Midnight Lo-Fi Study Beats',
				thumbnailUrl: null
			},
			analytics: parsedAll.slice(start, start + PER_PAGE),
			pagination: {
				page: safePage,
				perPage: PER_PAGE,
				totalItems,
				totalPages
			},
			breakdowns: computeAnalyticsBreakdowns(parsedAll)
		};
	}

	try {
		const urlData = await locals.pb.collection('viewList').getList(1, 1, {
			filter: locals.pb.filter('id_url = {:slug}', { slug })
		});
		const urlRecord = urlData?.items?.[0];

		if (!urlRecord?.id) {
			throw error(404, LINK_NOT_FOUND_MESSAGE);
		}

		const authorFilter = locals.pb.filter('author = {:recordId}', { recordId: urlRecord.id });

		const [analyticsPageData, oembedResult] = await Promise.all([
			locals.pb.collection('analytics').getList(page, PER_PAGE, {
				filter: authorFilter,
				sort: '-created',
				fields: 'id,utm_country,utm_userAgent,created'
			}),
			fetch && urlRecord.from
				? fetchSpotifyOembed(urlRecord.from, fetch).catch(() => null)
				: Promise.resolve(null)
		]);

		const pageItems = (analyticsPageData?.items || []).map((rec, i) => parseAnalyticsEvent(rec, i));
		const totalItems = Number(analyticsPageData?.totalItems ?? pageItems.length);
		const totalPages = Math.max(
			1,
			Number(analyticsPageData?.totalPages ?? Math.ceil(totalItems / PER_PAGE))
		);

		let breakdownEvents = pageItems;
		if (totalItems > PER_PAGE || page > 1) {
			try {
				const sampleData = await locals.pb
					.collection('analytics')
					.getList(1, BREAKDOWN_SAMPLE_SIZE, {
						filter: authorFilter,
						sort: '-created',
						fields: 'id,utm_country,utm_userAgent,created'
					});
				if (Array.isArray(sampleData?.items) && sampleData.items.length > 0) {
					breakdownEvents = sampleData.items.map((rec, i) => parseAnalyticsEvent(rec, i));
				}
			} catch (sampleErr) {
				console.warn('[Stats] Breakdown sample query failed:', sampleErr?.message || sampleErr);
			}
		}

		setHeaders?.({
			'Cache-Control': 'public, max-age=15, s-maxage=30'
		});

		return {
			slug: urlRecord.id_url || slug,
			subdomain: urlRecord.subdomain || 'sptfy.in',
			from: urlRecord.from || '',
			created: urlRecord.created || '',
			utmView: Number(urlRecord.utm_view || 0),
			destinationMeta: oembedResult?.found
				? {
						title: oembedResult.title,
						thumbnailUrl: oembedResult.thumbnailUrl
					}
				: null,
			analytics: pageItems,
			pagination: {
				page: Number(analyticsPageData?.page || page),
				perPage: PER_PAGE,
				totalItems,
				totalPages
			},
			breakdowns: computeAnalyticsBreakdowns(breakdownEvents)
		};
	} catch (err) {
		if (err?.status === 404) throw err;
		console.error('Error loading data:', err);
		throw error(500, 'Failed to load data');
	}
};
