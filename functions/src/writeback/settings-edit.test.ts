import type { sheets_v4 } from '@googleapis/sheets';
import { describe, expect, it, vi } from 'vitest';
import { zipPlace } from '../sync/weather-model.js';
import { writeSettingsEdit } from './index.js';

const edit = {
  target: 'settings',
  key: 'weather_location',
  by: 'board-pin',
  at: '2026-11-18T10:00:00Z',
  writeState: 'pending',
};
const elkhorn = {
  name: 'Elkhorn',
  latitude: 41.345,
  longitude: -96.256,
  admin1: 'Nebraska',
  postcodes: ['68022'],
};

/** A Settings tab with one weather_location row; records what gets written. */
function sheet() {
  const update = vi.fn().mockResolvedValue({});
  const values = [
    ['key', 'value', 'note'],
    ['week_start', 'sun', ''],
    ['weather_location', 'old', ''],
  ];
  const api = {
    spreadsheets: {
      values: { get: vi.fn().mockResolvedValue({ data: { values } }), update, append: vi.fn() },
    },
  } as unknown as sheets_v4.Sheets;
  return { api, update };
}

const answer = (results?: unknown[]) =>
  vi
    .fn()
    .mockResolvedValue({ ok: true, status: 200, json: async () => (results ? { results } : {}) });

describe('zip location (T-45)', () => {
  it('labels the result that lists the zip with its state code', () => {
    expect(zipPlace([{ ...elkhorn, postcodes: ['68023'] }, elkhorn], '68022')).toEqual({
      lat: 41.345,
      lon: -96.256,
      label: 'Elkhorn, NE',
    });
    expect(zipPlace([{ ...elkhorn, admin1: 'Guam' }], '68022')?.label).toBe('Elkhorn');
    expect(zipPlace([{ ...elkhorn, postcodes: undefined }], '68022')).toBeUndefined();
  });

  it('geocodes the zip in the US and writes lat,lon,label to its Settings row', async () => {
    const { api, update } = sheet();
    const fetchFn = answer([elkhorn]);
    await expect(
      writeSettingsEdit(api, fetchFn, 'sheet', { ...edit, value: '68022' }),
    ).resolves.toEqual({
      writeState: 'done',
    });
    const url = new URL(String(fetchFn.mock.calls[0]?.[0]));
    expect(url.searchParams.get('name')).toBe('68022');
    expect(url.searchParams.get('countryCode')).toBe('US');
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        range: "'Settings'!A3",
        requestBody: { values: [['weather_location', '41.345,-96.256,Elkhorn, NE', '']] },
      }),
    );
  });

  it('a zip Open-Meteo doesn’t know is an error and leaves the old row alone', async () => {
    const { api, update } = sheet();
    await expect(
      writeSettingsEdit(api, answer(), 'sheet', { ...edit, value: '99999' }),
    ).resolves.toEqual({
      writeState: 'error',
      error: 'zip_not_found',
    });
    expect(update).not.toHaveBeenCalled();
  });

  it('rethrows an Open-Meteo outage so the trigger retries', async () => {
    const { api } = sheet();
    const down = vi.fn().mockResolvedValue({ ok: false, status: 503, json: async () => ({}) });
    await expect(
      writeSettingsEdit(api, down, 'sheet', { ...edit, value: '68022' }),
    ).rejects.toThrow('503');
  });

  it('writes other keys as they are', async () => {
    const { api, update } = sheet();
    await writeSettingsEdit(api, answer(), 'sheet', { ...edit, key: 'week_start', value: 'mon' });
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ requestBody: { values: [['week_start', 'mon', '']] } }),
    );
  });
});
