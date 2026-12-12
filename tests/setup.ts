// jsdom has no ResizeObserver, which Svelte's bind:clientWidth uses.
// This stub records observers so a test can fire them after changing sizes.
type Callback = (entries: unknown[], observer: unknown) => void;
export const resizeObservers = new Set<{ callback: Callback; targets: Element[] }>();

class ResizeObserverStub {
	private entry: { callback: Callback; targets: Element[] };
	constructor(callback: Callback) {
		this.entry = { callback, targets: [] };
		resizeObservers.add(this.entry);
	}
	observe(target: Element) {
		this.entry.targets.push(target);
	}
	unobserve(target: Element) {
		this.entry.targets = this.entry.targets.filter((t) => t !== target);
	}
	disconnect() {
		resizeObservers.delete(this.entry);
	}
}

/** Calls every observer with an entry for each element it watches. */
export function fireResize(): void {
	for (const { callback, targets } of resizeObservers) {
		callback(
			targets.map((target) => ({ target, contentRect: target.getBoundingClientRect() })),
			undefined,
		);
	}
}

if (typeof globalThis.ResizeObserver === 'undefined') {
	globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
}
