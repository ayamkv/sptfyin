import { describe, expect, it } from 'vitest';
import { sanitizeCustomSlug, formatNumber } from '../utils.js';

describe('sanitizeCustomSlug', () => {
	it('returns empty string for falsy values', () => {
		expect(sanitizeCustomSlug('')).toBe('');
		expect(sanitizeCustomSlug(null)).toBe('');
		expect(sanitizeCustomSlug(undefined)).toBe('');
	});

	it('lowercases and replaces invalid characters with hyphens', () => {
		expect(sanitizeCustomSlug('My Cool Playlist!')).toBe('my-cool-playlist');
		expect(sanitizeCustomSlug('Track_01/Test')).toBe('track_01-test');
	});

	it('collapses consecutive hyphens and underscores and strips leading/trailing separators', () => {
		expect(sanitizeCustomSlug('---my__slug---')).toBe('my-slug');
		expect(sanitizeCustomSlug('__hello--world__')).toBe('hello-world');
	});

	it('preserves valid alphanumeric slugs', () => {
		expect(sanitizeCustomSlug('lofi-beats_2026')).toBe('lofi-beats_2026');
	});
});

describe('formatNumber', () => {
	it('formats compact counts', () => {
		expect(formatNumber(0)).toBe('counting');
		expect(formatNumber(950)).toBe('950');
		expect(formatNumber(1500)).toBe('1.5k');
		expect(formatNumber(2000000)).toBe('2m');
	});
});
