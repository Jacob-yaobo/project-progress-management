import type { App } from 'obsidian';

interface FakeFile {
	path: string;
	basename: string;
	parent: { path: string } | null;
}

interface Note {
	file: FakeFile;
	fm: Record<string, unknown>;
	body: string;
}

function makeFile(path: string): FakeFile {
	const slash = path.lastIndexOf('/');
	const name = path.slice(slash + 1);
	return { path, basename: name.replace(/\.md$/, ''), parent: slash >= 0 ? { path: path.slice(0, slash) } : null };
}

/**
 * An in-memory vault with just what TaskStore uses. Like the real metadata
 * cache, `getFileCache` lags behind writes: it shows a note's frontmatter as
 * of the last `settle()`. Renames do not update links, as with Obsidian's
 * "Automatically update internal links" turned off.
 */
export class FakeVault {
	notes = new Map<string, Note>();
	private cache = new Map<string, Record<string, unknown>>();
	folders = new Set<string>();

	add(path: string, fm: Record<string, unknown>, body = ''): this {
		this.notes.set(path, { file: makeFile(path), fm: { ...fm }, body });
		this.settle();
		return this;
	}

	/** Lets the metadata cache catch up with the notes. */
	settle(): void {
		this.cache = new Map([...this.notes].map(([p, n]) => [p, structuredClone(n.fm)]));
	}

	fm(path: string): Record<string, unknown> | undefined {
		return this.notes.get(path)?.fm;
	}

	paths(): string[] {
		return [...this.notes.keys()].sort();
	}

	private resolve(linktext: string): FakeFile | null {
		for (const n of this.notes.values()) {
			if (n.file.basename === linktext || n.file.path === `${linktext}.md`) return n.file;
		}
		return null;
	}

	app(): App {
		const notes = this.notes;
		const app = {
			vault: {
				getMarkdownFiles: () => [...notes.values()].map((n) => n.file),
				getFileByPath: (p: string) => notes.get(p)?.file ?? null,
				getAbstractFileByPath: (p: string) => notes.get(p)?.file ?? (this.folders.has(p) ? { path: p } : null),
				cachedRead: (f: FakeFile) => Promise.resolve(notes.get(f.path)?.body ?? ''),
				read: (f: FakeFile) => Promise.resolve(notes.get(f.path)?.body ?? ''),
				create: (p: string, content = '') => {
					if (notes.has(p)) return Promise.reject(new Error('exists'));
					// The frontmatter is kept apart here; what follows it is the body.
					const front = /^---\n([\s\S]*?)\n---\n?/.exec(content);
					const type = /^type:\s*(\S+)/m.exec(front?.[1] ?? '')?.[1] ?? 'task';
					notes.set(p, { file: makeFile(p), fm: { type }, body: front ? content.slice(front[0].length) : content });
					return Promise.resolve(notes.get(p)!.file);
				},
				process: (f: FakeFile, fn: (s: string) => string) => {
					const n = notes.get(f.path)!;
					n.body = fn(n.body);
					return Promise.resolve(n.body);
				},
				createFolder: (p: string) => {
					this.folders.add(p);
					return Promise.resolve();
				},
			},
			metadataCache: {
				getFileCache: (f: FakeFile) => {
					const fm = this.cache.get(f.path);
					return fm ? { frontmatter: fm } : null;
				},
				getFirstLinkpathDest: (link: string) => this.resolve(link),
				fileToLinktext: (f: FakeFile) => f.basename,
			},
			fileManager: {
				processFrontMatter: (f: FakeFile, fn: (fm: Record<string, unknown>) => void) => {
					fn(notes.get(f.path)!.fm);
					return Promise.resolve();
				},
				renameFile: (f: FakeFile, to: string) => {
					if (notes.has(to)) return Promise.reject(new Error(`exists: ${to}`));
					const n = notes.get(f.path)!;
					notes.delete(f.path);
					const cached = this.cache.get(f.path);
					this.cache.delete(f.path);
					Object.assign(n.file, makeFile(to));
					notes.set(to, n);
					if (cached) this.cache.set(to, cached);
					return Promise.resolve();
				},
				trashFile: (f: FakeFile) => {
					notes.delete(f.path);
					this.cache.delete(f.path);
					return Promise.resolve();
				},
			},
		};
		return app as unknown as App;
	}
}
