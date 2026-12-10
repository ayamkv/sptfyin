// Pure-JS ISO/IEC 18004 QR Code SVG generator (Byte mode, Error Correction Level M, Versions 1-10).
// Keeps short URLs local without leaking them to third-party QR services.

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);

(() => {
	let x = 1;
	for (let i = 0; i < 255; i++) {
		GF_EXP[i] = x;
		GF_LOG[x] = i;
		x <<= 1;
		if (x & 0x100) x ^= 0x11d;
	}
	for (let i = 255; i < 512; i++) {
		GF_EXP[i] = GF_EXP[i - 255];
	}
})();

function gfMul(a, b) {
	if (a === 0 || b === 0) return 0;
	return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
	let poly = [1];
	for (let i = 0; i < degree; i++) {
		const next = new Array(poly.length + 1).fill(0);
		for (let j = 0; j < poly.length; j++) {
			next[j] ^= poly[j];
			next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
		}
		poly = next;
	}
	return poly;
}

function rsComputeEc(data, ecCount) {
	const gen = rsGeneratorPoly(ecCount);
	const res = new Uint8Array(ecCount);
	for (let i = 0; i < data.length; i++) {
		const factor = data[i] ^ res[0];
		res.copyWithin(0, 1);
		res[ecCount - 1] = 0;
		if (factor !== 0) {
			for (let j = 0; j < ecCount; j++) {
				res[j] ^= gfMul(gen[j + 1], factor);
			}
		}
	}
	return res;
}

// EC Level M specifications for Versions 1-10
// blocks: array of [groupCount, dataCodewords, ecCodewords]
const VERSION_SPECS = [
	null,
	{ version: 1, totalData: 16, blocks: [[1, 16, 10]], alignment: [] },
	{ version: 2, totalData: 28, blocks: [[1, 28, 16]], alignment: [6, 18] },
	{ version: 3, totalData: 44, blocks: [[1, 44, 26]], alignment: [6, 22] },
	{ version: 4, totalData: 64, blocks: [[2, 32, 18]], alignment: [6, 26] },
	{ version: 5, totalData: 86, blocks: [[2, 43, 24]], alignment: [6, 30] },
	{ version: 6, totalData: 108, blocks: [[4, 27, 16]], alignment: [6, 34] },
	{ version: 7, totalData: 124, blocks: [[4, 31, 18]], alignment: [6, 22, 38] },
	{
		version: 8,
		totalData: 154,
		blocks: [
			[2, 38, 22],
			[2, 39, 22]
		],
		alignment: [6, 24, 42]
	},
	{
		version: 9,
		totalData: 182,
		blocks: [
			[3, 36, 22],
			[2, 37, 22]
		],
		alignment: [6, 26, 46]
	},
	{
		version: 10,
		totalData: 216,
		blocks: [
			[4, 43, 26],
			[1, 44, 26]
		],
		alignment: [6, 28, 50]
	}
];

function selectVersion(byteLength) {
	for (let v = 1; v < VERSION_SPECS.length; v++) {
		const spec = VERSION_SPECS[v];
		const countBits = v <= 9 ? 8 : 16;
		const requiredBits = 4 + countBits + byteLength * 8;
		if (requiredBits <= spec.totalData * 8) {
			return spec;
		}
	}
	throw new Error('QR payload exceeds supported length (max 213 bytes).');
}

function encodeDataCodewords(bytes, spec) {
	const bits = [];
	const pushBits = (val, length) => {
		for (let i = length - 1; i >= 0; i--) {
			bits.push((val >>> i) & 1);
		}
	};

	// Byte mode indicator (0100)
	pushBits(0b0100, 4);
	// Character count indicator
	pushBits(bytes.length, spec.version <= 9 ? 8 : 16);
	for (const b of bytes) {
		pushBits(b, 8);
	}

	const capacityBits = spec.totalData * 8;
	const terminatorLen = Math.min(4, capacityBits - bits.length);
	pushBits(0, terminatorLen);

	while (bits.length % 8 !== 0) {
		bits.push(0);
	}

	const codewords = [];
	for (let i = 0; i < bits.length; i += 8) {
		let byte = 0;
		for (let j = 0; j < 8; j++) {
			byte = (byte << 1) | bits[i + j];
		}
		codewords.push(byte);
	}

	const padBytes = [0xec, 0x11];
	let padIdx = 0;
	while (codewords.length < spec.totalData) {
		codewords.push(padBytes[padIdx % 2]);
		padIdx++;
	}

	return codewords;
}

function buildFinalCodewords(dataCodewords, spec) {
	const dataBlocks = [];
	const ecBlocks = [];
	let offset = 0;

	for (const [count, dataLen, ecLen] of spec.blocks) {
		for (let i = 0; i < count; i++) {
			const slice = dataCodewords.slice(offset, offset + dataLen);
			offset += dataLen;
			dataBlocks.push(slice);
			ecBlocks.push(rsComputeEc(slice, ecLen));
		}
	}

	const result = [];
	const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
	for (let i = 0; i < maxDataLen; i++) {
		for (const block of dataBlocks) {
			if (i < block.length) result.push(block[i]);
		}
	}

	const maxEcLen = Math.max(...ecBlocks.map((b) => b.length));
	for (let i = 0; i < maxEcLen; i++) {
		for (const block of ecBlocks) {
			if (i < block.length) result.push(block[i]);
		}
	}

	return result;
}

function computeFormatBits(maskPattern) {
	// EC Level M = 00
	const data = (0b00 << 3) | (maskPattern & 0x7);
	let rem = data << 10;
	for (let i = 14; i >= 10; i--) {
		if (rem & (1 << i)) {
			rem ^= 0x537 << (i - 10);
		}
	}
	return ((data << 10) | rem) ^ 0x5412;
}

function computeVersionBits(version) {
	let rem = version << 12;
	for (let i = 17; i >= 12; i--) {
		if (rem & (1 << i)) {
			rem ^= 0x1f25 << (i - 12);
		}
	}
	return (version << 12) | rem;
}

function createBaseMatrix(spec) {
	const size = spec.version * 4 + 17;
	const modules = Array.from({ length: size }, () => new Uint8Array(size));
	const isFunction = Array.from({ length: size }, () => new Uint8Array(size));

	const setFunc = (r, c, dark) => {
		if (r < 0 || c < 0 || r >= size || c >= size) return;
		modules[r][c] = dark ? 1 : 0;
		isFunction[r][c] = 1;
	};

	const drawFinder = (row, col) => {
		for (let dr = -1; dr <= 7; dr++) {
			for (let dc = -1; dc <= 7; dc++) {
				const r = row + dr;
				const c = col + dc;
				if (r < 0 || c < 0 || r >= size || c >= size) continue;
				const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
				const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
				const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
				setFunc(r, c, inOuter && (onBorder || inCenter));
			}
		}
	};

	drawFinder(0, 0);
	drawFinder(0, size - 7);
	drawFinder(size - 7, 0);

	// Timing patterns
	for (let i = 8; i < size - 8; i++) {
		setFunc(6, i, i % 2 === 0);
		setFunc(i, 6, i % 2 === 0);
	}

	// Alignment patterns
	const centers = spec.alignment;
	for (let i = 0; i < centers.length; i++) {
		for (let j = 0; j < centers.length; j++) {
			const r = centers[i];
			const c = centers[j];
			const overlapsFinder =
				(i === 0 && j === 0) ||
				(i === 0 && j === centers.length - 1) ||
				(i === centers.length - 1 && j === 0);
			if (overlapsFinder) continue;

			for (let dr = -2; dr <= 2; dr++) {
				for (let dc = -2; dc <= 2; dc++) {
					const dist = Math.max(Math.abs(dr), Math.abs(dc));
					setFunc(r + dr, c + dc, dist !== 1);
				}
			}
		}
	}

	// Reserve format info areas and dark module
	for (let i = 0; i <= 8; i++) {
		if (i !== 6) {
			setFunc(8, i, false);
			setFunc(i, 8, false);
		}
	}
	for (let i = 0; i < 8; i++) {
		setFunc(8, size - 1 - i, false);
		setFunc(size - 1 - i, 8, false);
	}
	setFunc(size - 8, 8, true);

	// Version information for V7+
	if (spec.version >= 7) {
		const vBits = computeVersionBits(spec.version);
		for (let i = 0; i < 18; i++) {
			const dark = ((vBits >>> i) & 1) === 1;
			const a = size - 11 + (i % 3);
			const b = Math.floor(i / 3);
			setFunc(a, b, dark);
			setFunc(b, a, dark);
		}
	}

	return { size, modules, isFunction };
}

function drawFormatInfo(modules, size, maskPattern) {
	const bits = computeFormatBits(maskPattern);
	// Bit 14 is MSB, bit 0 is LSB
	for (let i = 0; i <= 5; i++) {
		modules[8][i] = (bits >>> (14 - i)) & 1;
	}
	modules[8][7] = (bits >>> 8) & 1;
	modules[8][8] = (bits >>> 7) & 1;
	modules[7][8] = (bits >>> 6) & 1;
	for (let i = 0; i <= 5; i++) {
		modules[5 - i][8] = (bits >>> (5 - i)) & 1;
	}

	for (let i = 0; i < 7; i++) {
		modules[size - 1 - i][8] = (bits >>> (14 - i)) & 1;
	}
	for (let i = 0; i < 8; i++) {
		modules[8][size - 8 + i] = (bits >>> (7 - i)) & 1;
	}
}

function placeCodewords(modules, isFunction, size, codewords) {
	let bitIdx = 0;
	const totalBits = codewords.length * 8;
	let upward = true;

	for (let col = size - 1; col >= 1; col -= 2) {
		if (col === 6) col--;
		for (let step = 0; step < size; step++) {
			const row = upward ? size - 1 - step : step;
			for (let dc = 0; dc < 2; dc++) {
				const c = col - dc;
				if (isFunction[row][c]) continue;
				let dark = 0;
				if (bitIdx < totalBits) {
					const byte = codewords[bitIdx >>> 3];
					dark = (byte >>> (7 - (bitIdx & 7))) & 1;
					bitIdx++;
				}
				modules[row][c] = dark;
			}
		}
		upward = !upward;
	}
}

function shouldFlip(mask, r, c) {
	switch (mask) {
		case 0:
			return (r + c) % 2 === 0;
		case 1:
			return r % 2 === 0;
		case 2:
			return c % 3 === 0;
		case 3:
			return (r + c) % 3 === 0;
		case 4:
			return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
		case 5:
			return ((r * c) % 2) + ((r * c) % 3) === 0;
		case 6:
			return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
		case 7:
			return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
		default:
			return false;
	}
}

function computePenalty(modules, size) {
	let penalty = 0;

	// Rule 1: adjacent modules in row/column
	for (let r = 0; r < size; r++) {
		let rowRun = 1;
		let colRun = 1;
		for (let c = 1; c < size; c++) {
			if (modules[r][c] === modules[r][c - 1]) {
				rowRun++;
				if (rowRun === 5) penalty += 3;
				else if (rowRun > 5) penalty += 1;
			} else {
				rowRun = 1;
			}

			if (modules[c][r] === modules[c - 1][r]) {
				colRun++;
				if (colRun === 5) penalty += 3;
				else if (colRun > 5) penalty += 1;
			} else {
				colRun = 1;
			}
		}
	}

	// Rule 2: 2x2 blocks of same color
	for (let r = 0; r < size - 1; r++) {
		for (let c = 0; c < size - 1; c++) {
			const v = modules[r][c];
			if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
				penalty += 3;
			}
		}
	}

	// Rule 3: finder-like patterns in rows/cols
	const p1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
	const p2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
	for (let r = 0; r < size; r++) {
		for (let c = 0; c <= size - 11; c++) {
			let mRow1 = true;
			let mRow2 = true;
			let mCol1 = true;
			let mCol2 = true;
			for (let k = 0; k < 11; k++) {
				if (modules[r][c + k] !== p1[k]) mRow1 = false;
				if (modules[r][c + k] !== p2[k]) mRow2 = false;
				if (modules[c + k][r] !== p1[k]) mCol1 = false;
				if (modules[c + k][r] !== p2[k]) mCol2 = false;
			}
			if (mRow1 || mRow2) penalty += 40;
			if (mCol1 || mCol2) penalty += 40;
		}
	}

	// Rule 4: dark module balance
	let dark = 0;
	for (let r = 0; r < size; r++) {
		for (let c = 0; c < size; c++) {
			dark += modules[r][c];
		}
	}
	const ratio = (dark * 100) / (size * size);
	const deviation = Math.floor(Math.abs(ratio - 50) / 5);
	penalty += deviation * 10;

	return penalty;
}

/**
 * Encode text into a QR boolean matrix (0 = light, 1 = dark).
 * @param {string} text
 * @returns {{ size: number, version: number, modules: Uint8Array[] }}
 */
export function encodeQrMatrix(text) {
	const bytes = new TextEncoder().encode(String(text || ''));
	const spec = selectVersion(bytes.length);
	const dataCodewords = encodeDataCodewords(bytes, spec);
	const finalCodewords = buildFinalCodewords(dataCodewords, spec);
	const { size, modules, isFunction } = createBaseMatrix(spec);
	placeCodewords(modules, isFunction, size, finalCodewords);

	let bestMask = 0;
	let bestPenalty = Infinity;
	let bestModules = null;

	for (let mask = 0; mask < 8; mask++) {
		const candidate = modules.map((row) => new Uint8Array(row));
		for (let r = 0; r < size; r++) {
			for (let c = 0; c < size; c++) {
				if (!isFunction[r][c] && shouldFlip(mask, r, c)) {
					candidate[r][c] ^= 1;
				}
			}
		}
		drawFormatInfo(candidate, size, mask);
		const penalty = computePenalty(candidate, size);
		if (penalty < bestPenalty) {
			bestPenalty = penalty;
			bestMask = mask;
			bestModules = candidate;
		}
	}

	return {
		size,
		version: spec.version,
		mask: bestMask,
		modules: bestModules
	};
}

/**
 * Generate a crisp standalone SVG string for a QR code.
 * @param {string} text
 * @param {{ margin?: number, dark?: string, light?: string }} [options]
 */
export function generateQrSvg(text, { margin = 4, dark = '#000000', light = '#ffffff' } = {}) {
	const { size, modules } = encodeQrMatrix(text);
	const total = size + margin * 2;
	const parts = [];

	for (let r = 0; r < size; r++) {
		let c = 0;
		while (c < size) {
			if (modules[r][c]) {
				const start = c;
				while (c < size && modules[r][c]) c++;
				const len = c - start;
				parts.push(`M${start + margin} ${r + margin}h${len}v1h-${len}z`);
			} else {
				c++;
			}
		}
	}

	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="${light}"/><path fill="${dark}" d="${parts.join('')}"/></svg>`;
}

/**
 * Generate an SVG data URL for direct use in `<img src={...} />`.
 * @param {string} text
 * @param {{ margin?: number, dark?: string, light?: string }} [options]
 */
export function generateQrDataUrl(text, options) {
	if (!text) return '';
	try {
		const svg = generateQrSvg(text, options);
		return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
	} catch {
		return '';
	}
}

/**
 * Render an SVG data URL onto an offscreen canvas and trigger a PNG download.
 * Falls back to direct SVG download if canvas rendering is unavailable.
 */
export async function downloadQrImage(svgDataUrl, filenameBase, pixelSize = 700) {
	if (!svgDataUrl) throw new Error('No QR image available');

	try {
		const img = new Image();
		const loaded = new Promise((resolve, reject) => {
			img.onload = resolve;
			img.onerror = reject;
		});
		img.src = svgDataUrl;
		await loaded;

		const canvas = document.createElement('canvas');
		canvas.width = pixelSize;
		canvas.height = pixelSize;
		const ctx = canvas.getContext('2d');
		if (!ctx) throw new Error('Canvas 2D context unavailable');

		ctx.imageSmoothingEnabled = false;
		ctx.fillStyle = '#ffffff';
		ctx.fillRect(0, 0, pixelSize, pixelSize);
		ctx.drawImage(img, 0, 0, pixelSize, pixelSize);

		const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
		if (!blob) throw new Error('PNG encoding failed');

		const objectUrl = URL.createObjectURL(blob);
		const anchor = document.createElement('a');
		anchor.href = objectUrl;
		anchor.setAttribute('download', `${filenameBase}.png`);
		anchor.click();
		anchor.remove();
		URL.revokeObjectURL(objectUrl);
	} catch {
		const anchor = document.createElement('a');
		anchor.href = svgDataUrl;
		anchor.setAttribute('download', `${filenameBase}.svg`);
		anchor.click();
		anchor.remove();
	}
}
