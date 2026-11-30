export type DeviceClass = 'mobile' | 'desktop';

export function detectDeviceClass(): DeviceClass {
	if (typeof window === 'undefined') return 'desktop';

	const viewport = Math.min(window.innerWidth, window.innerHeight);
	const hasTouchPoints = navigator.maxTouchPoints > 0;
	const isMobileViewport = viewport < 900;

	if (isMobileViewport && hasTouchPoints) {
		return 'mobile';
	}

	return 'desktop';
}
