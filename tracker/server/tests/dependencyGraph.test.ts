import { describe, expect, it } from 'vitest';
import { findDependencyChain, type DependencyLink } from '../src/lib/dependencyGraph.js';

/** "1>2" means task 1 needs task 2. */
const links = (...pairs: string[]): DependencyLink[] =>
  pairs.map((pair) => {
    const [taskId, dependsOnTaskId] = pair.split('>').map(Number) as [number, number];
    return { taskId, dependsOnTaskId };
  });

describe('findDependencyChain', () => {
  it('finds nothing when there are no links', () => {
    expect(findDependencyChain([], 1, 2)).toBeNull();
  });

  it('finds a direct link', () => {
    expect(findDependencyChain(links('1>2'), 1, 2)).toEqual([1, 2]);
  });

  it('only follows links in their direction', () => {
    // 1 needs 2, so adding "2 needs 1" is a loop (2 → 1 → 2), but adding "1 needs 2" again is not.
    expect(findDependencyChain(links('1>2'), 2, 1)).toBeNull();
  });

  it('finds a longer chain, in order', () => {
    expect(findDependencyChain(links('1>2', '2>3', '3>4'), 1, 4)).toEqual([1, 2, 3, 4]);
  });

  it('does not report a loop for a diamond (two paths to one task)', () => {
    // 1 needs 2 and 3, both need 4: no loop anywhere, so 4 never leads back to 1.
    const diamond = links('1>2', '1>3', '2>4', '3>4');

    expect(findDependencyChain(diamond, 4, 1)).toBeNull();
    expect(findDependencyChain(diamond, 1, 4)).toHaveLength(3);
  });

  it('ignores links that lead elsewhere', () => {
    expect(findDependencyChain(links('1>2', '1>9', '9>8', '2>3'), 1, 3)).toEqual([1, 2, 3]);
  });

  it('stops on a loop that is already there instead of running forever', () => {
    // Cannot be created through the API, but the search must still end.
    expect(findDependencyChain(links('1>2', '2>1'), 1, 3)).toBeNull();
  });

  it('handles a chain of 100,000 tasks without overflowing the call stack', () => {
    const longChain = Array.from({ length: 100_000 }, (_, i) => ({ taskId: i, dependsOnTaskId: i + 1 }));

    expect(findDependencyChain(longChain, 0, 100_000)).toHaveLength(100_001);
    expect(findDependencyChain(longChain, 100_000, 0)).toBeNull();
  });
});
