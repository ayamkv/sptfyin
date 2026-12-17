import { describe, expect, it } from 'vitest';
import {
	computeAnalyticsBreakdowns,
	normalizeCountry,
	parseAnalyticsEvent,
	parseUserAgentSummary
} from './analytics-parser';

describe('analytics-parser', () => {
	it('normalizes valid ISO-2 country codes and resolves full names', () => {
		expect(normalizeCountry('vn')).toEqual({
			countryCode: 'VN',
			flagCode: 'vn',
			countryLabel: 'Vietnam'
		});
		expect(normalizeCountry('US')).toEqual({
			countryCode: 'US',
			flagCode: 'us',
			countryLabel: 'United States'
		});
	});

	it('handles invalid or missing country codes safely', () => {
		expect(normalizeCountry('??')).toEqual({
			countryCode: '',
			flagCode: 'un',
			countryLabel: 'Unknown'
		});
		expect(normalizeCountry(null)).toEqual({
			countryCode: '',
			flagCode: 'un',
			countryLabel: 'Unknown'
		});
	});

	it('parses desktop and mobile User-Agent strings into labels and icons', () => {
		const androidChrome = parseUserAgentSummary(
			'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Mobile Safari/537.36'
		);
		expect(androidChrome).toMatchObject({
			browserName: 'Chrome',
			browserIcon: 'logos:chrome',
			osName: 'Android',
			osIcon: 'simple-icons:android',
			isMobile: true
		});

		const desktopFirefox = parseUserAgentSummary(
			'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:138.0) Gecko/20100101 Firefox/138.0'
		);
		expect(desktopFirefox).toMatchObject({
			browserName: 'Firefox',
			browserIcon: 'logos:firefox',
			osName: 'Windows',
			osIcon: 'logos:microsoft-windows-icon',
			isMobile: false
		});
	});

	it('strips raw UA/IP fields when parsing analytics records and computes breakdowns', () => {
		const rawRecords = [
			{
				id: '1',
				utm_country: 'VN',
				utm_userAgent:
					'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/136.0.0.0 Mobile Safari/537.36',
				created: '2026-02-28T08:00:00.000Z',
				ip: '1.2.3.4'
			},
			{
				id: '2',
				utm_country: 'VN',
				utm_userAgent:
					'Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile Safari/604.1',
				created: '2026-02-28T08:10:00.000Z'
			},
			{
				id: '3',
				utm_country: 'US',
				utm_userAgent:
					'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/137.0.0.0 Safari/537.36',
				created: '2026-02-28T08:20:00.000Z'
			}
		];

		const parsed = rawRecords.map((rec, i) => parseAnalyticsEvent(rec, i));
		expect(parsed[0]).not.toHaveProperty('utm_userAgent');
		expect(parsed[0]).not.toHaveProperty('ip');

		const breakdowns = computeAnalyticsBreakdowns(parsed);
		expect(breakdowns.sampleSize).toBe(3);
		expect(breakdowns.mobileSharePct).toBe(67);
		expect(breakdowns.topCountry).toMatchObject({ countryCode: 'VN', count: 2, pct: 67 });
		expect(breakdowns.topBrowser).toMatchObject({ label: 'Chrome', count: 2, pct: 67 });
		expect(breakdowns.os[0]).toMatchObject({ count: 1 });
	});
});
