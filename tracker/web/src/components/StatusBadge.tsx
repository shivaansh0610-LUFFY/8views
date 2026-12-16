import {
  CLIENT_STATUS_LABELS,
  TASK_STATUS_LABELS,
  type ClientStatus,
  type TaskStatus,
} from '../types';

export function ClientStatusBadge({ status }: { status: ClientStatus }) {
  return <span className={`badge badge-${status}`}>{CLIENT_STATUS_LABELS[status]}</span>;
}

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  return <span className={`badge badge-${status}`}>{TASK_STATUS_LABELS[status]}</span>;
}
