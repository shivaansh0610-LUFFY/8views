/** The list on screen: the items loaded so far, and where it continues (null at the end). */
export type LoadedList<T> = {
  items: T[];
  nextCursor: string | null;
};

/**
 * Adds a page that "Load more" fetched to the list on screen, but only if the screen still
 * shows the very list that "Load more" was clicked on (`requestedFrom`). Otherwise it
 * changes nothing. The list on screen is a different one when, while the page was loading:
 * - a new search was typed (the page belongs to the old search);
 * - the list was loaded again, say after adding a client (the page may have been read
 *   before that change, and continuing from it could skip the new client);
 * - the same page already arrived once.
 *
 * A client renamed between two pages can come back in a later page; it is shown only once.
 *
 * Anything else the list carries (the overdue list's totals and date) stays as the first
 * page had it.
 */
export function appendPage<T extends { id: number }, List extends LoadedList<T>>(
  current: List,
  page: LoadedList<T>,
  requestedFrom: List,
): List {
  if (current !== requestedFrom) return current;

  const shownIds = new Set(current.items.map((item) => item.id));
  return {
    ...current,
    items: [...current.items, ...page.items.filter((item) => !shownIds.has(item.id))],
    nextCursor: page.nextCursor,
  };
}
