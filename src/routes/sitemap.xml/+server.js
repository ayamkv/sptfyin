import { origin, publicPaths } from '$lib/seo';

export const prerender = true;

export function GET() {
	const urls = publicPaths.map((path) => '<url><loc>' + origin + path + '</loc></url>').join('\n');
	return new Response(
		'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
			urls +
			'\n</urlset>',
		{ headers: { 'Content-Type': 'application/xml; charset=utf-8' } }
	);
}
