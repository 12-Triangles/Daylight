import { describe, expect, it } from 'vitest';
import {
  addToList,
  MAX_PHOTOS,
  removeFromList,
  tinyError,
  tinyOptions,
  uploadId,
} from './photos-model.js';

describe('photo uploads', () => {
  it('accepts only the caller’s own upload path', () => {
    expect(uploadId('uploads/u1/ab-12_c', 'u1')).toBe('ab-12_c');
    expect(uploadId('uploads/u2/ab', 'u1')).toBeNull();
    expect(uploadId('uploads/u1/../x', 'u1')).toBeNull();
    expect(uploadId('photos/ab.jpg', 'u1')).toBeNull();
    expect(uploadId(42, 'u1')).toBeNull();
  });

  it('puts new photos first and refuses past the cap', () => {
    const one = { id: 'a', url: 'u' };
    expect(addToList([one], { id: 'b', url: 'v' })?.map((p) => p.id)).toEqual(['b', 'a']);
    expect(addToList([one], { id: 'a', url: 'w' })).toEqual([{ id: 'a', url: 'w' }]);
    const full = Array.from({ length: MAX_PHOTOS }, (_, i) => ({ id: `p${i}`, url: '' }));
    expect(addToList(full, { id: 'new', url: '' })).toBeNull();
    expect(addToList(full, { id: 'p3', url: 'x' })).toHaveLength(MAX_PHOTOS); // a re-add fits
    expect(removeFromList([one], 'a')).toEqual([]);
  });

  it('resizes only bigger photos and converts only non-JPEGs', () => {
    expect(tinyOptions({ width: 1000, height: 800, type: 'image/jpeg' })).toBeNull();
    expect(tinyOptions({ width: 4032, height: 3024, type: 'image/jpeg' })).toEqual({
      resize: { method: 'fit', width: 1440, height: 2560 },
    });
    expect(tinyOptions({ width: 800, height: 600, type: 'image/png' })).toEqual({
      convert: { type: 'image/jpeg' },
      transform: { background: 'black' },
    });
  });

  it('turns TinyPNG failures into the phone’s messages', () => {
    expect(tinyError(429).code).toBe('resource-exhausted');
    expect(tinyError(415).code).toBe('invalid-argument');
    expect(tinyError(500).code).toBe('unavailable');
  });
});
