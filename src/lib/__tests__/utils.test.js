import { describe, expect, it } from 'vitest';
import { findUrl, sanitizeCustomSlug, formatNumber } from '../utils.js';

describe('findUrl', () => {
	it('returns null for empty or non-Spotify input', () => {
		expect(findUrl('')).toBeNull();
		expect(findUrl(null)).toBeNull();
		expect(findUrl('https://example.com/track/123')).toBeNull();
	});

	it('extracts standard and localized Spotify URLs', () => {
		expect(findUrl('https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT?si=abc123')).toBe(
			'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT?si=abc123'
		);
		expect(findUrl('Check this out https://open.spotify.com/intl-id/album/12345?si=xyz!')).toBe(
			'https://open.spotify.com/intl-id/album/12345?si=xyz'
		);
	});

	it('deduplicates pasted-twice URLs with or without query strings and whitespace', () => {
		const track = 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT?si=abc123';
		expect(findUrl(`${track}${track}`)).toBe(track);
		expect(findUrl(`${track} ${track}`)).toBe(track);
		expect(
			findUrl('https://open.spotify.com/playlist/abc123https://open.spotify.com/playlist/abc123')
		).toBe('https://open.spotify.com/playlist/abc123');
	});

	it('extracts spotify.link and spotify.app.link short URLs without duplicating', () => {
		expect(findUrl('https://spotify.link/abc123https://spotify.link/abc123')).toBe(
			'https://spotify.link/abc123'
		);
		expect(findUrl('Listen: https://spotify.app.link/xyz789.')).toBe(
			'https://spotify.app.link/xyz789'
		);
	});
});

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
