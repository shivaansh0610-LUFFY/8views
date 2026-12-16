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

export const CLIENT_STATUS_LABELS: Record<ClientStatus, string> = {
  active: 'Active',
  paused: 'Paused',
};

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: 'To do',
  in_progress: 'In progress',
  done: 'Done',
};
