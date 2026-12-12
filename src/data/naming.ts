/** Characters that Obsidian does not allow in file names or that break links. */
const FORBIDDEN = /[/\\:*?"<>|#^[\]]/g;

/** Turns a task title into a safe note name: forbidden characters become `-`. */
export function sanitizeTitle(title: string): string {
	return title.replace(FORBIDDEN, '-').replace(/\s+/g, ' ').trim().replace(/^\.+/, '');
}

/** Extracts the link target from a frontmatter link such as `"[[Name|Alias]]"` or `[[Name#Heading]]`. */
export function parseLinkTarget(value: unknown): string | undefined {
	if (typeof value !== 'string') return undefined;
	const match = /^\s*\[\[([^\]|#]+)(?:[#|][^\]]*)?\]\]\s*$/.exec(value);
	const target = match?.[1]?.trim() ?? value.trim();
	return target || undefined;
}
