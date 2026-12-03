import { describe, it, expect } from "vitest";
import { Graph } from "@quokkaquery/graph";
import {
  pageRank,
  betweennessCentrality,
  closenessCentrality,
  degreeCentrality,
} from "./centrality.js";

function build(directed: boolean, ids: string[], edges: [string, string][]) {
  const g = new Graph<string>({ directed });
  for (const id of ids) g.addNode(id, "");
  for (const [a, b] of edges) g.addEdge(a, b);
  return g;
}

describe("pageRank", () => {
  it("returns an empty map for an empty graph", () => {
    expect(pageRank(new Graph<string>({ directed: true })).size).toBe(0);
  });

  it("gives every node 1/n on a symmetric cycle", () => {
    const g = build(true, ["a", "b", "c"], [["a", "b"], ["b", "c"], ["c", "a"]]);
    const ranks = pageRank(g);
    for (const id of ["a", "b", "c"]) {
      expect(ranks.get(id)!).toBeCloseTo(1 / 3, 5);
    }
  });

  it("keeps total rank at 1 when a dangling node exists, and favours the sink", () => {
    const g = build(true, ["a", "b"], [["a", "b"]]);
    const ranks = pageRank(g);
    const sum = [...ranks.values()].reduce((x, y) => x + y, 0);
    expect(sum).toBeCloseTo(1, 5);
    expect(ranks.get("b")!).toBeGreaterThan(ranks.get("a")!);
  });

  it("is uniform when damping is 0 and when no iterations run", () => {
    const g = build(true, ["a", "b", "c"], [["a", "b"], ["a", "c"]]);
    for (const ranks of [pageRank(g, 0), pageRank(g, 0.85, 0)]) {
      for (const id of ["a", "b", "c"]) {
        expect(ranks.get(id)!).toBeCloseTo(1 / 3, 10);
      }
    }
  });
});

describe("betweennessCentrality", () => {
  it("counts the middle of an undirected path once per pair", () => {
    const g = build(false, ["a", "b", "c"], [["a", "b"], ["b", "c"]]);
    const bc = betweennessCentrality(g);
    expect(bc.get("b")).toBeCloseTo(1, 10);
    expect(bc.get("a")).toBe(0);
    expect(bc.get("c")).toBe(0);
  });

  it("respects direction: only the middle of a directed path scores", () => {
    const g = build(true, ["a", "b", "c"], [["a", "b"], ["b", "c"]]);
    const bc = betweennessCentrality(g);
    expect(bc.get("b")).toBeCloseTo(1, 10);
    expect(bc.get("a")).toBe(0);
  });

  it("splits credit between equal shortest paths", () => {
    const g = build(
      true,
      ["s", "a", "b", "t"],
      [["s", "a"], ["s", "b"], ["a", "t"], ["b", "t"]]
    );
    const bc = betweennessCentrality(g);
    expect(bc.get("a")).toBeCloseTo(0.5, 10);
    expect(bc.get("b")).toBeCloseTo(0.5, 10);
  });

  it("returns zeros for isolated nodes and an empty map for an empty graph", () => {
    const g = build(false, ["x", "y"], []);
    expect([...betweennessCentrality(g).values()]).toEqual([0, 0]);
    expect(betweennessCentrality(new Graph<string>({ directed: false })).size).toBe(0);
  });
});

describe("closenessCentrality", () => {
  it("ignores unreachable nodes and returns 0 for nodes that reach nothing", () => {
    const g = build(true, ["a", "b", "c"], [["a", "b"], ["b", "c"]]);
    const cc = closenessCentrality(g);
    expect(cc.get("a")).toBeCloseTo(2 / 3, 10); // 2 reachable, distances 1 + 2
    expect(cc.get("b")).toBeCloseTo(1, 10);
    expect(cc.get("c")).toBe(0);
  });

  it("scores the centre of an undirected star highest", () => {
    const g = build(false, ["c", "a", "b"], [["c", "a"], ["c", "b"]]);
    const cc = closenessCentrality(g);
    expect(cc.get("c")).toBeCloseTo(1, 10);
    expect(cc.get("a")).toBeCloseTo(2 / 3, 10);
  });

  it("returns 0 for an isolated node", () => {
    const cc = closenessCentrality(build(false, ["solo"], []));
    expect(cc.get("solo")).toBe(0);
  });
});

describe("degreeCentrality", () => {
  it("normalises degree by n - 1", () => {
    const g = build(
      false,
      ["c", "a", "b", "d"],
      [["c", "a"], ["c", "b"], ["c", "d"]]
    );
    const dc = degreeCentrality(g);
    expect(dc.get("c")).toBeCloseTo(1, 10);
    expect(dc.get("a")).toBeCloseTo(1 / 3, 10);
  });

  it("returns 0 for a single node without dividing by zero", () => {
    const dc = degreeCentrality(build(false, ["only"], []));
    expect(dc.get("only")).toBe(0);
  });
});
