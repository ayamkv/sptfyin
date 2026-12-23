const DEFAULT_POCKETBASE_URL = 'https://pb.sptfy.in';
const RETIRED_POCKETBASE_URL = 'https://pbbase.sptfy.in';

export function resolvePocketBaseUrl(value) {
	const configured = String(value ?? '')
		.trim()
		.replace(/\/+$/, '');

	if (!configured || configured === RETIRED_POCKETBASE_URL) {
		return DEFAULT_POCKETBASE_URL;
	}

	return configured;
}

export const pocketBaseURL = resolvePocketBaseUrl(import.meta.env.VITE_POCKETBASE_URL);

export async function fetchPocketBase(fetcher, input, init = {}, timeoutMs = 8000) {
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), timeoutMs);

	try {
		return await fetcher(input, { ...init, signal: controller.signal });
	} finally {
		clearTimeout(timeout);
	}
}
