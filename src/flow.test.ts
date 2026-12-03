import { describe, it, expect } from "vitest";
import { Graph } from "@quokkaquery/graph";
import { maxFlow } from "./flow.js";

function build(ids: string[], edges: [string, string, number][]) {
  const g = new Graph<string>({ directed: true });
  for (const id of ids) g.addNode(id, "");
  for (const [a, b, w] of edges) g.addEdge(a, b, w);
  return g;
}

describe("maxFlow", () => {
  it("saturates a single edge", () => {
    const result = maxFlow(build(["s", "t"], [["s", "t", 7]]), "s", "t");
    expect(result.maxFlow).toBe(7);
    expect(result.flow.get("s->t")).toBe(7);
  });

  it("is limited by the bottleneck along a chain", () => {
    const g = build(["s", "a", "t"], [["s", "a", 5], ["a", "t", 3]]);
    const result = maxFlow(g, "s", "t");
    expect(result.maxFlow).toBe(3);
    expect(result.flow.get("s->a")).toBe(3);
    expect(result.flow.get("a->t")).toBe(3);
  });

  it("sums flow over parallel routes", () => {
    const g = build(
      ["s", "a", "b", "t"],
      [["s", "a", 4], ["a", "t", 4], ["s", "b", 6], ["b", "t", 6]]
    );
    expect(maxFlow(g, "s", "t").maxFlow).toBe(10);
  });

  it("solves the classic network and keeps per-edge flow within capacity and conserved", () => {
    const edges: [string, string, number][] = [
      ["s", "a", 10], ["s", "b", 10], ["a", "b", 2], ["a", "t", 8], ["b", "t", 10],
    ];
    const g = build(["s", "a", "b", "t"], edges);
    const result = maxFlow(g, "s", "t");
    expect(result.maxFlow).toBe(18);

    for (const [u, v, cap] of edges) {
      const f = result.flow.get(`${u}->${v}`) ?? 0;
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThanOrEqual(cap);
    }
    const f = (k: string) => result.flow.get(k) ?? 0;
    expect(f("s->a") + f("s->b")).toBe(18);
    expect(f("a->t") + f("b->t")).toBe(18);
    expect(f("s->a")).toBe(f("a->b") + f("a->t"));
  });

  it("reroutes flow through residual back-edges when a first path blocks the optimum", () => {
    // The shortest path s->a->b->t is found first; reaching 2 requires cancelling a->b.
    const g = build(
      ["s", "a", "b", "t"],
      [["s", "a", 1], ["a", "b", 1], ["b", "t", 1], ["s", "b", 1], ["a", "t", 1]]
    );
    const result = maxFlow(g, "s", "t");
    expect(result.maxFlow).toBe(2);
    expect(result.flow.has("a->b")).toBe(false);
  });

  it("returns zero flow and an empty map when the sink is unreachable", () => {
    const g = build(["s", "a", "t"], [["s", "a", 5]]);
    const result = maxFlow(g, "s", "t");
    expect(result.maxFlow).toBe(0);
    expect(result.flow.size).toBe(0);
  });

  it("does not use edges against their direction", () => {
    const g = build(["s", "t"], [["t", "s", 9]]);
    expect(maxFlow(g, "s", "t").maxFlow).toBe(0);
  });

  it("omits zero-flow edges from the flow map", () => {
    const g = build(["s", "a", "t", "x"], [["s", "t", 2], ["s", "a", 3], ["x", "a", 4]]);
    const result = maxFlow(g, "s", "t");
    expect(result.maxFlow).toBe(2);
    expect(result.flow.has("s->a")).toBe(false);
    expect(result.flow.has("x->a")).toBe(false);
  });

  it("does not mutate the input graph", () => {
    const g = build(["s", "a", "t"], [["s", "a", 5], ["a", "t", 3]]);
    const before = g.edges().map((e) => `${e.from}->${e.to}:${e.weight}`);
    maxFlow(g, "s", "t");
    expect(g.edges().map((e) => `${e.from}->${e.to}:${e.weight}`)).toEqual(before);
  });
});
