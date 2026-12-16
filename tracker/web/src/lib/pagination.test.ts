import { describe, expect, it } from 'vitest';
import { appendPage, type LoadedList } from './pagination';

const onScreen: LoadedList<string> = { search: 'acme', items: ['a', 'b'], nextCursor: 'cursor-1' };

describe('appendPage', () => {
  it('adds the next page and moves the cursor on', () => {
    const result = appendPage(
      onScreen,
      { items: ['c', 'd'], nextCursor: 'cursor-2' },
      { search: 'acme', cursor: 'cursor-1' },
    );

    expect(result).toEqual({ search: 'acme', items: ['a', 'b', 'c', 'd'], nextCursor: 'cursor-2' });
  });

  it('marks the end of the list when the last page arrives', () => {
    const result = appendPage(
      onScreen,
      { items: ['c'], nextCursor: null },
      { search: 'acme', cursor: 'cursor-1' },
    );

    expect(result.nextCursor).toBeNull();
  });

  it('ignores a page requested for a different search', () => {
    // "Load more" was clicked for "acm", then the user finished typing "acme".
    const result = appendPage(
      onScreen,
      { items: ['x'], nextCursor: null },
      { search: 'acm', cursor: 'cursor-1' },
    );

    expect(result).toBe(onScreen);
  });

  it('ignores the same page arriving twice', () => {
    const page = { items: ['c', 'd'], nextCursor: 'cursor-2' };
    const requestedFor = { search: 'acme', cursor: 'cursor-1' };

    const once = appendPage(onScreen, page, requestedFor);
    const twice = appendPage(once, page, requestedFor);

    expect(twice.items).toEqual(['a', 'b', 'c', 'd']);
  });
});
