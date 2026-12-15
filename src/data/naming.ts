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

/**
 * Note name for a task: a branch is named after its direct parent's title and
 * its own (`实验A-数据收集`), so branches with the same title under different
 * parents don't collide. A top-level task is named by its title alone.
 */
export function taskNoteName(title: string, parentTitle?: string): string {
	const own = sanitizeTitle(title);
	const parent = parentTitle ? sanitizeTitle(parentTitle) : '';
	return parent ? `${parent}-${own}` : own;
}

/** Whether `basename` is `name` or `name` with a sequence number (`name 2`). */
export function isNameOrNumbered(basename: string, name: string): boolean {
	if (basename === name) return true;
	if (!basename.startsWith(name + ' ')) return false;
	return /^\d+$/.test(basename.slice(name.length + 1));
}

/** Reads the `title` property; blank or non-text counts as none. */
export function parseTitle(value: unknown): string | undefined {
	if (typeof value !== 'string' && typeof value !== 'number') return undefined;
	const title = String(value).replace(/\s+/g, ' ').trim();
	return title || undefined;
}
