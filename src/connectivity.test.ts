import { describe, it, expect } from "vitest";
import { Graph } from "@quokkaquery/graph";
import {
  stronglyConnectedComponents,
  condensation,
  findBridges,
  findArticulationPoints,
  bipartiteCheck,
} from "./connectivity.js";

function build(directed: boolean, ids: string[], edges: [string, string][]) {
  const g = new Graph<string>({ directed });
  for (const id of ids) g.addNode(id, "");
  for (const [a, b] of edges) g.addEdge(a, b);
  return g;
}

const sortedComponents = (comps: (string | number)[][]) =>
  comps.map((c) => [...c].map(String).sort()).sort((x, y) => x[0].localeCompare(y[0]));

const sortedPairs = (pairs: (string | number)[][]) =>
  pairs.map(([a, b]) => [String(a), String(b)].sort().join("-")).sort();

describe("stronglyConnectedComponents", () => {
  it("returns no components for an empty graph", () => {
    expect(stronglyConnectedComponents(new Graph<string>({ directed: true }))).toEqual([]);
  });

  it("groups a cycle together and leaves tail nodes as singletons", () => {
    const g = build(
      true,
      ["a", "b", "c", "d"],
      [["a", "b"], ["b", "c"], ["c", "a"], ["c", "d"]]
    );
    expect(sortedComponents(stronglyConnectedComponents(g))).toEqual([["a", "b", "c"], ["d"]]);
  });

  it("emits components in reverse topological order", () => {
    const g = build(true, ["a", "b"], [["a", "b"]]);
    expect(stronglyConnectedComponents(g)).toEqual([["b"], ["a"]]);
  });

  it("throws for undirected graphs", () => {
    expect(() => stronglyConnectedComponents(build(false, ["a"], []))).toThrow("directed");
  });
});

describe("condensation", () => {
  it("collapses cycles and deduplicates parallel inter-component edges", () => {
    const g = build(
      true,
      ["a", "b", "c", "d"],
      [["a", "b"], ["b", "a"], ["a", "c"], ["b", "c"], ["c", "d"]]
    );
    const { components, dag } = condensation(g);
    expect(components).toHaveLength(3);
    expect(dag.edges()).toHaveLength(2);

    const idOf = (node: string) => components.findIndex((c) => c.includes(node));
    const ab = idOf("a");
    expect(idOf("b")).toBe(ab);
    expect(dag.neighbors(ab)).toEqual([idOf("c")]);
    expect(dag.neighbors(idOf("c"))).toEqual([idOf("d")]);
    expect(dag.neighbors(idOf("d"))).toEqual([]);
  });

  it("stores the member ids as node data", () => {
    const { components, dag } = condensation(build(true, ["a", "b"], [["a", "b"], ["b", "a"]]));
    expect(components).toHaveLength(1);
    expect(dag.nodeIds()).toHaveLength(1);
    expect([...components[0]].sort()).toEqual(["a", "b"]);
  });
});

describe("findBridges", () => {
  it("returns nothing for a cycle", () => {
    const g = build(false, ["a", "b", "c"], [["a", "b"], ["b", "c"], ["c", "a"]]);
    expect(findBridges(g)).toEqual([]);
  });

  it("flags every edge of a path", () => {
    const g = build(false, ["a", "b", "c"], [["a", "b"], ["b", "c"]]);
    expect(sortedPairs(findBridges(g))).toEqual(["a-b", "b-c"]);
  });

  it("finds only the connecting edge between a triangle and a pendant, across components", () => {
    const g = build(
      false,
      ["a", "b", "c", "d", "x", "y"],
      [["a", "b"], ["b", "c"], ["c", "a"], ["c", "d"], ["x", "y"]]
    );
    expect(sortedPairs(findBridges(g))).toEqual(["c-d", "x-y"]);
  });
});

describe("findArticulationPoints", () => {
  it("returns nothing for a cycle and for a single edge", () => {
    const cycle = build(false, ["a", "b", "c"], [["a", "b"], ["b", "c"], ["c", "a"]]);
    expect(findArticulationPoints(cycle)).toEqual([]);
    expect(findArticulationPoints(build(false, ["a", "b"], [["a", "b"]]))).toEqual([]);
  });

  it("finds the middle of a path", () => {
    const g = build(false, ["a", "b", "c"], [["a", "b"], ["b", "c"]]);
    expect(findArticulationPoints(g)).toEqual(["b"]);
  });

  it("treats a DFS root with several subtrees as a cut vertex (star)", () => {
    const g = build(
      false,
      ["hub", "x", "y", "z"],
      [["hub", "x"], ["hub", "y"], ["hub", "z"]]
    );
    expect(findArticulationPoints(g)).toEqual(["hub"]);
  });

  it("finds the shared vertex of two triangles", () => {
    const g = build(
      false,
      ["a", "b", "c", "d", "e"],
      [["a", "b"], ["b", "c"], ["c", "a"], ["c", "d"], ["d", "e"], ["e", "c"]]
    );
    expect(findArticulationPoints(g)).toEqual(["c"]);
  });
});

describe("bipartiteCheck", () => {
  it("accepts an empty graph with empty partitions", () => {
    expect(bipartiteCheck(new Graph<string>({ directed: false }))).toEqual({
      partA: [],
      partB: [],
    });
  });

  it("splits an even cycle into alternating sides", () => {
    const g = build(
      false,
      ["a", "b", "c", "d"],
      [["a", "b"], ["b", "c"], ["c", "d"], ["d", "a"]]
    );
    const result = bipartiteCheck(g)!;
    expect(result).not.toBeNull();
    const sides = [[...result.partA].sort(), [...result.partB].sort()].sort((x, y) =>
      String(x[0]).localeCompare(String(y[0]))
    );
    expect(sides).toEqual([["a", "c"], ["b", "d"]]);
  });

  it("rejects an odd cycle", () => {
    const g = build(false, ["a", "b", "c"], [["a", "b"], ["b", "c"], ["c", "a"]]);
    expect(bipartiteCheck(g)).toBeNull();
  });

  it("colours every disconnected component", () => {
    const g = build(false, ["a", "b", "c", "d"], [["a", "b"], ["c", "d"]]);
    const result = bipartiteCheck(g)!;
    expect(result.partA.length + result.partB.length).toBe(4);
    expect(result.partA).toHaveLength(2);
  });

  it("uses predecessors on directed graphs, so edge direction does not hide a conflict", () => {
    // a -> b, c -> b, a -> c: a odd cycle once direction is ignored
    const g = build(true, ["a", "b", "c"], [["a", "b"], ["c", "b"], ["a", "c"]]);
    expect(bipartiteCheck(g)).toBeNull();
  });

  it("puts nodes that only point at a shared target on the same side", () => {
    const g = build(true, ["a", "b", "t"], [["a", "t"], ["b", "t"]]);
    const result = bipartiteCheck(g)!;
    const side = (id: string) => (result.partA.includes(id) ? "A" : "B");
    expect(side("a")).toBe(side("b"));
    expect(side("a")).not.toBe(side("t"));
  });

  it("handles deep chains in SCC, bridges, and articulation points without stack overflow", () => {
    const depth = 20_000;
    const dg = new Graph<number>({ directed: true });
    for (let i = 0; i <= depth; i++) dg.addNode(i, 0);
    for (let i = 0; i < depth; i++) dg.addEdge(i, i + 1);
    expect(stronglyConnectedComponents(dg)).toHaveLength(depth + 1);

    const ug = new Graph<number>({ directed: false });
    for (let i = 0; i <= depth; i++) ug.addNode(i, 0);
    for (let i = 0; i < depth; i++) ug.addEdge(i, i + 1);
    expect(findBridges(ug)).toHaveLength(depth);
    expect(findArticulationPoints(ug)).toHaveLength(depth - 1);
  });
});
