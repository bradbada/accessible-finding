/**
 * Binary min-heap priority queue for Dijkstra's algorithm.
 *
 * Uses the "lazy deletion" strategy: duplicate entries are allowed and
 * stale ones are simply skipped on extraction.  This avoids the
 * complexity of a decrease-key operation while keeping the same
 * asymptotic performance for sparse graphs.
 */

export interface PQEntry<T> {
  priority: number;
  value: T;
}

export class MinPriorityQueue<T> {
  private heap: PQEntry<T>[] = [];

  /** Number of entries (including possible stale duplicates). */
  get size(): number {
    return this.heap.length;
  }

  get isEmpty(): boolean {
    return this.heap.length === 0;
  }

  /** Insert a value with the given priority (lower = extracted first). */
  insert(value: T, priority: number): void {
    this.heap.push({ priority, value });
    this.bubbleUp(this.heap.length - 1);
  }

  /** Remove and return the entry with the lowest priority. */
  extractMin(): PQEntry<T> | undefined {
    if (this.isEmpty) return undefined;

    const min = this.heap[0];
    const last = this.heap.pop()!;
    if (this.heap.length > 0) {
      this.heap[0] = last;
      this.sinkDown(0);
    }
    return min;
  }

  /** Peek at the minimum without removing it. */
  peekMin(): PQEntry<T> | undefined {
    return this.heap[0];
  }

  // ── internal helpers ──────────────────────────────────────

  private bubbleUp(i: number): void {
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.heap[i].priority >= this.heap[parent].priority) break;
      this.swap(i, parent);
      i = parent;
    }
  }

  private sinkDown(i: number): void {
    const n = this.heap.length;
    // eslint-disable-next-line no-constant-condition
    while (true) {
      let smallest = i;
      const left = 2 * i + 1;
      const right = 2 * i + 2;
      if (left < n && this.heap[left].priority < this.heap[smallest].priority) {
        smallest = left;
      }
      if (right < n && this.heap[right].priority < this.heap[smallest].priority) {
        smallest = right;
      }
      if (smallest === i) break;
      this.swap(i, smallest);
      i = smallest;
    }
  }

  private swap(a: number, b: number): void {
    [this.heap[a], this.heap[b]] = [this.heap[b], this.heap[a]];
  }
}
