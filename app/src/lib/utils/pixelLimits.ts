import type { DeviceClass } from './deviceClass';

interface NavigatorWithMemory extends Navigator {
	deviceMemory?: number;
}

export function computeMaxOutPixels(deviceClass: DeviceClass): number | undefined {
	if (deviceClass === 'desktop') {
		return 100_000_000;
	}

	const nav = navigator as NavigatorWithMemory;
	const memory = nav.deviceMemory;

	if (memory === undefined) {
		return 12_000_000;
	}

	if (memory <= 2) return 8_000_000;
	if (memory <= 4) return 12_000_000;
	return 16_000_000;
}
