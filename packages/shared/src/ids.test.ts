import { describe, expect, it } from 'vitest';
import { nextCompletionId, sharedState, type CompletionTap } from './ids.js';

const DATE = '2026-11-13';
type Doc = { id: string; date: string; taskId: string; memberId: string };

describe('sharedState', () => {
  const claim = (suffix: string, memberId: string, date = DATE): Doc => ({
    id: `${date}_chr_dog_shared${suffix}`,
    date,
    taskId: 'chr_dog',
    memberId,
  });
  const s = (cs: Doc[]) => sharedState(DATE, 'chr_dog', cs);

  it('walks claim rounds: open, claimed, undone, re-claimed', () => {
    expect(s([])).toEqual({ round: 0, doneBy: null });
    expect(s([claim('', 'mem_mia')])).toEqual({ round: 0, doneBy: 'mem_mia' });
    expect(s([claim('', 'mem_mia'), claim('_undo', 'mem_mia')])).toEqual({
      round: 1,
      doneBy: null,
    });
    const again = [claim('', 'mem_mia'), claim('_undo', 'mem_mia'), claim('_1', 'mem_leo')];
    expect(s(again)).toEqual({ round: 1, doneBy: 'mem_leo' });
    // Another day's claim, or a near-miss id, doesn't count.
    expect(s([claim('', 'mem_mia', '2026-11-12'), claim('x', 'mem_mia')]).doneBy).toBe(null);
  });
});

describe('nextCompletionId', () => {
  const AT = '2026-11-13T15:00:00.123Z';

  it('round-trips with sharedState: claim, undo, re-claim, undo', () => {
    const docs: Doc[] = [];
    const tap = (memberId: string) => {
      const st = sharedState(DATE, 'chr_dog', docs);
      const t: CompletionTap = {
        taskId: 'chr_dog',
        memberId,
        done: st.doneBy !== null,
        shared: { round: st.round },
      };
      docs.push({
        id: nextCompletionId(DATE, t, docs, AT),
        date: DATE,
        taskId: 'chr_dog',
        memberId,
      });
      return sharedState(DATE, 'chr_dog', docs);
    };
    expect(tap('mem_mia')).toEqual({ round: 0, doneBy: 'mem_mia' });
    expect(tap('mem_mia')).toEqual({ round: 1, doneBy: null });
    expect(tap('mem_leo')).toEqual({ round: 1, doneBy: 'mem_leo' });
    expect(tap('mem_leo')).toEqual({ round: 2, doneBy: null });
    expect(docs.map((d) => d.id.slice(`${DATE}_chr_dog_shared`.length))).toEqual([
      '',
      '_undo',
      '_1',
      '_1_undo',
    ]);
  });

  it('gives an individual first tap the bare id and later taps a timestamp', () => {
    const t: CompletionTap = { taskId: 'chr_1', memberId: 'mem_leo', done: false };
    expect(nextCompletionId(DATE, t, [], AT)).toBe('2026-11-13_chr_1_mem_leo');
    const first = { date: DATE, taskId: 'chr_1', memberId: 'mem_leo' };
    expect(nextCompletionId(DATE, { ...t, done: true }, [first], AT)).toBe(
      '2026-11-13_chr_1_mem_leo_undo_20261113T150000123Z',
    );
    // Yesterday's doc and another member's don't make today's tap a repeat.
    const others = [
      { ...first, date: '2026-11-12' },
      { ...first, memberId: 'mem_mia' },
    ];
    expect(nextCompletionId(DATE, t, others, AT)).toBe('2026-11-13_chr_1_mem_leo');
  });
});
