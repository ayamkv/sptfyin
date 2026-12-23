import { describe, expect, it } from 'vitest';
import { resolvePocketBaseUrl } from './pocketbase-url';

describe('resolvePocketBaseUrl', () => {
	it('uses the current production host when no URL is configured', () => {
		expect(resolvePocketBaseUrl()).toBe('https://pb.sptfy.in');
	});

	it('repairs the retired production host', () => {
		expect(resolvePocketBaseUrl('https://pbbase.sptfy.in/')).toBe('https://pb.sptfy.in');
	});

	it('preserves local and custom hosts', () => {
		expect(resolvePocketBaseUrl('http://127.0.0.1:8090/')).toBe('http://127.0.0.1:8090');
		expect(resolvePocketBaseUrl('https://pb.example.test')).toBe('https://pb.example.test');
	});
});
