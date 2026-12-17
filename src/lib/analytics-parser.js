import { UAParser } from 'ua-parser-js';

let regionDisplayNames = null;
try {
	if (typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function') {
		regionDisplayNames = new Intl.DisplayNames(['en'], { type: 'region' });
	}
} catch {
	regionDisplayNames = null;
}

/**
 * Normalize a raw country value into ISO-2 uppercase code + lowercase flag code.
 *
 * @param {string | null | undefined} rawCountry
 */
export function normalizeCountry(rawCountry) {
	const cleaned = String(rawCountry || '')
		.trim()
		.toUpperCase();

	if (!/^[A-Z]{2}$/.test(cleaned) || cleaned === 'XX' || cleaned === 'T1') {
		return {
			countryCode: '',
			flagCode: 'un',
			countryLabel: 'Unknown'
		};
	}

	let label = cleaned;
	if (regionDisplayNames) {
		try {
			const resolved = regionDisplayNames.of(cleaned);
			if (resolved && resolved !== cleaned) {
				label = resolved;
			}
		} catch {
			label = cleaned;
		}
	}

	return {
		countryCode: cleaned,
		flagCode: cleaned.toLowerCase(),
		countryLabel: label
	};
}

function mapBrowserIcon(lowerName) {
	if (!lowerName) return 'lucide:globe';
	if (lowerName.includes('instagram')) return 'simple-icons:instagram';
	if (lowerName.includes('facebook')) return 'simple-icons:facebook';
	if (lowerName.includes('samsung')) return 'simple-icons:samsung';
	if (lowerName.includes('edge') || lowerName.includes('edg')) return 'logos:microsoft-edge';
	if (lowerName.includes('brave')) return 'logos:brave';
	if (lowerName.includes('opera')) return 'logos:opera';
	if (lowerName.includes('vivaldi')) return 'logos:vivaldi';
	if (lowerName.includes('firefox')) return 'logos:firefox';
	if (lowerName.includes('chrome')) return 'logos:chrome';
	if (lowerName.includes('safari')) return 'logos:safari';
	return 'lucide:globe';
}

function mapOsIcon(lowerName) {
	if (!lowerName) return 'lucide:monitor';
	if (lowerName.includes('android')) return 'simple-icons:android';
	if (lowerName.includes('ios') || lowerName.includes('mac') || lowerName.includes('ipad')) {
		return 'simple-icons:apple';
	}
	if (lowerName.includes('windows')) return 'logos:microsoft-windows-icon';
	if (lowerName.includes('linux') || lowerName.includes('ubuntu') || lowerName.includes('fedora')) {
		return 'logos:linux';
	}
	return 'lucide:monitor';
}

/**
 * Parse a User-Agent string once into clean display labels and icon ids.
 *
 * @param {string | null | undefined} ua
 */
export function parseUserAgentSummary(ua) {
	if (!ua || typeof ua !== 'string') {
		return {
			browserName: 'Unknown',
			browserIcon: 'lucide:globe',
			osName: 'Unknown',
			osIcon: 'lucide:monitor',
			isMobile: false
		};
	}

	const parsed = new UAParser(ua).getResult();
	const rawBrowser = String(parsed.browser?.name || '').trim();
	const cleanBrowser = rawBrowser.replace(/\bMobile\b/gi, '').trim() || 'Unknown';
	const rawOs = String(parsed.os?.name || '').trim() || 'Unknown';
	const deviceType = String(parsed.device?.type || '').toLowerCase();
	const lowerOs = rawOs.toLowerCase();
	const isMobile =
		deviceType === 'mobile' ||
		deviceType === 'tablet' ||
		lowerOs.includes('android') ||
		lowerOs.includes('ios');

	return {
		browserName: cleanBrowser,
		browserIcon: mapBrowserIcon(cleanBrowser.toLowerCase()),
		osName: rawOs,
		osIcon: mapOsIcon(lowerOs),
		isMobile
	};
}

/**
 * Parse a PocketBase analytics record into a privacy-safe client event row
 * (omitting raw IP and raw User-Agent strings).
 *
 * @param {Record<string, any>} record
 * @param {number} [index]
 */
export function parseAnalyticsEvent(record, index = 0) {
	const country = normalizeCountry(record?.utm_country);
	const ua = parseUserAgentSummary(record?.utm_userAgent);
	return {
		id: record?.id || `ev_${index}_${record?.created || ''}`,
		countryCode: country.countryCode,
		flagCode: country.flagCode,
		countryLabel: country.countryLabel,
		browserName: ua.browserName,
		browserIcon: ua.browserIcon,
		osName: ua.osName,
		osIcon: ua.osIcon,
		isMobile: ua.isMobile,
		created: record?.created || ''
	};
}

function buildTopList(countsMap, total, limit = 3) {
	const entries = Array.from(countsMap.values()).sort((a, b) => b.count - a.count);
	const maxCount = entries[0]?.count || 1;
	return entries.slice(0, limit).map((item) => ({
		...item,
		pct: total > 0 ? Math.round((item.count / total) * 100) : 0,
		barPct: Math.max(8, Math.round((item.count / maxCount) * 100))
	}));
}

/**
 * Compute aggregate top countries, browsers, OSes, and mobile share over parsed events.
 *
 * @param {Array<ReturnType<typeof parseAnalyticsEvent>>} events
 */
export function computeAnalyticsBreakdowns(events = []) {
	const total = events.length;
	if (total === 0) {
		return {
			sampleSize: 0,
			mobileSharePct: 0,
			topCountry: null,
			topBrowser: null,
			countries: [],
			browsers: [],
			os: []
		};
	}

	const countriesMap = new Map();
	const browsersMap = new Map();
	const osMap = new Map();
	let mobileCount = 0;

	for (const ev of events) {
		if (ev.isMobile) mobileCount += 1;

		const cKey = ev.countryCode || 'UNKNOWN';
		const cEntry = countriesMap.get(cKey) || {
			key: cKey,
			label: ev.countryLabel,
			flagCode: ev.flagCode,
			countryCode: ev.countryCode,
			count: 0
		};
		cEntry.count += 1;
		countriesMap.set(cKey, cEntry);

		const bKey = ev.browserName || 'Unknown';
		const bEntry = browsersMap.get(bKey) || {
			key: bKey,
			label: bKey,
			icon: ev.browserIcon,
			count: 0
		};
		bEntry.count += 1;
		browsersMap.set(bKey, bEntry);

		const oKey = ev.osName || 'Unknown';
		const oEntry = osMap.get(oKey) || {
			key: oKey,
			label: oKey,
			icon: ev.osIcon,
			count: 0
		};
		oEntry.count += 1;
		osMap.set(oKey, oEntry);
	}

	const countries = buildTopList(countriesMap, total, 3);
	const browsers = buildTopList(browsersMap, total, 3);
	const os = buildTopList(osMap, total, 3);

	return {
		sampleSize: total,
		mobileSharePct: Math.round((mobileCount / total) * 100),
		topCountry: countries[0] || null,
		topBrowser: browsers[0] || null,
		countries,
		browsers,
		os
	};
}
