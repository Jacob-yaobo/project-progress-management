import { FILTER_SWITCHES, type FilterSwitch } from './timeline/tree';

/** Look of the view that comes from the plugin settings. */
export interface DisplayPrefs {
	/** A priority mark at the start of every timeline row. */
	showPriority: boolean;
	/** Default width of the project panel beside the timeline, in px. */
	sideWidth: number;
	/** First day of a week in the activity list: 0 = Monday … 6 = Sunday. */
	weekStart: number;
}

export const DEFAULT_DISPLAY: DisplayPrefs = { showPriority: false, sideWidth: 380, weekStart: 0 };

/** How the view was left on this device: filters, panel width, the activity drawer. */
export interface ViewState {
	filters: Partial<Record<FilterSwitch, boolean>>;
	/** Panel width after dragging the divider; unset means the default from the settings. */
	sideWidth?: number;
	/** Task name column after dragging its edge; unset means the default. Narrow panes (phones) keep their own. */
	labelWidth?: number;
	labelWidthCompact?: number;
	/** Whether the activity list under the timeline is folded away. */
	feedCollapsed?: boolean;
	/** How much of each entry the project home page shows. */
	mapDensity?: MapDensity;
}

/** Titles only, titles with the main points, or everything. */
/** How much a leaf of the project map shows; `dots` is the bare structure. */
export const MAP_DENSITIES = ['dots', 'titles', 'points', 'all'] as const;
export type MapDensity = (typeof MAP_DENSITIES)[number];

export const SIDE_MIN = 300;
export const SIDE_MAX = 640;
/** The timeline keeps at least this much room when the panel is dragged wider. */
export const MAIN_MIN = 480;

/** Clamps a panel width to its range and to what the view leaves for the timeline. */
export function clampSide(width: number, viewWidth = Infinity): number {
	const max = Math.min(SIDE_MAX, viewWidth - MAIN_MIN);
	return Math.round(Math.max(SIDE_MIN, Math.min(width, max)));
}

/** Range of the task name column; `lane` is the room the bars always keep. */
export const LABEL_LIMITS = {
	wide: { min: 180, max: 800, lane: 200 },
	compact: { min: 100, max: 400, lane: 120 },
};

/** The widest the task name column can get in a timeline this wide. */
export function labelMax(gridWidth = Infinity, compact = false): number {
	const { min, max, lane } = LABEL_LIMITS[compact ? 'compact' : 'wide'];
	return Math.max(min, Math.min(max, gridWidth - lane));
}

/** Clamps the task name column to its range and to what the timeline can spare. */
export function clampLabel(width: number, gridWidth = Infinity, compact = false): number {
	const { min } = LABEL_LIMITS[compact ? 'compact' : 'wide'];
	return Math.round(Math.max(min, Math.min(width, labelMax(gridWidth, compact))));
}

/** Reads a stored view state, dropping anything that is not as expected. */
export function parseViewState(raw: unknown): ViewState {
	const state: ViewState = { filters: {} };
	if (!raw || typeof raw !== 'object') return state;
	const r = raw as Record<string, unknown>;
	if (r.filters && typeof r.filters === 'object') {
		for (const key of FILTER_SWITCHES) {
			const v = (r.filters as Record<string, unknown>)[key];
			if (typeof v === 'boolean') state.filters[key] = v;
		}
	}
	if (typeof r.sideWidth === 'number' && Number.isFinite(r.sideWidth)) state.sideWidth = clampSide(r.sideWidth);
	if (typeof r.labelWidth === 'number' && Number.isFinite(r.labelWidth)) state.labelWidth = clampLabel(r.labelWidth);
	if (typeof r.labelWidthCompact === 'number' && Number.isFinite(r.labelWidthCompact)) {
		state.labelWidthCompact = clampLabel(r.labelWidthCompact, Infinity, true);
	}
	if (typeof r.feedCollapsed === 'boolean') state.feedCollapsed = r.feedCollapsed;
	if ((MAP_DENSITIES as readonly unknown[]).includes(r.mapDensity)) state.mapDensity = r.mapDensity as MapDensity;
	return state;
}
