/** Date helpers for YYYY-MM-DD strings. All math is done in whole days, in UTC, so time zones never shift a date. */

import { monthDay } from '../../i18n';

const DAY_MS = 86_400_000;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isDate(value: string | undefined): value is string {
	return !!value && DATE_RE.test(value);
}

/** Days since 1970-01-01. */
export function toDay(date: string): number {
	const m = DATE_RE.exec(date);
	if (!m) return NaN;
	return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY_MS;
}

export function fromDay(day: number): string {
	return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
	return fromDay(toDay(date) + days);
}

/** 0 = Monday … 6 = Sunday */
export function weekday(day: number): number {
	return (new Date(day * DAY_MS).getUTCDay() + 6) % 7;
}

/** `12月8日` or `Dec 8`, in the interface language. */
export function shortDate(date: string): string {
	const m = DATE_RE.exec(date);
	return m ? monthDay(Number(m[2]), Number(m[3])) : date;
}
