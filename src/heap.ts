/**
 * Array-backed binary min-heap, not exported from the package. Serves as the
 * open list for A* so push and pop are O(log n) instead of a full re-sort.
 * Has no decrease-key operation; callers push a fresh entry when a priority
 * improves and skip stale entries when they are popped (lazy deletion).
 */
export class MinHeap<V> {
  private readonly items: V[] = [];

  /** @param less - Returns true when `a` should be popped before `b`. */
  constructor(private readonly less: (a: V, b: V) => boolean) {}

  get size(): number {
    return this.items.length;
  }

  push(value: V): void {
    const items = this.items;
    items.push(value);
    let i = items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!this.less(items[i], items[parent])) break;
      [items[i], items[parent]] = [items[parent], items[i]];
      i = parent;
    }
  }

  /** Removes and returns the smallest value, or undefined when empty. */
  pop(): V | undefined {
    const items = this.items;
    if (items.length === 0) return undefined;
    const top = items[0];
    const last = items.pop()!;
    if (items.length > 0) {
      items[0] = last;
      let i = 0;
      for (;;) {
        const left = 2 * i + 1;
        const right = left + 1;
        let smallest = i;
        if (left < items.length && this.less(items[left], items[smallest])) smallest = left;
        if (right < items.length && this.less(items[right], items[smallest])) smallest = right;
        if (smallest === i) break;
        [items[i], items[smallest]] = [items[smallest], items[i]];
        i = smallest;
      }
    }
    return top;
  }
}
