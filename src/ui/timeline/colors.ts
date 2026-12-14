/**
 * Colours on the timeline: each top-level task gets one colour, and its
 * branches get shades of it, so a project reads as one family.
 *
 * The palette is a set of categorical colours, used for bars and small marks
 * only; text and surfaces still come from Obsidian's theme variables.
 */
import type { TaskRecord } from '../../data/types';

/** Colours for top-level tasks in light themes, used in turn when a task has no `color`. */
export const PALETTE = ['#3d5a9e', '#2b8a85', '#c8643f', '#b8892a', '#7d58b0', '#4f8f4c', '#b8506f', '#4f86c0'] as const;

type Hsl = [number, number, number];

function toHsl(hex: string): Hsl {
	const r = parseInt(hex.slice(1, 3), 16) / 255;
	const g = parseInt(hex.slice(3, 5), 16) / 255;
	const b = parseInt(hex.slice(5, 7), 16) / 255;
	const max = Math.max(r, g, b);
	const min = Math.min(r, g, b);
	const l = (max + min) / 2;
	if (max === min) return [0, 0, l];
	const d = max - min;
	const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
	const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
	return [h * 60, s, l];
}

function toHex([h, s, l]: Hsl): string {
	const hue = (((h % 360) + 360) % 360) / 360;
	const channel = (p: number, q: number, t: number) => {
		if (t < 0) t += 1;
		if (t > 1) t -= 1;
		if (t < 1 / 6) return p + (q - p) * 6 * t;
		if (t < 1 / 2) return q;
		if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
		return p;
	};
	let rgb: number[];
	if (s === 0) rgb = [l, l, l];
	else {
		const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
		const p = 2 * l - q;
		rgb = [channel(p, q, hue + 1 / 3), channel(p, q, hue), channel(p, q, hue - 1 / 3)];
	}
	return '#' + rgb.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The same colour adjusted for a dark theme: lighter, so it stands out on a dark background. */
export function forTheme(hex: string, dark: boolean): string {
	if (!dark) return hex;
	const [h, s, l] = toHsl(hex);
	return toHex([h, s * 0.95, Math.min(0.72, l + 0.14)]);
}

/**
 * Colour of a branch: same hue family as its top-level task. Each level down
 * is lighter (darker in a dark theme), and siblings fan out a little in hue
 * so they can be told apart.
 */
export function branchShade(base: string, depth: number, index: number, siblings: number, dark: boolean): string {
	if (depth === 0) return base;
	const [h, s, l] = toHsl(base);
	const dl = dark ? -0.07 * depth : 0.09 * depth;
	const dh = (index - (siblings - 1) / 2) * 16;
	return toHex([h + dh, Math.max(0.25, s - 0.06 * depth), clamp(l + dl, 0.28, 0.82)]);
}

/**
 * Colour per task path. Top-level tasks use their `color`, or a palette
 * colour picked by note path, so it does not change when tasks are sorted,
 * filtered or re-prioritised; branches are shaded from their root.
 */
export function taskColors(records: TaskRecord[], dark: boolean): Map<string, string> {
	const byParent = new Map<string, TaskRecord[]>();
	const paths = new Set(records.map((r) => r.task.path));
	const roots: TaskRecord[] = [];
	for (const r of records) {
		const parent = r.task.parent;
		if (parent && paths.has(parent)) {
			const list = byParent.get(parent) ?? [];
			list.push(r);
			byParent.set(parent, list);
		} else roots.push(r);
	}
	const colors = new Map<string, string>();
	const seen = new Set<string>();
	const walk = (path: string, base: string, depth: number) => {
		const kids = byParent.get(path) ?? [];
		kids.forEach((k, i) => {
			if (seen.has(k.task.path)) return;
			seen.add(k.task.path);
			colors.set(k.task.path, branchShade(base, depth + 1, i, kids.length, dark));
			walk(k.task.path, base, depth + 1);
		});
	};
	roots.sort((a, b) => a.task.path.localeCompare(b.task.path));
	roots.forEach((r, i) => {
		const base = forTheme(r.task.color ?? PALETTE[i % PALETTE.length]!, dark);
		colors.set(r.task.path, base);
		seen.add(r.task.path);
		walk(r.task.path, base, 0);
	});
	return colors;
}
