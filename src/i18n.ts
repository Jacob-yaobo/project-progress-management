/**
 * Interface text in Chinese and English. By default the plugin follows
 * Obsidian's own language setting (Chinese for zh*, English for everything
 * else); the user can also pick a language in the settings or on the toolbar.
 *
 * Only what the user reads is translated. Values stored in notes (statuses,
 * priorities, the `## 进度记录` heading) stay as defined in docs/data-format.md,
 * so a vault works the same whatever language each person uses.
 */
import type { Priority, TaskStatus } from './data/types';

export type Lang = 'zh' | 'en';

/** The user's choice: follow Obsidian, or a fixed language. */
export type LanguagePref = 'auto' | Lang;

let current: Lang = 'zh';
const listeners = new Set<(lang: Lang) => void>();

export function setLanguage(lang: Lang): void {
	if (lang === current) return;
	current = lang;
	listeners.forEach((fn) => fn(lang));
}

/** Calls `fn` whenever the language changes; returns an unsubscribe function. */
export function onLanguageChange(fn: (lang: Lang) => void): () => void {
	listeners.add(fn);
	return () => listeners.delete(fn);
}

export function getLang(): Lang {
	return current;
}

/** Maps an Obsidian language code (e.g. `zh`, `zh-TW`, `en`, `de`) to ours. */
export function langFromCode(code: string | null | undefined): Lang {
	return code && code.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

/** The language to show for a saved preference, given Obsidian's language code. */
export function resolveLanguage(pref: LanguagePref | undefined, obsidianCode: string | null | undefined): Lang {
	return pref === 'zh' || pref === 'en' ? pref : langFromCode(obsidianCode);
}

const zh = {
	viewTitle: '项目管理',
	openTimeline: '打开项目时间线',
	title: '项目管理',
	todayCount: '今天 {date} · {n} 个任务',
	zoom: '缩放',
	zoomDay: '按日',
	zoomWeek: '按周',
	zoomMonth: '按月',
	project: '项目',
	all: '全部',
	topLevelTasks: '一级任务',
	projectTags: '项目标签',
	hideFinished: '隐藏已完成',
	jumpToday: '跳到今天',
	newTask: '＋ 新建任务',
	emptyTitle: '还没有任务笔记。',
	emptyBefore: '点右上角的“＋ 新建任务”开始。也可以在插件设置里指定的任务文件夹中手动新建笔记，属性里写上',
	emptyAfter: '。格式见插件仓库的 docs/data-format.md。',
	dialogNewTask: '新建任务',
	dialogAddBranch: '添加分支',
	dialogEditTask: '编辑任务',
	dialogDeleteTask: '删除任务',
	deleteWithBranches: '“{title}”下面有 {n} 个分支。要把它们一起移到回收站，还是只删这一个任务？只删这一个时，分支会保留并显示“父任务找不到”。之后都可以从回收站恢复。',
	deleteOne: '把“{title}”这条笔记移到回收站？之后可以从回收站恢复。',
	deleteAll: '连分支一起删（{n} 条笔记）',
	deleteOnlyThis: '只删这一个',
	delete: '删除',
	dialogEditEntry: '修改进度记录',
	dialogDeleteEntry: '删除进度记录',
	deleteEntry: '删除这条记录？',
	save: '保存',
	cancel: '取消',
	edit: '编辑',
	addBranch: '＋ 添加分支',
	openNote: '打开笔记',
	// timeline
	tasksColumn: '任务',
	today: '今天',
	todayTag: '今天 {md}',
	branches: '{n} 个分支',
	updatedOn: '{date}更新',
	startedOn: '{date} 开始',
	doneOn: '{date} 完成',
	dueOn: '截止 {date}',
	dragToSort: '拖动排序',
	dragToSortLabel: '拖动排序：{title}（也可以用上下方向键）',
	priority: '优先级',
	priorityOf: '优先级：{title}',
	priorityPill: '优先级 {p}',
	expandBranches: '展开分支',
	collapseBranches: '收起分支',
	toggleHint: '单击：开合这一项 · Alt+单击：开合它下面全部层级',
	hiddenBranches: '折叠了 {n} 个分支',
	collapseAll: '全部折叠',
	expandAll: '全部展开',
	collapseAllTitle: '全部折叠，只留顶层项目',
	expandAllTitle: '全部展开所有层级',
	cmdCollapseAll: '全部折叠分支',
	cmdExpandAll: '全部展开分支',
	missingParent: '⚠ 父任务找不到：{name}',
	missingParentTitle: 'parent: [[{name}]] 指向的笔记不存在或不是任务，暂按顶层任务显示',
	missingParentDetail: '⚠ 父任务找不到：笔记里写的 parent 是 [[{name}]]，但没有这个任务笔记。可能被改名、删除或不在任务文件夹里。现在按顶层任务显示。',
	branchOf: '属于',
	legendColors: '颜色 = 一级项目，分支取同色系',
	legendProgress: '实心 = 已完成部分',
	legendTodo: '待办',
	closeDetail: '关闭详情',
	projectColor: '项目颜色',
	colorAuto: '自动',
	colorN: '颜色 {n}',
	projectColorHint: '分支颜色按这个颜色自动生成。选了颜色会写进这条笔记的 color 字段。',
	openTodos: '{n} 项待办',
	todoTag: '待办',
	markDone: '标为完成',
	markNotDone: '标为未完成',
	asTodo: '作为待办（未完成）',
	legendBranch: '分支',
	legendEntry: '进度记录',
	legendPeriod: '进度时间段',
	hintTap: '点任务打开详情',
	hintClick: '单击任务，在右侧打开详情',
	// stats
	statActive: '进行中',
	statBlocked: '受阻',
	statDone: '已完成',
	statRecent: '近 7 天更新',
	// panels
	recentUpdates: '最近更新',
	noEntries: '还没有进度记录。',
	periodScope: '查看范围',
	periodRecent: '最近',
	periodDay: '日',
	periodWeek: '周',
	prevDay: '前一天',
	nextDay: '后一天',
	prevWeek: '上一周',
	nextWeek: '下一周',
	thisWeek: '本周',
	periodSummary: '{entries} 条记录 · {groups} 个项目 · {tasks} 个任务有进展',
	periodDone: '完成 {n} 个任务',
	groupSummary: '{entries} 条记录 · {tasks} 个任务有进展',
	groupDone: '完成 {n} 个',
	groupBlocked: '{n} 个受阻',
	changeDone: '✓ 完成',
	emptyDay: '这一天没有进度记录。按 ‹ 看前一天。',
	emptyWeek: '这一周没有进度记录。按 ‹ 看上一周。',
	copyDay: '复制当天汇总',
	copyWeek: '复制本周汇总',
	copied: '✓ 已复制到剪贴板',
	copyFailed: '没能复制，可以选中下面的文字手动复制。',
	mdPreview: 'Markdown 预览',
	mdThisWeek: '本周进展 · {range}',
	mdWeek: '周进展 · {range}',
	mdDay: '{date} 进展',
	mdChange: '（{c}）',
	copyMarkdown: '复制为 Markdown',
	copyMarkdownHint: '复制这个任务和它所有分支的状态、说明和进度记录，可以直接粘贴给 Claude。',
	exportBranchOf: '所属：{path}',
	exportSummary: '导出于 {date} · {tasks} 个任务（{branches} 个分支） · {entries} 条进度记录',
	exportOutline: '分支结构',
	exportStatus: '状态',
	exportProgress: '进度',
	exportPriority: '优先级',
	exportProject: '项目',
	exportStart: '开始',
	exportDue: '截止',
	exportDone: '完成',
	exportNote: '笔记',
	exportLog: '进度记录（{n} 条，新的在前）',
	// detail
	logOnce: '记录一次进度',
	logProgress: '记录进度',
	progressLog: '进度记录（{n}）',
	branchList: '分支（{n}）',
	noBranches: '没有分支。',
	// forms
	whatHappened: '做了什么 / 卡在哪',
	whatHappenedPlaceholder: '例如：返修已经提交',
	details: '详细说明（可选）',
	detailsPlaceholder: '剔除了 12 例缺失随访的病例\n原因：随访表和影像 ID 对不上\n下一步：和临床确认这 12 例',
	detailsHint: '每行存成这条记录下的一个缩进子条目；可以写列表、[[链接]] 和 ![[图片]]。时间线和完成度只看上面一行。',
	detailsCount: '详细说明 {n} 条',
	showDetails: '展开详细说明',
	hideDetails: '收起详细说明',
	startDate: '开始日期',
	dueDateOptional: '截止日期（可选）',
	doneDateOptional: '完成日期（可选）',
	status: '状态',
	progress: '完成度',
	progressPercent: '完成度（%）',
	taskName: '任务名称',
	taskNamePlaceholder: '例如：论文返修',
	branchOfOptional: '作为哪个任务的分支（可选）',
	noParent: '无（独立任务）',
	projectOptional: '所属项目（可选）',
	sameAsParent: '留空则跟父任务相同',
	noPriority: '不设',
	notesOptional: '说明（可选）',
	errPickDate: '请选择日期。',
	errDueBeforeStart: '截止日期不能早于开始日期。',
	errDoneBeforeStart: '完成日期不能早于开始日期。',
	errNoName: '请填写任务名称。',
	// notices
	failed: '{what}失败：{message}',
	actCreate: '新建任务',
	actSave: '保存任务',
	actRecord: '记录进度',
	actEditEntry: '修改进度记录',
	actDeleteEntry: '删除进度记录',
	actDeleteTask: '删除任务',
	actPriority: '设置优先级',
	actReorder: '调整顺序',
	colon: '：',
	// settings
	setFolder: '任务文件夹',
	setFolderDesc: '存放任务笔记的文件夹，包含子文件夹。',
	setLanguage: '界面语言',
	setLanguageDesc: '默认跟随 Obsidian 的语言。选“中文”或“English”后，插件界面固定用这种语言。时间线工具栏上的“中 / EN”切换的也是这一项。',
	langAuto: '跟随 Obsidian（当前：{lang}）',
	language: '界面语言',
};

export type Key = keyof typeof zh;

const en: Record<Key, string> = {
	viewTitle: 'Project Management',
	openTimeline: 'Open project timeline',
	title: 'Project Management',
	todayCount: 'Today {date} · {n} tasks',
	zoom: 'Zoom',
	zoomDay: 'Day',
	zoomWeek: 'Week',
	zoomMonth: 'Month',
	project: 'Project',
	all: 'All',
	topLevelTasks: 'Top-level tasks',
	projectTags: 'Project tags',
	hideFinished: 'Hide finished',
	jumpToday: 'Today',
	newTask: '＋ New task',
	emptyTitle: 'No task notes yet.',
	emptyBefore: 'Click “＋ New task” to start. You can also create notes yourself in the tasks folder set in the plugin settings, with the property',
	emptyAfter: '. The format is described in docs/data-format.md in the plugin repository.',
	dialogNewTask: 'New task',
	dialogAddBranch: 'Add branch',
	dialogEditTask: 'Edit task',
	dialogDeleteTask: 'Delete task',
	deleteWithBranches: '“{title}” has {n} branches below it. Move them to the trash too, or only this task? If you delete only this one, its branches stay and show “parent not found”. Everything can be restored from the trash.',
	deleteOne: 'Move the note “{title}” to the trash? You can restore it from the trash later.',
	deleteAll: 'Delete with branches ({n} notes)',
	deleteOnlyThis: 'Only this one',
	delete: 'Delete',
	dialogEditEntry: 'Edit progress entry',
	dialogDeleteEntry: 'Delete progress entry',
	deleteEntry: 'Delete this entry?',
	save: 'Save',
	cancel: 'Cancel',
	edit: 'Edit',
	addBranch: '＋ Add branch',
	openNote: 'Open note',
	tasksColumn: 'Tasks',
	today: 'Today',
	todayTag: 'Today {md}',
	branches: '{n} branches',
	updatedOn: 'updated {date}',
	startedOn: 'started {date}',
	doneOn: 'done {date}',
	dueOn: 'due {date}',
	dragToSort: 'Drag to reorder',
	dragToSortLabel: 'Drag to reorder: {title} (or use the up and down arrow keys)',
	priority: 'Priority',
	priorityOf: 'Priority: {title}',
	priorityPill: 'Priority: {p}',
	expandBranches: 'Expand branches',
	collapseBranches: 'Collapse branches',
	toggleHint: 'Click: open or close this one · Alt+click: every level below',
	hiddenBranches: '{n} branches collapsed',
	collapseAll: 'Collapse all',
	expandAll: 'Expand all',
	collapseAllTitle: 'Collapse all, keep only top-level projects',
	expandAllTitle: 'Expand every level',
	cmdCollapseAll: 'Collapse all branches',
	cmdExpandAll: 'Expand all branches',
	missingParent: '⚠ Parent not found: {name}',
	missingParentTitle: 'parent: [[{name}]] points to a note that does not exist or is not a task; shown as a top-level task',
	missingParentDetail: '⚠ Parent not found: the note says parent is [[{name}]], but there is no such task note. It may have been renamed, deleted or moved out of the tasks folder. Shown as a top-level task for now.',
	branchOf: 'Branch of',
	legendColors: 'Color = top-level project; branches get shades of it',
	legendProgress: 'Solid = done so far',
	legendTodo: 'To-do',
	closeDetail: 'Close details',
	projectColor: 'Project color',
	colorAuto: 'Auto',
	colorN: 'Color {n}',
	projectColorHint: 'Branch colors are generated from this one. A picked color is saved in the note’s color field.',
	openTodos: '{n} to do',
	todoTag: 'To do',
	markDone: 'Mark done',
	markNotDone: 'Mark not done',
	asTodo: 'Add as a to-do (not done yet)',
	legendBranch: 'Branch',
	legendEntry: 'Progress entry',
	legendPeriod: 'Progress period',
	hintTap: 'Tap a task for details',
	hintClick: 'Click a task to open its details on the right',
	statActive: 'In progress',
	statBlocked: 'Blocked',
	statDone: 'Done',
	statRecent: 'Updates, 7 days',
	recentUpdates: 'Recent updates',
	noEntries: 'No progress entries yet.',
	periodScope: 'Time range',
	periodRecent: 'Recent',
	periodDay: 'Day',
	periodWeek: 'Week',
	prevDay: 'Previous day',
	nextDay: 'Next day',
	prevWeek: 'Previous week',
	nextWeek: 'Next week',
	thisWeek: 'This week',
	periodSummary: 'Entries: {entries} · Projects: {groups} · Tasks moved: {tasks}',
	periodDone: 'Tasks done: {n}',
	groupSummary: 'Entries: {entries} · Tasks moved: {tasks}',
	groupDone: 'Done: {n}',
	groupBlocked: 'Blocked: {n}',
	changeDone: '✓ Done',
	emptyDay: 'No progress entries on this day. Press ‹ for the day before.',
	emptyWeek: 'No progress entries this week. Press ‹ for the week before.',
	copyDay: 'Copy day summary',
	copyWeek: 'Copy week summary',
	copied: '✓ Copied to the clipboard',
	copyFailed: 'Could not copy. Select the text below to copy it by hand.',
	mdPreview: 'Markdown preview',
	mdThisWeek: 'This week · {range}',
	mdWeek: 'Week · {range}',
	mdDay: 'Progress on {date}',
	mdChange: ' ({c})',
	copyMarkdown: 'Copy as Markdown',
	copyMarkdownHint: 'Copies this task and all its branches with status, description and progress log, ready to paste into Claude.',
	exportBranchOf: 'Part of: {path}',
	exportSummary: 'Exported {date} · {tasks} tasks ({branches} branches) · {entries} progress entries',
	exportOutline: 'Branches',
	exportStatus: 'Status',
	exportProgress: 'Progress',
	exportPriority: 'Priority',
	exportProject: 'Project',
	exportStart: 'Start',
	exportDue: 'Due',
	exportDone: 'Done',
	exportNote: 'Note',
	exportLog: 'Progress log ({n} entries, newest first)',
	logOnce: 'Log progress',
	logProgress: 'Log progress',
	progressLog: 'Progress log ({n})',
	branchList: 'Branches ({n})',
	noBranches: 'No branches.',
	whatHappened: 'What got done / what’s blocking',
	whatHappenedPlaceholder: 'e.g. Revision submitted',
	details: 'Details (optional)',
	detailsPlaceholder: 'Dropped 12 cases without follow-up\nWhy: follow-up and imaging IDs don’t match\nNext: check these 12 with the clinic',
	detailsHint: 'Each line is saved as an indented sub-item under this entry. Lists, [[links]] and ![[images]] work. The timeline and progress only use the line above.',
	detailsCount: '{n} details',
	showDetails: 'Show details',
	hideDetails: 'Hide details',
	startDate: 'Start date',
	dueDateOptional: 'Due date (optional)',
	doneDateOptional: 'Finish date (optional)',
	status: 'Status',
	progress: 'Progress',
	progressPercent: 'Progress (%)',
	taskName: 'Task name',
	taskNamePlaceholder: 'e.g. Paper revision',
	branchOfOptional: 'Branch of (optional)',
	noParent: 'None (top-level task)',
	projectOptional: 'Project (optional)',
	sameAsParent: 'Leave empty to use the parent’s',
	noPriority: 'None',
	notesOptional: 'Notes (optional)',
	errPickDate: 'Please pick a date.',
	errDueBeforeStart: 'The due date cannot be before the start date.',
	errDoneBeforeStart: 'The finish date cannot be before the start date.',
	errNoName: 'Please enter a task name.',
	failed: '{what} failed: {message}',
	actCreate: 'Creating the task',
	actSave: 'Saving the task',
	actRecord: 'Logging progress',
	actEditEntry: 'Editing the entry',
	actDeleteEntry: 'Deleting the entry',
	actDeleteTask: 'Deleting the task',
	actPriority: 'Setting the priority',
	actReorder: 'Reordering',
	colon: ': ',
	setFolder: 'Tasks folder',
	setFolderDesc: 'Folder that holds your task notes. Subfolders are included.',
	setLanguage: 'Interface language',
	setLanguageDesc: 'Follows Obsidian’s language by default. Pick 中文 or English to keep the plugin in that language. The 中 / EN switch on the timeline toolbar changes this same setting.',
	langAuto: 'Follow Obsidian (now: {lang})',
	language: 'Interface language',
};

const dicts: Record<Lang, Record<Key, string>> = { zh, en };

/** Text for `key` in the current language, with `{name}` placeholders filled. */
export function t(key: Key, vars: Record<string, string | number> = {}): string {
	return dicts[current][key].replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m));
}

const STATUS_EN: Record<TaskStatus, string> = {
	未开始: 'Not started',
	进行中: 'In progress',
	受阻: 'Blocked',
	已完成: 'Done',
	已取消: 'Cancelled',
};

/** How a stored status is shown. */
export function statusLabel(status: string): string {
	return current === 'en' ? (STATUS_EN[status as TaskStatus] ?? status) : status;
}

const PRIORITY_EN: Record<Priority, [string, string]> = { 高: ['High', 'High'], 中: ['Medium', 'Med'], 低: ['Low', 'Low'] };

/** How a stored priority is shown; `short` for the narrow chip on the timeline. */
export function priorityLabel(p: Priority, short = false): string {
	return current === 'en' ? PRIORITY_EN[p][short ? 1 : 0] : p;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Month and day: `12月8日` or `Dec 8`. */
export function monthDay(month: number, day: number): string {
	return current === 'en' ? `${MONTHS[month - 1]} ${day}` : `${month}月${day}日`;
}

/** Month heading on the timeline: `2026年12月` / `12月`, or `Dec 2026` / `Dec`. */
export function monthHeading(year: string, month: number, withYear: boolean): string {
	if (current === 'en') return withYear ? `${MONTHS[month - 1]} ${year}` : MONTHS[month - 1]!;
	return withYear ? `${year}年${month}月` : `${month}月`;
}

const WEEKDAYS: Record<Lang, string[]> = {
	zh: ['周一', '周二', '周三', '周四', '周五', '周六', '周日'],
	en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
};

/** Short weekday name; 0 = Monday … 6 = Sunday. */
export function weekdayName(index: number): string {
	return WEEKDAYS[current][index] ?? '';
}
