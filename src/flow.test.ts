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

  it("separates delimiter-colliding and numeric-vs-string endpoints without stalling or forging flow", () => {
    const g = new Graph<string>({ directed: true });
    g.addNode("a", "").addNode("b->t", "").addNode("a->b", "").addNode("t", "");
    g.addEdge("a", "b->t", 0);
    g.addEdge("a->b", "t", 10);
    const r1 = maxFlow(g, "a", "b->t");
    expect(r1.maxFlow).toBe(0);

    // Self-cancelling delimiter collision ("x->x" -> "x" vs "x" -> "x->x") must terminate cleanly
    const g2 = new Graph<string>({ directed: true });
    g2.addNode("x->x", "").addNode("x", "");
    g2.addEdge("x->x", "x", 5);
    const r2 = maxFlow(g2, "x->x", "x");
    expect(r2.maxFlow).toBe(5);
    expect(r2.edgeFlows.get("x->x")?.get("x")).toBe(5);

    // Numeric vs string endpoints
    const g3 = new Graph<string>({ directed: true });
    g3.addNode(1, "").addNode(2, "").addNode("1", "").addNode("2", "");
    g3.addEdge("1", "2", 9);
    g3.addEdge(1, 2, 0);
    expect(maxFlow(g3, 1, 2).maxFlow).toBe(0);
    expect(maxFlow(g3, "1", "2").maxFlow).toBe(9);
  });

  it("accounts accurately for parallel and anti-parallel edges, unregistered endpoints, and rejects NaN / non-finite capacities", () => {
    const g = new Graph<string>({ directed: true });
    g.addNode("s", "").addNode("t", "");
    g.addEdge("s", "t", 3).addEdge("s", "t", 4).addEdge("t", "s", 2);
    const res = maxFlow(g, "s", "t");
    expect(res.maxFlow).toBe(7);
    expect(res.flow.get("s->t")).toBe(7);
    expect(res.edgeFlows.get("s")?.get("t")).toBe(7);

    // Unregistered endpoint via addEdge
    const gImplicit = new Graph<string>({ directed: true });
    gImplicit.addEdge("s", "mid", 4).addEdge("mid", "t", 3);
    expect(maxFlow(gImplicit, "s", "t").maxFlow).toBe(3);

    expect(() => maxFlow(g, NaN, "t")).toThrow(TypeError);
    const gInf = new Graph<string>({ directed: true });
    gInf.addNode("s", "").addNode("t", "");
    gInf.addEdge("s", "t", Infinity);
    expect(() => maxFlow(gInf, "s", "t")).toThrow(RangeError);
  });
});
