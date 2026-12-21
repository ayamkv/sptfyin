import { origin, shouldNoindex } from '$lib/seo';
import PocketBase from 'pocketbase';
import { dev } from '$app/environment';
import {
	expiredGuestCookie,
	getGuestSessionSecret,
	transferGuestLinksToUser
} from '$lib/server/guest-links';

const pocketBaseURL = import.meta.env.VITE_POCKETBASE_URL;

export function shouldRefreshAuth(event) {
	if (event.route?.id === '/[slug]') {
		return false;
	}

	const { pathname } = event.url;
	const accept = event.request.headers.get('accept') || '';
	const isHtmlNavigation = accept.includes('text/html');
	const isApiRequest = pathname.startsWith('/api/');
	const isAuthRequest = pathname.startsWith('/auth/') || pathname.startsWith('/@/auth/');

	return isHtmlNavigation || isApiRequest || isAuthRequest;
}

/** @type {import('@sveltejs/kit').Handle} */
export const handle = async ({ event, resolve }) => {
	if (event.url.hostname === 'www.sptfy.in') {
		return Response.redirect(origin + event.url.pathname + event.url.search, 308);
	}
	const pb = new PocketBase(pocketBaseURL);
	const isRedirectRoute = event.route?.id === '/[slug]';

	// Load existing auth from cookie
	const cookieHeader = event.request.headers.get('cookie') || '';
	pb.authStore.loadFromCookie(cookieHeader);

	if (pb.authStore.isValid && shouldRefreshAuth(event)) {
		try {
			await pb.collection('users').authRefresh();
		} catch (error) {
			if (error.status === 401 || error.status === 403) {
				pb.authStore.clear();
			}
		}
	}

	event.locals.pb = pb;
	event.locals.user = pb.authStore.model;
	let runtimeEnv = event.platform?.env;
	if (!runtimeEnv) {
		try {
			runtimeEnv = (await import('cloudflare:workers')).env;
		} catch {
			// Local Node/Vitest runs do not provide the Cloudflare runtime module.
		}
	}
	event.locals.runtimeEnv = runtimeEnv;

	const response = await resolve(event);
	// Let crawlers follow short-link redirects without indexing bot preview pages.
	if (response.status === 200 && shouldNoindex(event.route.id)) {
		response.headers.set('X-Robots-Tag', 'noindex');
	}

	// Sign-in actions authenticate during resolve. Kit has already applied its cookie
	// mutations by then, so append expirations alongside the auth cookie on the response.
	const extraCookies = [];
	if (!isRedirectRoute && pb.authStore.isValid && pb.authStore.model?.id) {
		const guestSecret = getGuestSessionSecret(event.cookies);

		if (guestSecret) {
			try {
				await transferGuestLinksToUser(pb, pb.authStore.model.id, guestSecret);
				extraCookies.push(expiredGuestCookie(event.cookies, event.url));
			} catch (error) {
				console.error('[Guest Links] Failed to transfer guest links:', error);
			}
		}
	}

	const hadPbAuthCookie = cookieHeader.includes('pb_auth=');
	const secureFlag = !dev && event.url.protocol === 'https:';

	if (!isRedirectRoute && pb.authStore.isValid && pb.authStore.token) {
		const exported = pb.authStore.exportToCookie({
			httpOnly: true,
			secure: secureFlag,
			sameSite: 'lax',
			path: '/',
			maxAge: 7 * 24 * 60 * 60
		});
		if (exported) extraCookies.push(exported);
	} else if (!isRedirectRoute && !pb.authStore.isValid && hadPbAuthCookie) {
		extraCookies.push(
			`pb_auth=; Path=/; HttpOnly; Max-Age=0; SameSite=lax${secureFlag ? '; Secure' : ''}`
		);
	}

	for (const c of extraCookies) {
		response.headers.append('set-cookie', c);
	}

	if (event.route.id?.includes('[slug]')) {
		response.headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
		response.headers.set('Pragma', 'no-cache');
		response.headers.set('Expires', '0');
	}

	return response;
};
