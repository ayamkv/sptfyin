import { expect, it } from 'vitest';
import { GET } from './+server';

it('redirects the legacy debug route to diagnostics with its query intact', () => {
	expect(() => GET({ url: new URL('https://example.com/debug?check=1') })).toThrow(
		expect.objectContaining({ status: 307, location: '/@/dev?check=1' })
	);
});
