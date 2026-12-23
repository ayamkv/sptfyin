import { describe, expect, it, vi } from 'vitest';
import { load as recent } from './recent/+page';
import { load as top } from './top/+page';

describe.each([
	['recent', recent, '-created'],
	['top', top, '-utm_view']
])('%s public links', (name, load, sort) => {
	it('loads the first page once with the route fetch', async () => {
		const items = [{ id_url: 'track' }];
		const fetch = vi.fn().mockResolvedValue(Response.json({ items, totalItems: 23 }));
		const data = await load({ fetch });
		expect(fetch).toHaveBeenCalledTimes(1);
		const query = new URL(fetch.mock.calls[0][0], 'https://example.com').searchParams;
		expect(query.get('sort')).toBe(sort);
		expect(query.get('perPage')).toBe(name === 'recent' ? '11' : '10');
		expect(query.get('page')).toBe('1');
		expect(query.get('skipTotal')).toBe('1');
		expect(data.records).toEqual(items);
		expect(data.hasError).toBe(false);
		if (name === 'recent') expect(data.totalPages).toBe(3);
		else expect(query.get('filter')).toBe('(utm_view>0)');
	});
	it('keeps server renders independent across requests', async () => {
		const fetch = vi
			.fn()
			.mockResolvedValueOnce(Response.json({ items: [{ id_url: 'first' }] }))
			.mockResolvedValueOnce(Response.json({ items: [{ id_url: 'second' }] }));
		expect((await load({ fetch })).records[0].id_url).toBe('first');
		expect((await load({ fetch })).records[0].id_url).toBe('second');
	});
	it('keeps retry available on an upstream failure', async () => {
		const fetch = vi.fn().mockResolvedValue(Response.json({}, { status: 503 }));
		expect(await load({ fetch })).toMatchObject({ records: [], hasError: true });
	});
});
