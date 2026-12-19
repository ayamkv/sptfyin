import { readFileSync } from 'node:fs';

// The adapter also copies _redirects sources into the Pages function exclusions.
// Pages rejects the whole deployment if even one of those rules is an absolute URL.
const manifest = new URL('../.svelte-kit/cloudflare/_routes.json', import.meta.url);
const { include, exclude } = JSON.parse(readFileSync(manifest, 'utf8'));
for (const rule of [...include, ...exclude]) {
	if (!rule.startsWith('/')) {
		throw new Error(`Invalid Cloudflare Pages route "${rule}". Rules must start with "/".`);
	}
}
