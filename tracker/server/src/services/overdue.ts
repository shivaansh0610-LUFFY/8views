import { withReadOnlySnapshot } from '../db/transaction.js';
import { decodeOverdueCursor, encodeOverdueCursor } from '../lib/cursor.js';
import { todayInUtc } from '../lib/dates.js';
import * as overdueRepo from '../repos/overdue.js';
import type { OverdueClientRow, OverdueTaskRow, OverdueTotals } from '../repos/overdue.js';
import type { OverdueQuery } from '../schemas/overdue.js';

/*
 * The overdue list answers "which clients are we letting down, and what is stuck?"
 *
 * - A task is overdue when it is not done and its due date is before today. Due today is
 *   not overdue yet. Tasks of archived clients are left out; paused clients are included,
 *   because a deadline that has passed is still owed. (The SQL is in repos/overdue.ts.)
 * - "Today" is the day of the person looking, sent by the browser. Without it, today in UTC.
 * - Worst first: the client kept waiting longest (oldest overdue due date), then the one
 *   with the most overdue tasks, then A to Z.
 * - Each client shows its few most overdue tasks, with the unfinished tasks each one needs
 *   (what it may be stuck behind). Both are capped, so the page stays small however much
 *   data one client has; overdueCount and waitingForCount say how many there are in all.
 */

export const OVERDUE_TASKS_SHOWN_PER_CLIENT = 5;
export const WAITING_FOR_SHOWN_PER_TASK = 3;

export type OverdueTask = Omit<OverdueTaskRow, 'clientId'>;

export type OverdueClient = Omit<OverdueClientRow, 'sortKey'> & {
  /** Its most overdue tasks, at most OVERDUE_TASKS_SHOWN_PER_CLIENT of them. */
  tasks: OverdueTask[];
};

export type OverduePage = {
  /** The day "overdue" was measured against. Send it back with the cursor for the next page. */
  today: string;
  /** For the whole agency, not only this page. */
  totals: OverdueTotals;
  items: OverdueClient[];
  /** Pass back as `cursor` to get the next page; null on the last page. */
  nextCursor: string | null;
};

export async function getOverdue(agencyId: number, query: OverdueQuery): Promise<OverduePage> {
  const today = query.today ?? todayInUtc();
  const after = query.cursor !== undefined ? decodeOverdueCursor(query.cursor) : undefined;

  // Three queries, one snapshot: the totals, the clients and their tasks all describe the
  // same moment, even if a task is finished while they run.
  return withReadOnlySnapshot(async (db) => {
    const totals = await overdueRepo.countOverdue(db, agencyId, today);

    // One row more than the page size: if it comes back, there is a next page.
    const rows = await overdueRepo.listOverdueClients(db, agencyId, {
      today,
      after,
      limit: query.limit + 1,
    });
    const pageRows = rows.slice(0, query.limit);

    const tasks = await overdueRepo.listOverdueTasksOfClients(
      db,
      agencyId,
      today,
      pageRows.map((row) => row.id),
      { perClient: OVERDUE_TASKS_SHOWN_PER_CLIENT, waitingForPerTask: WAITING_FOR_SHOWN_PER_TASK },
    );
    const tasksByClient = groupByClient(tasks);

    const lastRow = pageRows.at(-1);
    const hasNextPage = rows.length > query.limit;

    return {
      today,
      totals,
      items: pageRows.map(({ sortKey: _sortKey, ...client }) => ({
        ...client,
        tasks: tasksByClient.get(client.id) ?? [],
      })),
      nextCursor: hasNextPage && lastRow ? encodeOverdueCursor(lastRow) : null,
    };
  });
}

function groupByClient(tasks: OverdueTaskRow[]): Map<number, OverdueTask[]> {
  const byClient = new Map<number, OverdueTask[]>();
  for (const { clientId, ...task } of tasks) {
    const list = byClient.get(clientId) ?? [];
    list.push(task);
    byClient.set(clientId, list);
  }
  return byClient;
}
