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
