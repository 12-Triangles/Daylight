import { describe, expect, it } from 'vitest';
import { fitSize } from './photo-convert.js';

describe('fitSize', () => {
  it('never upscales', () => expect(fitSize(1200, 800, 2560)).toEqual({ w: 1200, h: 800 }));
  it('fits a 48 MP landscape photo', () =>
    expect(fitSize(8064, 6048, 2560)).toEqual({ w: 2560, h: 1920 }));
  it('fits a portrait photo by its height', () =>
    expect(fitSize(3024, 4032, 2560)).toEqual({ w: 1920, h: 2560 }));
});
