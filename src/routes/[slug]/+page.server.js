import { redirect, error } from '@sveltejs/kit';
import { isMaintenanceActive } from '$lib/maintenance';
import { getRedirectKv, resolveRedirectFromKv } from '$lib/server/redirect-kv';

const LINK_NOT_FOUND_MESSAGE =
	'Link does not exist, but may be available in the future.\nyeehaw 🔍🤠';

const BOT_USER_AGENT_REGEX =
	/\b(?:googlebot|bingbot|duckduckbot|baiduspider|yandexbot|slurp|mediapartners-google|facebookexternalhit|facebot|twitterbot|telegrambot|whatsapp|discordbot|slackbot|linkedinbot|applebot|pinterestbot|semrushbot|ahrefsbot|mj12bot|dotbot|petalbot|bytespider|gptbot|claudebot|crawler|spider|headlesschrome|phantomjs|lighthouse|curl|wget|python-requests|node-fetch|undici|axios|okhttp|go-http-client|libwww-perl|google-safety|google-firebase|dataminr|dub\.co|siteinfo)\b/i;

export function _isBot(userAgent) {
	if (!userAgent || typeof userAgent !== 'string') return false;
	return BOT_USER_AGENT_REGEX.test(userAgent);
}

export const prerender = false;

export const load = async ({ params, request, locals, platform }) => {
	const slug = params.slug;
	let record;

	try {
		const data = await locals.pb.collection('viewList').getList(1, 1, {
			filter: locals.pb.filter('id_url = {:slug}', { slug })
		});

		record = data?.items?.[0];
	} catch {
		// PocketBase lookup failed — fall back to sharded KV + delta overlay.
		const kv = getRedirectKv(platform);
		const fallback = await resolveRedirectFromKv(kv, slug);

		if (fallback.status === 'hit') {
			redirect(302, fallback.destination, { external: true });
		}
		if (fallback.status === 'tombstone') {
			throw error(404, LINK_NOT_FOUND_MESSAGE);
		}

		throw error(503, 'Link lookup is temporarily unavailable.');
	}

	const recordId = record?.id;
	const link = record?.from;

	if (!recordId || !link) {
		throw error(404, LINK_NOT_FOUND_MESSAGE);
	}

	const userAgent = request.headers.get('user-agent') || '';
	const botRequest = _isBot(userAgent);

	if (!botRequest && !isMaintenanceActive()) {
		const cf_ipcountry = request.headers.get('CF-IPCountry');

		// Best-effort parallel writes; never block or fail the redirect.
		const recordClick = () =>
			Promise.allSettled([
				locals.pb.collection('analytics').create({
					author: recordId,
					utm_userAgent: userAgent || 'Unknown',
					utm_country: cf_ipcountry,
					url_id: recordId,
					rawData: cf_ipcountry,
					created: new Date().toISOString()
				}),
				locals.pb.collection('random_short').update(recordId, {
					'utm_view+': 1
				})
			]);

		if (typeof platform?.context?.waitUntil === 'function') {
			platform.context.waitUntil(recordClick());
		} else {
			await recordClick();
		}
	}

	redirect(302, link, { external: true });
};
