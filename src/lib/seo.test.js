import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { canonicalUrl, homeSchema, publicPaths, shouldNoindex } from './seo';
import { GET } from '../routes/sitemap.xml/+server';
import { isReservedRootSlug } from './reserved-slugs';
import { handle } from '../hooks.server';

describe('search visibility', () => {
	it('redirects only www to the apex without dropping the path or query', async () => {
		const response = await handle({
			event: { url: new URL('https://www.sptfy.in/a1b2?utm_source=share&x=a%20b') }
		});
		expect(response.status).toBe(308);
		expect(response.headers.get('location')).toBe('https://sptfy.in/a1b2?utm_source=share&x=a%20b');
	});
	it('advertises a sitemap of canonical public URLs and reserves both endpoints', async () => {
		const xml = await GET().text();
		const urls = Array.from(xml.matchAll(/<loc>(.*?)<\/loc>/g), (match) => match[1]);
		expect(urls).toEqual(publicPaths.map(canonicalUrl));
		expect(urls).toContain('https://sptfy.in/');
		expect(new Set(urls).size).toEqual(urls.length);
		expect(readFileSync('static/robots.txt', 'utf8')).toContain(
			'Sitemap: https://sptfy.in/sitemap.xml'
		);
		expect(['robots.txt', 'sitemap.xml'].every(isReservedRootSlug)).toBe(true);
	});
	it('keeps public pages and profiles indexable', () => {
		expect(canonicalUrl('/u/user.name')).toBe('https://sptfy.in/u/user.name');
		expect([...publicPaths, '/u/[username]'].some(shouldNoindex)).toBe(false);
		expect(homeSchema['@graph'].map((item) => item['@type'])).toEqual([
			'WebSite',
			'WebApplication'
		]);
	});
	it.each([
		'/@/login',
		'/@/register',
		'/@/forgot-password',
		'/@/onboarding',
		'/@/auth/[provider]',
		'/@/dash/links',
		'/@/admin',
		'/api/links',
		'/[slug]',
		'/[slug]/s'
	])('excludes %s from search', (id) => {
		expect(shouldNoindex(id)).toBe(true);
		expect(canonicalUrl(id)).toBeNull();
	});
});
