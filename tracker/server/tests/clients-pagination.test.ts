import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { signUp, type Browser } from './helpers.js';

const app = createApp();

let browser: Browser;

beforeEach(async () => {
  browser = await signUp(app);
});

type Page = { items: { id: number; name: string }[]; nextCursor: string | null };

async function createClients(names: string[]): Promise<number[]> {
  const ids: number[] = [];
  for (const name of names) {
    const res = await browser.post('/api/clients').send({ name });
    expect(res.status).toBe(201);
    ids.push(res.body.id);
  }
  return ids;
}

async function getPage(query: Record<string, string | number>): Promise<Page> {
  const res = await browser.get('/api/clients').query(query);
  expect(res.status).toBe(200);
  return res.body;
}

/** Follows nextCursor until the last page; returns every page. */
async function getAllPages(query: Record<string, string | number>): Promise<Page[]> {
  const pages: Page[] = [];
  let cursor: string | null = null;
  do {
    const page = await getPage(cursor ? { ...query, cursor } : query);
    pages.push(page);
    cursor = page.nextCursor;
    if (pages.length > 100) throw new Error('Pagination never ended');
  } while (cursor);
  return pages;
}

const allIds = (pages: Page[]) => pages.flatMap((page) => page.items.map((client) => client.id));
const pageSizes = (pages: Page[]) => pages.map((page) => page.items.length);

/** The order the list must follow, straight from Postgres. */
async function expectedOrder(): Promise<number[]> {
  const { rows } = await pool.query<{ id: number }>(
    'SELECT id FROM clients WHERE archived_at IS NULL ORDER BY lower(name), id',
  );
  return rows.map((row) => row.id);
}

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

describe('client list pagination', () => {
  it('returns every client exactly once, in order, across pages', async () => {
    await createClients(Array.from({ length: 45 }, (_, i) => `Client ${String(i).padStart(2, '0')}`));

    const pages = await getAllPages({ limit: 20 });

    expect(pageSizes(pages)).toEqual([20, 20, 5]);
    expect(allIds(pages)).toEqual(await expectedOrder());
    expect(pages.at(-1)!.nextCursor).toBeNull();
  });

  it('has no next page when the clients fill the page exactly', async () => {
    await createClients(Array.from({ length: 20 }, (_, i) => `Client ${i}`));

    const page = await getPage({ limit: 20 });

    expect(page.items).toHaveLength(20);
    expect(page.nextCursor).toBeNull();
  });

  it('has a next page when there is one client more than the page size', async () => {
    await createClients(Array.from({ length: 21 }, (_, i) => `Client ${i}`));

    expect(pageSizes(await getAllPages({ limit: 20 }))).toEqual([20, 1]);
  });

  it('uses 20 per page when no limit is given', async () => {
    await createClients(Array.from({ length: 25 }, (_, i) => `Client ${i}`));

    const page = await getPage({});

    expect(page.items).toHaveLength(20);
    expect(page.nextCursor).not.toBeNull();
  });

  it('neither skips nor repeats clients with the same name across a page boundary', async () => {
    const ids = await createClients(Array(7).fill('Same Name'));

    const pages = await getAllPages({ limit: 3 });

    expect(pageSizes(pages)).toEqual([3, 3, 1]);
    expect(allIds(pages)).toEqual(ids); // same name, so ordered by id
  });

  it('pages correctly through accented, mixed-case and Turkish names', async () => {
    // Postgres lower-cases "İ" to "i", JavaScript to "i" + a combining dot. Had the cursor
    // used JavaScript's version, the page after "İstanbul Traders" would skip "istanbul
    // traders" (same Postgres sort key, higher id). The cursor uses Postgres's own sort key.
    await createClients([
      'İstanbul Traders',
      'istanbul traders',
      'Éclair Studio',
      'éclair studio',
      'ALPHA',
      'alpha',
      'Zeta',
      'ẞeta Media',
    ]);

    const pages = await getAllPages({ limit: 1 });

    expect(allIds(pages)).toEqual(await expectedOrder());
  });

  it('pages through search results', async () => {
    await createClients([
      ...Array.from({ length: 30 }, (_, i) => `Blue Ocean ${i}`),
      ...Array.from({ length: 10 }, (_, i) => `Acme ${i}`),
    ]);

    const pages = await getAllPages({ search: 'ocean', limit: 12 });

    expect(pageSizes(pages)).toEqual([12, 12, 6]);
    const names = pages.flatMap((page) => page.items.map((client) => client.name));
    expect(names.every((name) => name.startsWith('Blue Ocean'))).toBe(true);
  });

  it('leaves archived clients out of every page', async () => {
    const ids = await createClients(Array.from({ length: 10 }, (_, i) => `Client ${i}`));
    for (const id of ids.slice(0, 5)) {
      await browser.post(`/api/clients/${id}/archive`);
    }

    const pages = await getAllPages({ limit: 2 });

    expect(allIds(pages)).toEqual(ids.slice(5));
  });

  it('does not repeat clients when one is added mid-way, before the current page', async () => {
    await createClients(['B', 'C', 'D', 'E']);
    const first = await getPage({ limit: 2 }); // B, C

    await createClients(['A']); // sorts before the cursor
    const second = await getPage({ limit: 2, cursor: first.nextCursor! });

    expect(second.items.map((client) => client.name)).toEqual(['D', 'E']);
  });
});

describe('client list query validation', () => {
  const pageSizeMessage = 'Limit must be a whole number from 1 to 100';

  it.each([['0'], ['101'], ['abc'], ['1.5'], ['-1.5'], ['']])(
    'rejects limit=%s with one clear message',
    async (limit) => {
      const res = await browser.get('/api/clients').query({ limit });

      expect(res.status).toBe(400);
      expect(res.body.error.message).toBe(pageSizeMessage);
    },
  );

  it('accepts the largest page size', async () => {
    const res = await browser.get('/api/clients').query({ limit: 100 });

    expect(res.status).toBe(200);
  });

  it.each([
    ['not base64 JSON', 'abc!!!'],
    ['the wrong shape', encode({ name: 'a', id: 1 })],
    ['a negative id', encode(['a', -1])],
    ['an id too large for the database', encode(['a', 99_999_999_999])],
    ['a fractional id', encode(['a', 1.5])],
    ['a NUL character', encode(['a\u0000', 1])],
    ['far too long', 'a'.repeat(1001)],
    ['nothing in it (cursor=)', ''],
  ])('rejects a cursor with %s as a 400, not a 500', async (_case, cursor) => {
    const res = await browser.get('/api/clients').query({ cursor });

    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe(
      'The cursor is invalid. Load the list again from the first page.',
    );
  });

  it.each([
    ['a NUL character, which Postgres cannot handle', 'ac\u0000me'],
    ['another control character', 'ac\u0007me'],
  ])('rejects a search containing %s as a 400, not a 500', async (_case, search) => {
    const res = await browser.get('/api/clients').query({ search });

    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Search contains a character that is not allowed');
  });

  it('gives a usable cursor even after the longest name a client can have', async () => {
    // 'Ⱥ' is 2 bytes in UTF-8 but its lower case 'ⱥ' is 3: the most any allowed character
    // takes up in a cursor. 200 of them is the longest name there is.
    await createClients(['Ⱥ'.repeat(200), 'Ⱥ'.repeat(200)]);

    const first = await getPage({ limit: 1 });
    expect(first.nextCursor!.length).toBeLessThanOrEqual(1000);

    const second = await getPage({ limit: 1, cursor: first.nextCursor! });
    expect(second.items).toHaveLength(1);
    expect(second.items[0]!.id).not.toBe(first.items[0]!.id);
  });
});
