import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockEnv = vi.hoisted(() => ({}));

vi.mock('$env/dynamic/public', () => ({
	env: mockEnv
}));

import { getNextMaintenanceTransitionMs, isMaintenanceActive } from '../maintenance.js';

describe('maintenance transition scheduling', () => {
	beforeEach(() => {
		for (const key of Object.keys(mockEnv)) {
			delete mockEnv[key];
		}
	});

	it('returns null when no maintenance window is scheduled', () => {
		expect(getNextMaintenanceTransitionMs(Date.parse('2026-12-10T00:00:00Z'))).toBeNull();
	});

	it('returns null when maintenance mode is forced on or off', () => {
		mockEnv.PUBLIC_MAINTENANCE_MODE = 'true';
		mockEnv.PUBLIC_MAINTENANCE_SCHEDULED = '2026-12-10T01:00:00Z';
		expect(getNextMaintenanceTransitionMs(Date.parse('2026-12-10T00:00:00Z'))).toBeNull();

		mockEnv.PUBLIC_MAINTENANCE_MODE = 'off';
		expect(getNextMaintenanceTransitionMs(Date.parse('2026-12-10T00:00:00Z'))).toBeNull();
	});

	it('returns ms until start when before window, ms until end during window, and null after', () => {
		mockEnv.PUBLIC_MAINTENANCE_SCHEDULED = '2026-12-10T01:00:00Z';
		mockEnv.PUBLIC_MAINTENANCE_END = '2026-12-10T02:00:00Z';

		const before = Date.parse('2026-12-10T00:30:00Z');
		expect(isMaintenanceActive(before)).toBe(false);
		expect(getNextMaintenanceTransitionMs(before)).toBe(30 * 60 * 1000);

		const during = Date.parse('2026-12-10T01:15:00Z');
		expect(isMaintenanceActive(during)).toBe(true);
		expect(getNextMaintenanceTransitionMs(during)).toBe(45 * 60 * 1000);

		const after = Date.parse('2026-12-10T02:00:00Z');
		expect(isMaintenanceActive(after)).toBe(false);
		expect(getNextMaintenanceTransitionMs(after)).toBeNull();
	});
});
