import { weatherCurrentDoc, weatherDailyDoc } from '@daylight/shared';
import { describe, expect, it } from 'vitest';
import {
  codeLabel,
  currentDoc,
  days,
  geocodeQueries,
  localDate,
  nearest,
} from './weather-model.js';

const home = { lat: 39.78, lon: -89.65, label: 'Springfield, IL' };

describe('weather model', () => {
  it('maps a forecast to valid current and daily docs', () => {
    const f = {
      current: { temperature_2m: 47.6, weather_code: 61 },
      daily: {
        time: ['2026-11-16', '2026-11-17'],
        weather_code: [61, 3],
        temperature_2m_max: [52, 49],
        temperature_2m_min: [38, 35],
        precipitation_probability_max: [80, null],
      },
    };
    const cur = currentDoc(f, '2026-11-16T18:00:00Z');
    expect(cur).toEqual({ tempF: 47.6, code: 61, label: 'Rain', at: '2026-11-16T18:00:00Z' });
    expect(weatherCurrentDoc.parse(cur)).toBeTruthy();
    const d = days(f);
    expect(d[1]).toEqual({ date: '2026-11-17', highF: 49, lowF: 35, code: 3, precipPct: 0 });
    expect(weatherDailyDoc.parse({ days: d })).toBeTruthy();
    expect([codeLabel(0), codeLabel(2), codeLabel(45), codeLabel(73), codeLabel(95)]).toEqual([
      'Clear',
      'Partly cloudy',
      'Fog',
      'Snow',
      'Thunderstorm',
    ]);
  });

  it('tries the whole location, then place-like parts', () => {
    expect(geocodeQueries('YMCA pool, 701 S 4th St, Springfield, IL 62703')).toEqual([
      'YMCA pool, 701 S 4th St, Springfield, IL 62703',
      'YMCA pool',
      'Springfield',
    ]);
    expect(geocodeQueries('Chatham')).toEqual(['Chatham']);
  });

  it('picks the hit nearest home, and none when all are far away', () => {
    const hits = [
      { name: 'Springfield', latitude: 42.1, longitude: -72.59 }, // Massachusetts
      { name: 'Springfield', latitude: 39.8, longitude: -89.64 },
    ];
    expect(nearest(hits, home)?.lat).toBe(39.8);
    expect(nearest(hits.slice(0, 1), home)).toBeUndefined();
  });

  it('dates an event by its home-time start', () => {
    expect(localDate('2026-11-20', 0)).toBe('2026-11-20');
    // 23:30 Chicago on the 20th is already the 21st in UTC.
    expect(localDate('2026-11-20T23:30:00-06:00', Date.parse('2026-11-21T05:30:00Z'))).toBe(
      '2026-11-20',
    );
  });
});
