/** The list on screen: which search it is for, the items loaded so far, where it continues. */
export type LoadedList<T> = {
  search: string;
  items: T[];
  nextCursor: string | null;
};

/**
 * Adds a newly loaded page to the list on screen, but only if the screen still shows the
 * list the page was requested for: the same search, still ending where the request started.
 *
 * Otherwise it changes nothing. That covers a search typed while "Load more" was loading
 * (the page belongs to the old search) and the same page arriving twice.
 */
export function appendPage<T>(
  current: LoadedList<T>,
  page: { items: T[]; nextCursor: string | null },
  requestedFor: { search: string; cursor: string },
): LoadedList<T> {
  const stillShowingThatList =
    current.search === requestedFor.search && current.nextCursor === requestedFor.cursor;
  if (!stillShowingThatList) return current;

  return {
    search: current.search,
    items: [...current.items, ...page.items],
    nextCursor: page.nextCursor,
  };
}
