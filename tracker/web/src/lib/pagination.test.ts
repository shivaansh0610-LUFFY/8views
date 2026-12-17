import { describe, expect, it } from 'vitest';
import { appendPage, type LoadedList } from './pagination';

type Item = { id: number };
const items = (...ids: number[]): Item[] => ids.map((id) => ({ id }));

const onScreen: LoadedList<Item> = { items: items(1, 2), nextCursor: 'cursor-1' };

describe('appendPage', () => {
  it('adds the next page and moves the cursor on', () => {
    const result = appendPage(onScreen, { items: items(3, 4), nextCursor: 'cursor-2' }, onScreen);

    expect(result).toEqual({ items: items(1, 2, 3, 4), nextCursor: 'cursor-2' });
  });

  it('marks the end of the list when the last page arrives', () => {
    const result = appendPage(onScreen, { items: items(3), nextCursor: null }, onScreen);

    expect(result.nextCursor).toBeNull();
  });

  it('ignores a page requested from a list that is no longer on screen', () => {
    // "Load more" was clicked, then a new search was typed, or a client was added and the
    // list loaded again. Even with the same next cursor, it is not the same list.
    const reloaded: LoadedList<Item> = { items: items(1, 2), nextCursor: 'cursor-1' };

    const result = appendPage(reloaded, { items: items(3), nextCursor: null }, onScreen);

    expect(result).toBe(reloaded);
  });

  it('keeps what else the list on screen carries, such as totals', () => {
    const withTotals = { ...onScreen, totals: { clients: 4 } };

    const result = appendPage(withTotals, { items: items(3), nextCursor: null }, withTotals);

    expect(result).toEqual({ items: items(1, 2, 3), nextCursor: null, totals: { clients: 4 } });
  });

  it('ignores the same page arriving twice', () => {
    const page = { items: items(3, 4), nextCursor: 'cursor-2' };

    const once = appendPage(onScreen, page, onScreen);
    const twice = appendPage(once, page, onScreen);

    expect(twice.items).toEqual(items(1, 2, 3, 4));
  });

  it('shows a client only once if it comes back in a later page', () => {
    // Client 2 was renamed from "B…" to "Z…" after the first page loaded.
    const result = appendPage(onScreen, { items: items(3, 2), nextCursor: null }, onScreen);

    expect(result.items).toEqual(items(1, 2, 3));
  });
});
