/** "taskId needs dependsOnTaskId": taskId cannot start until dependsOnTaskId is done. */
export type DependencyLink = { taskId: number; dependsOnTaskId: number };

/**
 * Follows "needs" links from task `from` and returns a chain of tasks that leads to task
 * `to`: [from, ..., to], each needing the next. Returns null if `to` cannot be reached.
 *
 * Used to refuse loops. Adding "A needs B" makes a loop exactly when B already leads to A
 * (B needs ... needs A), so the service asks findDependencyChain(links, B, A).
 *
 * Depth-first search, with its own stack instead of recursion, so a chain of many
 * thousands of tasks cannot overflow the call stack. Each task is visited at most once:
 * O(tasks + links) time and memory.
 */
export function findDependencyChain(
  links: DependencyLink[],
  from: number,
  to: number,
): number[] | null {
  const needs = new Map<number, number[]>();
  for (const { taskId, dependsOnTaskId } of links) {
    const list = needs.get(taskId);
    if (list) list.push(dependsOnTaskId);
    else needs.set(taskId, [dependsOnTaskId]);
  }

  // For each task reached: the task we reached it from. Also marks it as visited.
  const reachedFrom = new Map<number, number | null>([[from, null]]);
  const toVisit = [from];

  while (toVisit.length > 0) {
    const task = toVisit.pop()!;
    if (task === to) return chainEndingAt(to, reachedFrom);

    for (const next of needs.get(task) ?? []) {
      if (reachedFrom.has(next)) continue; // already visited, or already waiting to be
      reachedFrom.set(next, task);
      toVisit.push(next);
    }
  }
  return null;
}

/** Walks back from `task` to the start of the search, then puts the chain in order. */
function chainEndingAt(task: number, reachedFrom: Map<number, number | null>): number[] {
  const chain: number[] = [];
  for (let current: number | null = task; current !== null; current = reachedFrom.get(current)!) {
    chain.push(current);
  }
  return chain.reverse();
}
