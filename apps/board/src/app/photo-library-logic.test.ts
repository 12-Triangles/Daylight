import { describe, expect, it } from 'vitest';
import { doneText, errorText, progressText, room } from './photo-library-logic.js';

describe('photo library', () => {
  it('names the file in hand only when there are several', () => {
    expect(progressText('uploading', 1, 1)).toBe('Uploading…');
    expect(progressText('optimizing', 2, 5)).toBe('Optimizing 2 of 5…');
  });

  it('stops a big pick at the cap', () => {
    expect(room(10, 3)).toBe(3);
    expect(room(198, 5)).toBe(2);
    expect(room(200, 1)).toBe(0);
  });

  it('sums up a run', () => {
    expect(doneText(3, [], 0)).toBe('Added 3 photos.');
    expect(doneText(1, ['Bad.', 'Bad.'], 2)).toBe(
      'Added 1 photo. 2 didn’t fit: the screensaver holds 200. Bad. (2 failed)',
    );
  });

  it('shows addPhoto’s own words, and plain ones for the rest', () => {
    expect(errorText('functions/resource-exhausted', 'Limit used up.')).toBe('Limit used up.');
    expect(errorText('storage/unauthorized', 'x')).toMatch(/JPEG, PNG or WebP/);
    expect(errorText('functions/internal', 'stack trace')).toBe(
      'Couldn’t reach Daylight. Try again.',
    );
  });
});
