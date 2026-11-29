import { describe, expect, it } from 'vitest';
import { boardsFor, codeOf, normalizeCode } from './pair.js';

describe('pairing codes', () => {
  it('reads what a person types', () => {
    expect(normalizeCode(' ab12-cd ')).toBe('AB12CD');
    expect(normalizeCode('ab12c')).toBeNull();
    expect(normalizeCode('ab12cd!')).toBeNull();
    expect(normalizeCode(42)).toBeNull();
  });

  it('matches only anonymous board accounts with that code', () => {
    const board = { uid: 'Ab12cdXYZ', providerData: [] };
    const adult = { uid: 'ab12CDqqq', providerData: [{}] } as never;
    expect(codeOf(board.uid)).toBe('AB12CD');
    expect(boardsFor([board, adult, { uid: 'zz99zz', providerData: [] }], 'AB12CD')).toEqual([
      'Ab12cdXYZ',
    ]);
  });
});
