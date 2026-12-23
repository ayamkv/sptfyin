import PocketBase from 'pocketbase';
import { customAlphabet } from 'nanoid';
import { isReservedRootSlug } from '$lib/reserved-slugs';
import { fetchPocketBase, pocketBaseURL } from '$lib/pocketbase-url';

// Create a new PocketBase instance for each request
function getPocketBaseInstance() {
	return new PocketBase(pocketBaseURL);
}

export function createBatch() {
	const pb = getPocketBaseInstance();
	return pb.createBatch();
}

// DO NOT DELETE ANY OF THIS
export async function updateRecord(collection, id, data) {
	try {
		const pb = getPocketBaseInstance();
		return await pb.collection(collection).update(id, data);
	} catch (err) {
		console.error('Update error', err);
		throw err;
	}
}

export async function getRecords(collection) {
	try {
		const pb = getPocketBaseInstance();
		return await pb.collection(collection).getFullList();
	} catch (err) {
		console.error('Get records error', err);
		throw err;
	}
}
// get recent
export async function getRecentRecords(
	collection,
	perPage = 10,
	currentPage = 1,
	fetcher = fetch,
	skipTotal = false
) {
	const res = await fetchPocketBase(
		fetcher,
		`${pocketBaseURL}/api/collections/viewList/records?sort=-created&fields=id_url,from,created,subdomain&perPage=${perPage}&page=${currentPage}${skipTotal ? '&skipTotal=1' : ''}`
	);
	if (!res.ok) throw new Error('Could not load public links');
	return res.json();
}

export async function getTotalClicks(collection, perPage = 10, currentPage = 1) {
	const res = await fetch(
		`${pocketBaseURL}/api/collections/analytics/records?sort=-created&perPage=${perPage}&page=${currentPage}`
	);
	return res.json();
}

// Get top links sorted by click count (utm_view)
export async function getTopLinks(perPage = 10, currentPage = 1, fetcher = fetch) {
	const res = await fetchPocketBase(
		fetcher,
		`${pocketBaseURL}/api/collections/viewList/records?sort=-utm_view&fields=id_url,from,created,subdomain,utm_view&perPage=${perPage}&page=${currentPage}&filter=(utm_view>0)&skipTotal=1`
	);
	if (!res.ok) throw new Error('Could not load public links');
	return res.json();
}

// Get PocketBase instance for realtime subscriptions
export function getPocketBase() {
	return new PocketBase(pocketBaseURL);
}

export async function getFilteredRecords(collection, filter, sort = '', filterParams = {}) {
	try {
		const pb = getPocketBaseInstance();
		const hasFilterParams = Object.keys(filterParams).length > 0;
		const safeFilter = filter ? (hasFilterParams ? pb.filter(filter, filterParams) : filter) : '';

		const query = new URLSearchParams();
		if (safeFilter) query.set('filter', safeFilter);
		if (sort) query.set('sort', sort);

		const queryString = query.toString();
		const res = await fetch(
			`${pocketBaseURL}/api/collections/${collection}/records${queryString ? `?${queryString}` : ''}`
		);
		const data = await res.json();
		return data.items || [];
	} catch (err) {
		console.error('Get filtered records error', err);
		throw err;
	}
}

export async function createRecord(collection, data, turnstileToken) {
	try {
		const pb = getPocketBaseInstance();
		const headers = {};
		if (turnstileToken) {
			headers['X-Turnstile-Token'] = turnstileToken;
		}
		return await pb.collection(collection).create(data, { headers });
	} catch (err) {
		console.error('Create error', err);
		throw err;
	}
}

export async function deleteRecord(collection, id) {
	try {
		const pb = getPocketBaseInstance();
		return await pb.collection(collection).delete(id);
	} catch (err) {
		console.error('Delete error', err);
		throw err;
	}
}

export async function isSlugAvailable(id) {
	try {
		if (!id || !id.trim()) return false;
		if (isReservedRootSlug(id)) return false;
		const pb = getPocketBaseInstance();
		const records = await pb.collection('viewList').getList(1, 1, {
			filter: pb.filter('id_url = {:id}', { id })
		});
		return records.items.length === 0;
	} catch (err) {
		console.error('Slug availability error', err);
		throw err;
	}
}

export async function generateRandomURL() {
	try {
		//start with 4 increase if needed
		let length = 4;
		const maxLength = 8;
		const alphabet = '0123456789abcdefghijklmnopqrstuvwxyz';

		while (length <= maxLength) {
			const generateNanoId = customAlphabet(alphabet, length);
			let attempts = 0;
			const maxAttempts = 10;

			// this tries the current length multiple times
			while (attempts < maxAttempts) {
				const pb = getPocketBaseInstance();
				const shortId = generateNanoId();
				if (isReservedRootSlug(shortId)) {
					attempts++;
					continue;
				}
				const records = await pb.collection('viewList').getList(1, 1, {
					filter: pb.filter('id_url = {:shortId}', { shortId })
				});

				if (!records.items.length) {
					return shortId;
				}
				attempts++;
			}

			// If we've exhausted attempts at current length, increase length
			console.warn(`URL generation with length ${length} exhausted, increasing length`);
			length++;
		}

		throw new Error(`Failed to generate unique URL even with maximum length of ${maxLength}`);
	} catch (err) {
		console.error('Generate random error', err);
		throw err;
	}
}
