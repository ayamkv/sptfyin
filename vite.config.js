import cloudflare from '@sveltejs/adapter-cloudflare';
import { mdsvex } from 'mdsvex';
import { sveltekit } from '@sveltejs/kit/vite';
import { fileURLToPath } from 'node:url';
import { defineConfig, searchForWorkspaceRoot } from 'vite';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	extensions: ['.svelte', '.svx', '.md'],
	preprocess: [
		mdsvex({
			extensions: ['.svx', '.md']
		})
	],
	alias: { $lib: 'src/lib' },
	adapter: cloudflare()
};

export default defineConfig({
	// Keep Kit redirect classes and Svelte component context shared during dev SSR.
	ssr: {
		external:
			process.env.NODE_ENV === 'development' ? ['@sveltejs/kit', '@sveltejs/kit/internal'] : [],
		noExternal: ['runed', 'bits-ui', 'svelte-toolbelt', 'esm-env']
	},
	oxc: {
		pure: ['console.log']
	},
	optimizeDeps: {
		exclude: ['@mori2003/jsimgui']
	},
	resolve: {
		alias: [
			// Cloudflare Pages provides Web Crypto without the Node compatibility flag.
			{
				find: /^nanoid$/,
				replacement: fileURLToPath(new URL('./index.browser.js', import.meta.resolve('nanoid')))
			},
			{
				find: './loader-freetype-extensions.js',
				replacement: fileURLToPath(
					new URL(
						'./node_modules/@mori2003/jsimgui/build/loader-extensions-freetype.js',
						import.meta.url
					)
				)
			}
		]
	},
	server: {
		allowedHosts: ['jf'],
		fs: {
			allow: [searchForWorkspaceRoot(process.cwd())]
		}
	},
	plugins: [sveltekit(config)]
});
