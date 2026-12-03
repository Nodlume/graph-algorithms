import { describe, it, expect } from "vitest";
import { Graph } from "@quokkaquery/graph";
import { kruskal, prim } from "./spanning-tree.js";

function build(directed: boolean, ids: string[], edges: [string, string, number][]) {
  const g = new Graph<string>({ directed });
  for (const id of ids) g.addNode(id, "");
  for (const [a, b, w] of edges) g.addEdge(a, b, w);
  return g;
}

const total = (es: { weight: number }[]) => es.reduce((s, e) => s + e.weight, 0);

const touched = (es: { from: string | number; to: string | number }[]) =>
  new Set(es.flatMap((e) => [String(e.from), String(e.to)]));

// Classic example: MST weight 1+2+3+5 = 11 over 5 nodes.
const ids = ["a", "b", "c", "d", "e"];
const edges: [string, string, number][] = [
  ["a", "b", 1],
  ["b", "c", 2],
  ["a", "c", 4],
  ["c", "d", 3],
  ["b", "d", 7],
  ["d", "e", 5],
  ["c", "e", 9],
];

describe("kruskal", () => {
  it("returns an empty tree for an empty graph and for a graph with no edges", () => {
    expect(kruskal(new Graph<string>({ directed: false }))).toEqual([]);
    expect(kruskal(build(false, ["a", "b"], []))).toEqual([]);
  });

  it("selects the minimum-weight spanning edges, sorted by weight", () => {
    const mst = kruskal(build(false, ids, edges));

    expect(mst.map((e) => e.weight)).toEqual([1, 2, 3, 5]);
    expect(total(mst)).toBe(11);
    expect(touched(mst)).toEqual(new Set(ids));
  });

  it("skips edges that would close a cycle", () => {
    const g = build(false, ["a", "b", "c"], [["a", "b", 1], ["b", "c", 1], ["a", "c", 1]]);

    expect(kruskal(g)).toHaveLength(2);
  });

  it("returns a spanning forest for a disconnected graph", () => {
    const g = build(
      false,
      ["a", "b", "c", "d", "lonely"],
      [["a", "b", 3], ["c", "d", 1]]
    );
    const mst = kruskal(g);

    expect(mst.map((e) => e.weight)).toEqual([1, 3]);
    expect(touched(mst).has("lonely")).toBe(false);
  });

  it("treats directed edges as undirected", () => {
    const g = build(true, ["a", "b", "c"], [["a", "b", 1], ["c", "b", 2], ["a", "c", 10]]);

    expect(total(kruskal(g))).toBe(3);
  });
});

describe("prim", () => {
  it("returns an empty tree for an empty graph", () => {
    expect(prim(new Graph<string>({ directed: false }))).toEqual([]);
  });

  it("returns an empty tree for a single node", () => {
    expect(prim(build(false, ["a"], []))).toEqual([]);
  });

  it("finds the same minimum total weight as kruskal", () => {
    const g = build(false, ids, edges);
    const mst = prim(g);

    expect(mst).toHaveLength(ids.length - 1);
    expect(total(mst)).toBe(total(kruskal(g)));
    expect(touched(mst)).toEqual(new Set(ids));
  });

  it("yields the same total weight regardless of the start node", () => {
    const g = build(false, ids, edges);

    for (const start of ids) {
      expect(total(prim(g, start))).toBe(11);
    }
  });

  it("adds edges in the order they join the tree, beginning at the start node", () => {
    const g = build(false, ["a", "b", "c"], [["a", "b", 5], ["b", "c", 1], ["a", "c", 9]]);
    const mst = prim(g, "a");

    expect(mst.map((e) => e.weight)).toEqual([5, 1]);
  });

  it("only spans the start node's component on a disconnected graph", () => {
    const g = build(
      false,
      ["a", "b", "c", "d"],
      [["a", "b", 2], ["c", "d", 1]]
    );
    const mst = prim(g, "a");

    expect(mst).toHaveLength(1);
    expect(touched(mst)).toEqual(new Set(["a", "b"]));
  });

  it("defaults to the first node id when no start is given", () => {
    const g = build(false, ["x", "y", "z"], [["y", "z", 1], ["x", "y", 4]]);
    const mst = prim(g);

    expect(mst.map((e) => e.weight)).toEqual([4, 1]);
  });

  it("follows edge direction on directed graphs", () => {
    const g = build(true, ["a", "b", "c"], [["a", "b", 1], ["c", "a", 1]]);

    expect(prim(g, "a").map((e) => [e.from, e.to])).toEqual([["a", "b"]]);
  });
});
