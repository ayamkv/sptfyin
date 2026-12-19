import cloudflare from '@sveltejs/adapter-cloudflare';
import { mdsvex } from 'mdsvex';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	extensions: ['.svelte', '.svx', '.md'],
	preprocess: [
		mdsvex({
			extensions: ['.svx', '.md']
		})
	],
	kit: {
		adapter: cloudflare(),
		csrf: {
			checkOrigin: true
		}
	}
};

export default config;
