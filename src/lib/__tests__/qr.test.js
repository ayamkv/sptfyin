import { describe, expect, it } from 'vitest';
import { encodeQrMatrix, generateQrDataUrl, generateQrSvg } from '../qr.js';

describe('QR code generator', () => {
	it('encodes short sptfy.in URLs into valid QR matrices with finder patterns', () => {
		const qr = encodeQrMatrix('https://sptfy.in/abcd');
		expect(qr.version).toBe(2);
		expect(qr.size).toBe(25);

		// Top-left 7x7 finder pattern outer border + center
		for (let i = 0; i < 7; i++) {
			expect(qr.modules[0][i]).toBe(1);
			expect(qr.modules[6][i]).toBe(1);
			expect(qr.modules[i][0]).toBe(1);
			expect(qr.modules[i][6]).toBe(1);
		}
		expect(qr.modules[3][3]).toBe(1);
		// Dark module at (size - 8, 8)
		expect(qr.modules[qr.size - 8][8]).toBe(1);
	});

	it('scales up to higher versions cleanly for longer custom slugs (including V7+ version info)', () => {
		const longUrl = `https://playlist.sptfy.in/${'a'.repeat(100)}`;
		const qr = encodeQrMatrix(longUrl);
		expect(qr.version).toBeGreaterThanOrEqual(7);
		expect(qr.size).toBe(qr.version * 4 + 17);
	});

	it('produces deterministic SVG markup and data URLs', () => {
		const svg = generateQrSvg('https://sptfy.in/test');
		expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
		expect(svg).toContain('viewBox="0 0 33 33"');
		expect(svg).toContain('<path fill="#000000"');

		const dataUrl = generateQrDataUrl('https://sptfy.in/test');
		expect(dataUrl.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
		expect(generateQrDataUrl('')).toBe('');
	});
});
