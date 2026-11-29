// RRULE expansion for chores and routines. All dates are local calendar dates
// (YYYY-MM-DD) with no time of day, so we expand in "floating UTC": each date is
// UTC midnight, rrule runs without a tzid, and results map back by their UTC date.
// That avoids DST and host time-zone effects entirely for date-only rules.
import * as rruleModule from 'rrule';

// rrule ships CJS to Node (named exports invisible to ESM) and ESM to bundlers.
type RRuleLib = typeof rruleModule;
// Reflect.get keeps bundlers from warning about the missing ESM default export.
const lib: RRuleLib =
  'RRule' in rruleModule && rruleModule.RRule
    ? rruleModule
    : (Reflect.get(rruleModule, 'default') as RRuleLib);
const { RRule } = lib;

const utc = (date: string): Date => new Date(`${date}T00:00:00Z`);
const toDate = (d: Date): string => d.toISOString().slice(0, 10);

/** True for a parseable RRULE with FREQ and without DTSTART. */
export function isValidRrule(rule: string): boolean {
  try {
    const opts = RRule.parseString(rule);
    return opts.freq !== undefined && !opts.dtstart && !/DTSTART/i.test(rule);
  } catch {
    return false;
  }
}

/**
 * Dates in [from, to] (inclusive) on which a rule anchored at `startDate` occurs.
 * A blank rule means a one-off on `startDate`. Callers without a start date
 * (routines) pass a fixed past anchor; it only matters for INTERVAL > 1.
 */
export function expandDates(
  rule: string | undefined,
  startDate: string,
  from: string,
  to: string,
): string[] {
  if (!rule) return startDate >= from && startDate <= to ? [startDate] : [];
  const r = new RRule({ ...RRule.parseString(rule), dtstart: utc(startDate) });
  return r.between(utc(from), utc(to), true).map(toDate);
}

// rrule walks from DTSTART on every call (a routine's anchor is months back), and screens ask
// per chore x person x day on each render. So each rule is expanded once per month, and the
// month's dates answer every day in it. A rule's dates never change for the same key.
// shortcut: cleared whole at 2k keys rather than LRU; a board adds a few dozen a month.
const months = new Map<string, Set<string>>();

export function occursOn(rule: string | undefined, startDate: string, date: string): boolean {
  if (!rule) return date === startDate;
  const month = date.slice(0, 7);
  const key = `${rule}|${startDate}|${month}`;
  let dates = months.get(key);
  if (!dates) {
    if (months.size >= 2000) months.clear();
    const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0));
    dates = new Set(expandDates(rule, startDate, `${month}-01`, toDate(last)));
    months.set(key, dates);
  }
  return dates.has(date);
}
