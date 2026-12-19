import { ABOUT_SECTIONS } from './about/sections';

export const origin = 'https://sptfy.in';
export const publicPaths = [
	'/',
	'/@/recent',
	'/@/top',
	'/@/updates',
	...ABOUT_SECTIONS.map(({ href }) => href)
];

export function canonicalUrl(pathname) {
	if (publicPaths.includes(pathname) || /^\/u\/[a-zA-Z0-9_][a-zA-Z0-9_.-]{2,29}$/.test(pathname))
		return origin + pathname;
	return null;
}

export function shouldNoindex(routeId) {
	return (
		/^\/(?:api|@\/(?:admin|auth|dash|dev|forgot-password|login|onboarding|register|shader-lab))(?:\/|$)/.test(
			routeId
		) ||
		routeId === '/[slug]/s' ||
		routeId === '/[slug]'
	);
}

export const homeSchema = {
	'@context': 'https://schema.org',
	'@graph': [
		{
			'@type': 'WebSite',
			'@id': origin + '/#website',
			name: 'sptfy.in',
			alternateName: 'sptfyin',
			url: origin + '/'
		},
		{
			'@type': 'WebApplication',
			name: 'sptfy.in',
			url: origin + '/',
			isPartOf: { '@id': origin + '/#website' },
			applicationCategory: 'UtilitiesApplication',
			operatingSystem: 'Any',
			description:
				'Shorten Spotify links, choose a custom ending, generate QR codes and view click statistics.',
			offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }
		}
	]
};

// Only static, developer-authored metadata belongs in this script.
export const homeJsonLd =
	'<script type="application/ld+json">' +
	JSON.stringify(homeSchema).replaceAll('<', '\\u003c') +
	'</script>';
