import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { signUp, type Browser } from './helpers.js';

const app = createApp();
let browser: Browser;

beforeEach(async () => {
  browser = await signUp(app);
});

type TaskStatus = 'todo' | 'in_progress' | 'done';
type OverdueTask = {
  id: number;
  title: string;
  dueDate: string;
  daysOverdue: number;
  waitingForCount: number;
  waitingFor: { title: string }[];
};
type OverdueClient = { id: number; name: string; status: string; overdueCount: number; oldestDueDate: string; tasks: OverdueTask[] };

async function addClient(name: string, status: 'active' | 'paused' = 'active'): Promise<number> {
  const res = await browser.post('/api/clients').send({ name, status });
  expect(res.status).toBe(201);
  return res.body.id;
}

async function addTask(clientId: number, title: string, dueDate: string, status: TaskStatus = 'todo'): Promise<number> {
  const res = await browser.post(`/api/clients/${clientId}/tasks`).send({ title, dueDate, status });
  expect(res.status).toBe(201);
  return res.body.id;
}

function getOverdue(query: Record<string, string | number> = {}) {
  return browser.get('/api/overdue').query(query);
}

const names = (items: OverdueClient[]) => items.map((client) => client.name);
const titles = (tasks: OverdueTask[]) => tasks.map((task) => task.title);

describe('which tasks are overdue', () => {
  it('lists tasks that are not done and were due before today, and nothing else', async () => {
    const acme = await addClient('Acme');
    await addTask(acme, 'Due yesterday, to do', '2027-01-09');
    await addTask(acme, 'Due yesterday, in progress', '2027-01-09', 'in_progress');
    await addTask(acme, 'Due today', '2027-01-10');
    await addTask(acme, 'Late but done', '2027-01-01', 'done');
    await addTask(acme, 'Due tomorrow', '2027-01-11');

    const res = await getOverdue({ today: '2027-01-10' });

    expect(res.status).toBe(200);
    expect(res.body.today).toBe('2027-01-10');
    expect(res.body.totals).toEqual({ clients: 1, tasks: 2 });
    expect(res.body.items).toEqual([
      {
        id: acme,
        name: 'Acme',
        status: 'active',
        overdueCount: 2,
        oldestDueDate: '2027-01-09',
        tasks: [
          expect.objectContaining({ title: 'Due yesterday, to do', status: 'todo', daysOverdue: 1, waitingFor: [] }),
          expect.objectContaining({ title: 'Due yesterday, in progress', status: 'in_progress', daysOverdue: 1 }),
        ],
      },
    ]);
    expect(res.body.nextCursor).toBeNull();
  });

  it('measures against the day the browser sends, not the server clock', async () => {
    await addTask(await addClient('Acme'), 'Report', '2030-06-15');

    const onTheDay = await getOverdue({ today: '2030-06-15' });
    const dayAfter = await getOverdue({ today: '2030-06-16' });
    const monthAfter = await getOverdue({ today: '2030-07-15' });

    expect(onTheDay.body.items).toEqual([]);
    expect(dayAfter.body.items[0].tasks[0].daysOverdue).toBe(1);
    expect(monthAfter.body.items[0].tasks[0].daysOverdue).toBe(30);
  });

  it('counts days across a leap day and a year end', async () => {
    await addTask(await addClient('Acme'), 'Report', '2028-02-28');

    const res = await getOverdue({ today: '2029-01-01' });

    // 2028 is a leap year: 1 day left in February after the 28th, 306 in March–December, + 1.
    expect(res.body.items[0].tasks[0].daysOverdue).toBe(308);
  });

  it('uses today in UTC when no date is sent, not the server’s local date', async () => {
    const acme = await addClient('Acme');
    for (const day of ['16', '17', '18']) await addTask(acme, `Due ${day}`, `2026-12-${day}`);

    // Half an hour either side of midnight UTC. In any time zone but UTC, the local date
    // differs from the UTC date at one of these two moments (in India, at the first).
    const moments = [
      { now: '2026-12-17T23:30:00Z', utcDate: '2026-12-17', overdue: ['Due 16'] },
      { now: '2026-12-18T00:30:00Z', utcDate: '2026-12-18', overdue: ['Due 16', 'Due 17'] },
    ];
    for (const { now, utcDate, overdue } of moments) {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(now));
      try {
        const res = await getOverdue();

        expect(res.body.today).toBe(utcDate);
        expect(titles(res.body.items[0].tasks)).toEqual(overdue);
      } finally {
        vi.useRealTimers();
      }
    }
  });

  it('runs in a time zone where that test proves something', () => {
    // Guard: if this fails, TZ is not set (see vitest.config.ts) and the test above could
    // pass with the local date.
    expect(new Date('2026-12-17T23:30:00Z').getDate()).toBe(18);
  });

  it('leaves out archived clients and includes paused ones, with their status', async () => {
    const archived = await addClient('Archived Co');
    await addTask(archived, 'Hidden', '2027-01-01');
    await browser.post(`/api/clients/${archived}/archive`).expect(204);
    await addTask(await addClient('Paused Co', 'paused'), 'Still owed', '2027-01-01');

    const res = await getOverdue({ today: '2027-01-10' });

    expect(res.body.totals).toEqual({ clients: 1, tasks: 1 });
    expect(res.body.items).toEqual([expect.objectContaining({ name: 'Paused Co', status: 'paused' })]);
  });

  it('answers with zero totals and an empty list when nothing is overdue', async () => {
    await addTask(await addClient('Acme'), 'Done', '2027-01-01', 'done');

    const res = await getOverdue({ today: '2027-01-10' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ today: '2027-01-10', totals: { clients: 0, tasks: 0 }, items: [], nextCursor: null });
  });
});

describe('order', () => {
  it('puts the client kept waiting longest first, then the most overdue tasks, then A to Z, then id', async () => {
    // Created in an order that matches none of the rules, so sorting by creation would fail.
    const twinB = await addClient('Twin');
    await addTask(twinB, 'Task', '2027-01-05');
    await addTask(await addClient('beta'), 'Task', '2027-01-05');
    const many = await addClient('Many');
    for (const day of ['05', '07', '08']) await addTask(many, `Task ${day}`, `2027-01-${day}`);
    await addTask(await addClient('Alpha'), 'Task', '2027-01-05');
    const twinA = await addClient('Twin');
    await addTask(twinA, 'Task', '2027-01-05');
    await addTask(await addClient('Zed'), 'Oldest', '2027-01-01');

    const res = await getOverdue({ today: '2027-01-10' });

    expect(names(res.body.items)).toEqual(['Zed', 'Many', 'Alpha', 'beta', 'Twin', 'Twin']);
    // Same date, same count, same name: the lower id first.
    expect(res.body.items.slice(4).map((client: OverdueClient) => client.id)).toEqual([twinB, twinA]);
  });

  it('shows at most 5 tasks per client, the most overdue ones, and counts them all', async () => {
    const acme = await addClient('Acme');
    for (const day of ['07', '01', '06', '02', '05', '03', '04']) await addTask(acme, `Due ${day}`, `2027-01-${day}`);

    const res = await getOverdue({ today: '2027-01-10' });
    const [client] = res.body.items as OverdueClient[];

    expect(client!.overdueCount).toBe(7);
    expect(client!.oldestDueDate).toBe('2027-01-01');
    expect(titles(client!.tasks)).toEqual(['Due 01', 'Due 02', 'Due 03', 'Due 04', 'Due 05']);
  });
});

describe('pages', () => {
  it('lists every client exactly once across pages, with ties at the page boundaries', async () => {
    // Pairs that tie on date and count, and a pair that ties on everything but id.
    const clients: [string, string[]][] = [
      ['Delta', ['2027-01-02']],
      ['Bravo', ['2027-01-01', '2027-01-03']],
      ['Alpha', ['2027-01-01']],
      ['Echo', ['2027-01-02']],
      ['Same', ['2027-01-04']],
      ['Same', ['2027-01-04']],
      ['Charlie', ['2027-01-01']],
    ];
    for (const [name, dueDates] of clients) {
      const id = await addClient(name);
      for (const dueDate of dueDates) await addTask(id, 'Task', dueDate);
    }
    const all = (await getOverdue({ today: '2027-01-10', limit: 100 })).body.items as OverdueClient[];

    const paged: OverdueClient[] = [];
    let cursor: string | null = null;
    do {
      const res = await getOverdue({ today: '2027-01-10', limit: 2, ...(cursor ? { cursor } : {}) });
      expect(res.status).toBe(200);
      expect(res.body.totals).toEqual({ clients: 7, tasks: 8 });
      paged.push(...res.body.items);
      cursor = res.body.nextCursor;
    } while (cursor);

    expect(names(all)).toEqual(['Bravo', 'Alpha', 'Charlie', 'Delta', 'Echo', 'Same', 'Same']);
    expect(paged.map((client) => client.id)).toEqual(all.map((client) => client.id));
  });

  it('has no next page when the last page is exactly full', async () => {
    for (const name of ['A', 'B']) await addTask(await addClient(name), 'Task', '2027-01-01');

    const res = await getOverdue({ today: '2027-01-10', limit: 2 });

    expect(res.body.items).toHaveLength(2);
    expect(res.body.nextCursor).toBeNull();
  });

  it.each([
    ['not base64 JSON', 'not-a-cursor'],
    ['a client-list cursor', Buffer.from(JSON.stringify(['acme', 1])).toString('base64url')],
    ['an impossible date', Buffer.from(JSON.stringify(['2027-02-30', 1, 'acme', 1])).toString('base64url')],
    ['a count of 0', Buffer.from(JSON.stringify(['2027-01-01', 0, 'acme', 1])).toString('base64url')],
    ['a fractional id', Buffer.from(JSON.stringify(['2027-01-01', 1, 'acme', 1.5])).toString('base64url')],
  ])('rejects a cursor that is %s with a 400', async (_case, cursor) => {
    const res = await getOverdue({ today: '2027-01-10', cursor });

    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('The cursor is invalid. Load the list again from the first page.');
  });
});

describe('the date sent as today', () => {
  it.each([
    ['a day that does not exist', '2027-02-30'],
    ['another format', '10/01/2027'],
    ['a word', 'yesterday'],
    ['empty', ''],
  ])('is refused when it is %s', async (_case, today) => {
    const res = await getOverdue({ today });

    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Today must be a real date in YYYY-MM-DD format, for example 2026-12-31');
  });

  it('is refused when sent twice', async () => {
    const res = await browser.get('/api/overdue?today=2027-01-01&today=2027-01-02');

    expect(res.status).toBe(400);
  });
});

describe('waiting for', () => {
  it('shows the unfinished tasks an overdue task needs, whether or not they are overdue themselves', async () => {
    const acme = await addClient('Acme');
    const brief = await addTask(acme, 'Brief', '2027-01-02');
    const research = await addTask(acme, 'Research', '2027-01-01', 'done');
    const approval = await addTask(acme, 'Approval', '2027-01-20');
    const design = await addTask(acme, 'Design', '2027-01-03');
    for (const needed of [approval, research, brief]) {
      expect((await browser.put(`/api/tasks/${design}/dependencies/${needed}`)).status).toBe(200);
    }

    const res = await getOverdue({ today: '2027-01-10' });
    const tasks = (res.body.items as OverdueClient[])[0]!.tasks;

    expect(titles(tasks)).toEqual(['Brief', 'Design']);
    expect(tasks[0]!.waitingFor).toEqual([]);
    expect(tasks[0]!.waitingForCount).toBe(0);
    // Soonest due first; Research is done, so it is not waited for.
    expect(tasks[1]!.waitingFor).toEqual([
      { id: brief, title: 'Brief', dueDate: '2027-01-02', status: 'todo' },
      { id: approval, title: 'Approval', dueDate: '2027-01-20', status: 'todo' },
    ]);
    expect(tasks[1]!.waitingForCount).toBe(2);
  });

  it('shows at most 3 of the tasks one task waits for, the soonest due, and counts them all', async () => {
    const acme = await addClient('Acme');
    const launch = await addTask(acme, 'Launch', '2027-01-01');
    // Created out of order, so creation order would give the wrong three.
    for (const day of ['25', '21', '24', '22', '23']) {
      const needed = await addTask(acme, `Needed ${day}`, `2027-01-${day}`);
      expect((await browser.put(`/api/tasks/${launch}/dependencies/${needed}`)).status).toBe(200);
    }
    const finished = await addTask(acme, 'Finished', '2027-01-20', 'done');
    await browser.put(`/api/tasks/${launch}/dependencies/${finished}`).expect(200);

    const res = await getOverdue({ today: '2027-01-10' });
    const [task] = (res.body.items as OverdueClient[])[0]!.tasks;

    expect(task!.waitingForCount).toBe(5);
    expect(task!.waitingFor.map((needed) => needed.title)).toEqual(['Needed 21', 'Needed 22', 'Needed 23']);
  });
});
