/** Minimal runtime stand-ins for the `obsidian` module, for tests of the data layer. */
export function normalizePath(path: string): string {
	return path.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\/|\/$/g, '');
}
