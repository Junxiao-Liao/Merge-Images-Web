import { useMergerStore } from '../store';

export interface PwaUpdateSnapshot {
	supported: boolean;
	updateAvailable: boolean;
	updateActivating: boolean;
	reloadBlocked: boolean;
	serviceWorkerState: string;
}

const listeners = new Set<() => void>();
let registration: ServiceWorkerRegistration | null = null;
let started = false;
let activationRequested = false;
let activationWorker: ServiceWorker | null = null;
let userRequestedUpdate = false;
let hadControllerAtStartup = false;
let reloading = false;
let snapshot: PwaUpdateSnapshot = {
	supported: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
	updateAvailable: false,
	updateActivating: false,
	reloadBlocked: false,
	serviceWorkerState: import.meta.env.PROD ? 'unregistered' : 'development',
};

function notify() {
	for (const listener of listeners) listener();
}

function setSnapshot(patch: Partial<PwaUpdateSnapshot>) {
	snapshot = { ...snapshot, ...patch };
	notify();
}

function hasMergeSession() {
	const state = useMergerStore.getState();
	return state.status !== 'idle' || state.images.length > 0 || state.result !== null;
}

function reloadForUpdate() {
	if (reloading) return;
	reloading = true;
	window.location.reload();
}

function refreshServiceWorkerState() {
	if (!registration) return;
	const worker =
		registration.waiting ??
		registration.installing ??
		registration.active ??
		navigator.serviceWorker.controller;
	setSnapshot({ serviceWorkerState: worker?.state ?? 'uncontrolled' });
}

export function activatePwaUpdate(userInitiated: boolean): boolean {
	if (reloading) return true;
	if (snapshot.reloadBlocked) {
		reloadForUpdate();
		return true;
	}
	const waiting = registration?.waiting;
	if (!waiting) return false;
	if (userInitiated) userRequestedUpdate = true;
	if (userInitiated) {
		const reloadWhenActive = () => {
			if (waiting.state === 'activated') reloadForUpdate();
		};
		waiting.addEventListener('statechange', reloadWhenActive);
		reloadWhenActive();
	}
	if (!snapshot.updateActivating) {
		activationRequested = true;
		activationWorker = waiting;
		setSnapshot({ updateActivating: true });
		waiting.postMessage({ type: 'SKIP_WAITING' });
	}
	return true;
}

function markUpdateReady() {
	refreshServiceWorkerState();
	if (snapshot.reloadBlocked || snapshot.updateActivating) return;
	setSnapshot({ updateAvailable: true });
	if (!hasMergeSession()) activatePwaUpdate(false);
}

function watchWorker(worker: ServiceWorker) {
	worker.addEventListener('statechange', () => {
		refreshServiceWorkerState();
		if (worker.state === 'installed' && navigator.serviceWorker.controller) markUpdateReady();
		if (worker.state === 'redundant' && worker === activationWorker && snapshot.updateActivating) {
			activationRequested = false;
			activationWorker = null;
			userRequestedUpdate = false;
			setSnapshot({ updateActivating: false });
			if (registration?.waiting && navigator.serviceWorker.controller) markUpdateReady();
		}
	});
}

function watchRegistration(nextRegistration: ServiceWorkerRegistration) {
	if (nextRegistration.installing) watchWorker(nextRegistration.installing);
	if (nextRegistration.waiting && navigator.serviceWorker.controller) markUpdateReady();
	nextRegistration.addEventListener('updatefound', () => {
		refreshServiceWorkerState();
		if (nextRegistration.installing) watchWorker(nextRegistration.installing);
	});
}

async function checkForUpdates() {
	if (!registration) return;
	try {
		await registration.update();
		refreshServiceWorkerState();
	} catch {
		setSnapshot({ serviceWorkerState: 'update-check-failed' });
	}
}

function handleControllerChange() {
	refreshServiceWorkerState();
	const requested = activationRequested;
	activationRequested = false;
	activationWorker = null;
	const userRequested = userRequestedUpdate;
	userRequestedUpdate = false;
	if (!requested && !hadControllerAtStartup) {
		hadControllerAtStartup = true;
		return;
	}
	if (userRequested || !hasMergeSession()) {
		reloadForUpdate();
		return;
	}
	setSnapshot({ updateAvailable: false, updateActivating: false, reloadBlocked: true });
}

async function registerServiceWorker() {
	try {
		registration = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
		watchRegistration(registration);
		refreshServiceWorkerState();
		await navigator.serviceWorker.ready;
		refreshServiceWorkerState();
		await checkForUpdates();
	} catch {
		setSnapshot({ serviceWorkerState: 'registration-error' });
	}
}

export function startPwaUpdateFlow() {
	if (started || !import.meta.env.PROD) return;
	started = true;
	if (!('serviceWorker' in navigator)) {
		setSnapshot({ supported: false, serviceWorkerState: 'unsupported' });
		return;
	}
	setSnapshot({ supported: true, serviceWorkerState: 'registering' });
	hadControllerAtStartup = Boolean(navigator.serviceWorker.controller);
	navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
	useMergerStore.subscribe(() => {
		if ((snapshot.updateAvailable || snapshot.reloadBlocked) && !hasMergeSession()) {
			activatePwaUpdate(false);
		}
	});
	window.addEventListener('focus', () => {
		void checkForUpdates();
	});
	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState === 'visible') void checkForUpdates();
	});
	void registerServiceWorker();
}

export function subscribePwaUpdates(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function getPwaUpdateSnapshot() {
	return snapshot;
}
