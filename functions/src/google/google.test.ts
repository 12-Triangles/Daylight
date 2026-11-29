import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { sheets_v4 } from '@googleapis/sheets';
import { OAuth2Client } from 'google-auth-library';
import { describe, expect, it, vi } from 'vitest';
import { googleClients, isAuthRevoked } from './client.js';
import { parseClientJson } from './oauth.js';
import { appendRows, findRowNumber, toCells, toTab, updateRowById } from './sheets.js';

const grid = [
  ['chore_id', 'title', 'stars'],
  ['chr_1', 'Feed cat', '1'],
  ['', '', ''],
  ['chr_2', 'Dishes'],
];

describe('sheets helpers', () => {
  it('keys rows by header and drops blank rows', () => {
    expect(toTab(grid).rows).toEqual([
      { chore_id: 'chr_1', title: 'Feed cat', stars: '1' },
      { chore_id: 'chr_2', title: 'Dishes', stars: '' },
    ]);
    expect(toTab(undefined)).toEqual({ header: [], rows: [] });
  });

  it('finds rows by id, not position', () => {
    expect(findRowNumber(grid, 'chore_id', 'chr_2')).toBe(4);
    expect(findRowNumber(grid, 'chore_id', 'nope')).toBeUndefined();
    expect(() => findRowNumber([...grid, ['chr_2']], 'chore_id', 'chr_2')).toThrow(/Duplicate/);
    expect(() => findRowNumber(grid, 'member_id', 'x')).toThrow(/No member_id/);
  });

  it('refuses unknown columns', () => {
    expect(toCells(['a', 'b'], { b: '2' })).toEqual(['', '2']);
    expect(() => toCells(['a'], { z: '1' })).toThrow(/z/);
  });

  // Mocked Google client: only the calls these helpers make.
  function fakeSheets(values: unknown[][]) {
    const calls = { update: vi.fn(), append: vi.fn() };
    const api = {
      spreadsheets: {
        values: {
          get: vi.fn(async ({ range }: { range: string }) => ({
            data: { values: range.endsWith('!1:1') ? values.slice(0, 1) : values },
          })),
          update: async (p: unknown) => calls.update(p),
          append: async (p: unknown) => calls.append(p),
        },
      },
    } as unknown as sheets_v4.Sheets;
    return { api, calls };
  }

  it('updates the row holding the id, keeping other cells', async () => {
    const { api, calls } = fakeSheets(grid);
    expect(await updateRowById(api, 'S', 'Chores', 'chore_id', 'chr_2', { stars: '3' })).toBe(true);
    expect(calls.update).toHaveBeenCalledWith(
      expect.objectContaining({
        range: "'Chores'!A4",
        requestBody: { values: [['chr_2', 'Dishes', '3']] },
      }),
    );
    expect(await updateRowById(api, 'S', 'Chores', 'chore_id', 'gone', {})).toBe(false);
  });

  it('appends in header order', async () => {
    const { api, calls } = fakeSheets(grid);
    await appendRows(api, 'S', 'Chores', [{ title: 'Trash', chore_id: 'chr_3' }]);
    expect(calls.append).toHaveBeenCalledWith(
      expect.objectContaining({
        valueInputOption: 'RAW',
        requestBody: { values: [['chr_3', 'Trash', '']] },
      }),
    );
  });
});

describe('client', () => {
  it('reads the stored or downloaded client JSON', () => {
    const c = { client_id: 'id', client_secret: 's' };
    expect(parseClientJson(JSON.stringify(c))).toEqual(c);
    expect(parseClientJson(JSON.stringify({ web: c }))).toEqual(c);
    expect(() => parseClientJson('{}')).toThrow();
  });

  it('spots a revoked refresh token', () => {
    expect(isAuthRevoked({ response: { data: { error: 'invalid_grant' } } })).toBe(true);
    expect(isAuthRevoked(new Error('invalid_grant: Token has been expired or revoked.'))).toBe(
      true,
    );
    expect(isAuthRevoked(new Error('503'))).toBe(false);
    expect(isAuthRevoked(null)).toBe(false);
  });

  it('retries a 5xx, POSTs included, then succeeds', async () => {
    let hits = 0;
    const server = createServer((_req, res) => {
      hits++;
      res.writeHead(hits < 2 ? 503 : 200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(hits < 2 ? { error: 'busy' } : { updates: {} }));
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const auth = new OAuth2Client();
    auth.setCredentials({ access_token: 'test', expiry_date: Date.now() + 3_600_000 });
    try {
      const { sheets } = googleClients(auth);
      const rootUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
      const res = await sheets.spreadsheets.values.append(
        {
          spreadsheetId: 'S',
          range: 'Ledger',
          valueInputOption: 'RAW',
          requestBody: { values: [['x']] },
        },
        { rootUrl },
      );
      expect(res.status).toBe(200);
      expect(hits).toBe(2);
    } finally {
      server.close();
    }
  });
});
