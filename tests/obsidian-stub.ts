/** Minimal runtime stand-ins for the `obsidian` module, for tests of the data layer. */
export function normalizePath(path: string): string {
	return path.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\/|\/$/g, '');
}

/** Stands in for Obsidian's icon helper: an empty svg tagged with the icon name. */
export function setIcon(parent: HTMLElement, iconId: string): void {
	parent.replaceChildren();
	const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	svg.setAttribute('class', `svg-icon lucide-${iconId}`);
	parent.appendChild(svg);
}
