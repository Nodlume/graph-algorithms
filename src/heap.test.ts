import { describe, it, expect } from "vitest";
import { MinHeap } from "./heap.js";

interface OpenEntry {
  id: string;
  f: number;
  g: number;
}

const numeric = () => new MinHeap<number>((a, b) => a < b);

function drain<V>(heap: MinHeap<V>): V[] {
  const out: V[] = [];
  while (heap.size > 0) out.push(heap.pop() as V);
  return out;
}

describe("MinHeap", () => {
  it("starts empty and pop returns undefined", () => {
    const heap = numeric();
    expect(heap.size).toBe(0);
    expect(heap.pop()).toBeUndefined();
    expect(heap.size).toBe(0);
  });

  it("tracks size through pushes and pops", () => {
    const heap = numeric();
    heap.push(3);
    heap.push(1);
    heap.push(2);
    expect(heap.size).toBe(3);
    heap.pop();
    expect(heap.size).toBe(2);
  });

  it("pops values in ascending order regardless of insertion order", () => {
    const heap = numeric();
    for (const n of [5, 3, 8, 1, 9, 2, 7, 4, 6, 0]) heap.push(n);
    expect(drain(heap)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("handles duplicates and a single element", () => {
    const heap = numeric();
    heap.push(2);
    expect(heap.pop()).toBe(2);
    expect(heap.pop()).toBeUndefined();

    for (const n of [2, 1, 2, 1, 3, 2]) heap.push(n);
    expect(drain(heap)).toEqual([1, 1, 2, 2, 2, 3]);
  });

  it("supports interleaved push and pop", () => {
    const heap = numeric();
    heap.push(10);
    heap.push(4);
    expect(heap.pop()).toBe(4);
    heap.push(1);
    heap.push(7);
    expect(heap.pop()).toBe(1);
    expect(heap.pop()).toBe(7);
    expect(heap.pop()).toBe(10);
  });

  it("matches a sorted copy for a larger pseudo-random input", () => {
    const heap = numeric();
    let seed = 12345;
    const values: number[] = [];
    for (let i = 0; i < 500; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      values.push(seed % 1000);
    }
    for (const v of values) heap.push(v);
    expect(drain(heap)).toEqual([...values].sort((a, b) => a - b));
  });

  it("honours a custom comparator with an f then higher-g tiebreak, as A* uses", () => {
    const heap = new MinHeap<OpenEntry>((a, b) => a.f < b.f || (a.f === b.f && a.g > b.g));
    heap.push({ id: "a", f: 5, g: 1 });
    heap.push({ id: "b", f: 3, g: 1 });
    heap.push({ id: "c", f: 5, g: 4 });
    heap.push({ id: "d", f: 3, g: 2 });

    expect(drain(heap).map((e) => e.id)).toEqual(["d", "b", "c", "a"]);
  });

  it("works as a max-heap when the comparator is inverted", () => {
    const heap = new MinHeap<number>((a, b) => a > b);
    for (const n of [2, 9, 4]) heap.push(n);
    expect(drain(heap)).toEqual([9, 4, 2]);
  });

  it("returns stale duplicates in priority order (lazy deletion pattern)", () => {
    const heap = new MinHeap<OpenEntry>((a, b) => a.f < b.f);
    heap.push({ id: "x", f: 10, g: 0 });
    heap.push({ id: "x", f: 4, g: 0 });
    expect(heap.pop()).toMatchObject({ id: "x", f: 4 });
    expect(heap.pop()).toMatchObject({ id: "x", f: 10 });
  });
});
