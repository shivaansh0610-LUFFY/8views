/** The logged-in user and their agency, as the API returns it. */
export type Account = {
  user: { id: number; email: string };
  agency: { id: number; name: string };
};

export type ClientStatus = 'active' | 'paused';
export type TaskStatus = 'todo' | 'in_progress' | 'done';

export type Client = {
  id: number;
  name: string;
  status: ClientStatus;
  createdAt: string;
  updatedAt: string;
};

/** One page of the client list, as the API returns it. */
export type ClientPage = {
  items: Client[];
  /** Pass back to get the next page; null on the last page. */
  nextCursor: string | null;
};

export type Task = {
  id: number;
  clientId: number;
  title: string;
  /** A calendar day, 'YYYY-MM-DD'. */
  dueDate: string;
  status: TaskStatus;
  /** Ids of the tasks this one needs (same client): it cannot start until they are done. */
  dependsOn: number[];
  createdAt: string;
  updatedAt: string;
};

/** A task that an overdue task needs and that is not done yet. */
export type WaitingForTask = Pick<Task, 'id' | 'title' | 'dueDate' | 'status'>;

export type OverdueTask = Pick<Task, 'id' | 'title' | 'dueDate' | 'status'> & {
  /** Whole days since it was due: 1 when it was due yesterday. */
  daysOverdue: number;
  /** How many unfinished tasks it needs: what it may be stuck behind. */
  waitingForCount: number;
  /** The first of those, soonest due first: at most 3, so possibly fewer than waitingForCount. */
  waitingFor: WaitingForTask[];
};

/** A client with overdue tasks, as the overdue list shows it. */
export type OverdueClient = Pick<Client, 'id' | 'name' | 'status'> & {
  /** How many of its tasks are overdue, in all. */
  overdueCount: number;
  oldestDueDate: string;
  /** Its most overdue tasks: at most 5, so possibly fewer than overdueCount. */
  tasks: OverdueTask[];
};

/** One page of the overdue list, as the API returns it. */
export type OverduePage = {
  /** The day the list was measured against: the same for every page. */
  today: string;
  /** For the whole agency, not only this page. */
  totals: { clients: number; tasks: number };
  items: OverdueClient[];
  nextCursor: string | null;
};

export const CLIENT_STATUS_LABELS: Record<ClientStatus, string> = {
  active: 'Active',
  paused: 'Paused',
};

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: 'To do',
  in_progress: 'In progress',
  done: 'Done',
};
