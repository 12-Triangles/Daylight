// Field schemas that accept both a raw Google Sheets cell and the parsed value.
// Sheets sync (readTabs) reads with valueRenderOption=FORMATTED_VALUE, so cells arrive
// as display strings, and blanks as '' or missing. Dates and times parse correctly only
// because scripts/bootstrap-sheet.ts formats those columns as plain TEXT; without that,
// Sheets would render them in the sheet's locale format. Firestore holds the parsed
// value. One schema per entity therefore validates a Sheets row (after header names
// are camelCased) and the Firestore doc mirrored from it.
import { z } from 'zod';
import { isValidRrule } from './rrule.js';

const blankToUndefined = (v: unknown): unknown => (v === '' || v === null ? undefined : v);
const trimmed = (v: unknown): unknown => (typeof v === 'string' ? v.trim() : v);
const blank = (v: unknown): unknown => blankToUndefined(trimmed(v));

/** Required non-empty id (row ids, member ids). */
export const id = z.preprocess(trimmed, z.string().min(1));
export const optId = z.preprocess(blank, z.string().min(1).optional());
export const text = z.preprocess(trimmed, z.string().min(1));
export const optText = z.preprocess(blank, z.string().optional());

/** Checkbox cell: TRUE/FALSE strings or booleans. Blank is FALSE, as in a Sheets checkbox. */
export const bool = z.preprocess((v) => {
  const t = trimmed(v);
  if (t === '' || t === undefined || t === null) return false;
  if (typeof t === 'string') return { TRUE: true, FALSE: false }[t.toUpperCase()] ?? t;
  return t;
}, z.boolean());

const numeric = (v: unknown): unknown => {
  const t = blank(v);
  return typeof t === 'string' && /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : t;
};
export const int = z.preprocess(numeric, z.number().int());
export const optInt = z.preprocess(numeric, z.number().int().optional());
export const confidence = z.preprocess(numeric, z.number().min(0).max(1));

/** Local calendar date, YYYY-MM-DD. */
export const date = z.preprocess(trimmed, z.iso.date());
export const optDate = z.preprocess(blank, z.iso.date().optional());
/** ISO 8601 with offset. */
export const datetime = z.preprocess(trimmed, z.iso.datetime({ offset: true }));
export const optDatetime = z.preprocess(blank, z.iso.datetime({ offset: true }).optional());

/** Comma-separated ids in a cell, string[] in Firestore. Blank is []. */
export const list = z.preprocess(
  (v) => {
    const t = blank(v);
    if (t === undefined) return [];
    return typeof t === 'string'
      ? t
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : t;
  },
  z.array(z.string().min(1)),
);

/** A JSON string in one cell, the parsed value in Firestore. */
export function json<T extends z.ZodType>(inner: T) {
  return z.preprocess((v) => {
    const t = blank(v);
    if (typeof t !== 'string') return t;
    try {
      return JSON.parse(t) as unknown;
    } catch {
      return t; // leave it for `inner` to reject with a readable issue
    }
  }, inner);
}

/** RFC 5545 RRULE without DTSTART (the anchor is the row's start_date). */
export const rrule = z.preprocess(
  trimmed,
  z.string().refine(isValidRrule, 'Not an RRULE (FREQ=…; no DTSTART)'),
);
export const optRrule = z.preprocess(
  blank,
  z.string().refine(isValidRrule, 'Not an RRULE (FREQ=…; no DTSTART)').optional(),
);

/** Enum cell; blank takes `fallback` when given. */
export function enumCell<const T extends readonly [string, ...string[]]>(
  values: T,
  fallback?: T[number],
) {
  const e = z.enum(values);
  return z.preprocess(blank, fallback === undefined ? e : e.default(fallback as never));
}

/** `origin` column: blank means a person created the row. */
export const origin = enumCell(['person', 'kida'] as const, 'person');

/** A Firestore Timestamp (client or admin SDK); kept structural so this package has no Firebase dependency. */
export const timestamp = z.custom<{ toMillis(): number }>(
  (v) => typeof (v as { toMillis?: unknown } | null)?.toMillis === 'function',
  'Expected a Firestore Timestamp',
);
