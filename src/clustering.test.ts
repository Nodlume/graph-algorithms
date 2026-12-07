import { describe, it, expect } from "vitest";
import { Graph } from "@quokkaquery/graph";
import {
  localClusteringCoefficient,
  clusteringCoefficients,
  globalClusteringCoefficient,
  triangleCount,
  labelPropagation,
  extractCommunities,
  louvain,
  modularity,
} from "./clustering.js";

function build(ids: string[], edges: [string, string, number?][], directed = false) {
  const g = new Graph<string>({ directed });
  for (const id of ids) g.addNode(id, "");
  for (const [a, b, w] of edges) g.addEdge(a, b, w);
  return g;
}

const K4 = build(
  ["a", "b", "c", "d"],
  [["a", "b"], ["a", "c"], ["a", "d"], ["b", "c"], ["b", "d"], ["c", "d"]]
);

// Two triangles {a,b,c} and {d,e,f} joined by the bridge c-d.
const twoTriangles = () =>
  build(
    ["a", "b", "c", "d", "e", "f"],
    [["a", "b"], ["b", "c"], ["a", "c"], ["d", "e"], ["e", "f"], ["d", "f"], ["c", "d"]]
  );

describe("clustering coefficients", () => {
  it("is 1 for every node of a complete graph", () => {
    expect(localClusteringCoefficient(K4, "a")).toBe(1);
    expect(globalClusteringCoefficient(K4)).toBe(1);
  });

  it("is 0 for nodes with fewer than two neighbours, including a star centre", () => {
    const star = build(["h", "x", "y", "z"], [["h", "x"], ["h", "y"], ["h", "z"]]);
    expect(localClusteringCoefficient(star, "h")).toBe(0);
    expect(localClusteringCoefficient(star, "x")).toBe(0);
    expect(globalClusteringCoefficient(star)).toBe(0);
  });

  it("measures the fraction of neighbour pairs that are linked", () => {
    const g = build(["a", "b", "c", "d"], [["a", "b"], ["a", "c"], ["a", "d"], ["b", "c"]]);
    const all = clusteringCoefficients(g);
    expect(all.get("a")).toBeCloseTo(1 / 3, 10);
    expect(all.get("b")).toBe(1);
    expect(all.get("d")).toBe(0);
    expect(globalClusteringCoefficient(g)).toBeCloseTo((1 / 3 + 1 + 1 + 0) / 4, 10);
  });

  it("returns 0 globally for an empty graph", () => {
    expect(globalClusteringCoefficient(new Graph<string>())).toBe(0);
  });

  it("deduplicates parallel edges so coefficients stay invariant and fast", () => {
    const g = build(["a", "b", "c"], [["a", "b"], ["b", "c"], ["a", "c"]]);
    for (let i = 0; i < 500; i++) {
      g.addEdge("a", "b");
      g.addEdge("a", "c");
    }
    expect(localClusteringCoefficient(g, "a")).toBe(1);
    expect(globalClusteringCoefficient(g)).toBe(1);
    expect(triangleCount(g).get("a")).toBe(1);
  });
});

describe("triangleCount", () => {
  it("counts each triangle once per participating node", () => {
    const counts = triangleCount(K4);
    expect([...counts.values()]).toEqual([3, 3, 3, 3]);
  });

  it("gives zero to nodes outside any triangle", () => {
    const g = build(["a", "b", "c", "d"], [["a", "b"], ["b", "c"], ["a", "c"], ["c", "d"]]);
    const counts = triangleCount(g);
    expect(counts.get("a")).toBe(1);
    expect(counts.get("b")).toBe(1);
    expect(counts.get("c")).toBe(1);
    expect(counts.get("d")).toBe(0);
  });

  it("includes isolated nodes with a count of 0", () => {
    const g = build(["a", "b"], []);
    expect(triangleCount(g)).toEqual(new Map([["a", 0], ["b", 0]]));
  });
});

describe("labelPropagation and extractCommunities", () => {
  it("collapses disjoint cliques into one community each", () => {
    const g = build(
      ["a", "b", "c", "d", "e", "f"],
      [["a", "b"], ["b", "c"], ["a", "c"], ["d", "e"], ["e", "f"], ["d", "f"]]
    );
    const labels = labelPropagation(g);
    expect(labels.get("a")).toBe(labels.get("b"));
    expect(labels.get("b")).toBe(labels.get("c"));
    expect(labels.get("d")).toBe(labels.get("e"));
    expect(labels.get("e")).toBe(labels.get("f"));
    expect(labels.get("a")).not.toBe(labels.get("d"));

    const groups = extractCommunities(labels).map(c => [...c].sort());
    expect(groups.sort()).toEqual([["a", "b", "c"], ["d", "e", "f"]]);
  });

  it("leaves isolated nodes in their own community", () => {
    const g = build(["a", "b", "z"], [["a", "b"]]);
    const labels = labelPropagation(g);
    expect(labels.get("z")).toBe("z");
  });

  it("with zero iterations keeps every node in its own community", () => {
    const labels = labelPropagation(K4, 0);
    expect(extractCommunities(labels)).toHaveLength(4);
  });

  it("accepts maxIterations in an options object", () => {
    expect(extractCommunities(labelPropagation(K4, { maxIterations: 0 }))).toHaveLength(4);
  });

  it("is reproducible with a seed, and the seed drives the visiting order", () => {
    // A ring of 30 nodes with a few chords: the outcome depends on visiting order.
    const ids = Array.from({ length: 30 }, (_, i) => `n${i}`);
    const edges: [string, string][] = ids.map((id, i) => [id, ids[(i + 1) % ids.length]!]);
    edges.push(["n0", "n15"], ["n5", "n20"], ["n10", "n25"]);
    const g = build(ids, edges);
    const run = (seed: number) => JSON.stringify([...labelPropagation(g, { seed })]);

    for (const seed of [1, 42, 2024]) {
      const first = run(seed);
      for (let i = 0; i < 5; i++) expect(run(seed)).toBe(first);
    }
    const outcomes = new Set(Array.from({ length: 20 }, (_, seed) => run(seed)));
    expect(outcomes.size).toBeGreaterThan(1);
  });

  it("groups nodes by label, preserving insertion order, and handles empty input", () => {
    const labels = new Map([["a", "x"], ["b", "y"], ["c", "x"]]);
    expect(extractCommunities(labels)).toEqual([["a", "c"], ["b"]]);
    expect(extractCommunities(new Map())).toEqual([]);
  });
});

describe("louvain", () => {
  it("separates two triangles joined by a bridge and numbers communities from 0", () => {
    const result = louvain(twoTriangles());
    expect(result.get("a")).toBe(result.get("b"));
    expect(result.get("b")).toBe(result.get("c"));
    expect(result.get("d")).toBe(result.get("e"));
    expect(result.get("e")).toBe(result.get("f"));
    expect(result.get("a")).not.toBe(result.get("d"));
    expect([...new Set(result.values())].sort()).toEqual([0, 1]);
  });

  it("returns every node in its own community when the graph has no edges", () => {
    const result = louvain(build(["a", "b", "c"], []));
    expect([...result.values()]).toEqual([0, 1, 2]);
  });

  it("returns an empty map for an empty graph", () => {
    expect(louvain(new Graph<string>()).size).toBe(0);
  });
});

describe("modularity", () => {
  it("scores the natural split of two bridged triangles at 5/14", () => {
    const comm = new Map([["a", 0], ["b", 0], ["c", 0], ["d", 1], ["e", 1], ["f", 1]]);
    expect(modularity(twoTriangles(), comm)).toBeCloseTo(5 / 14, 10);
  });

  it("is 0 when every node is in a single community", () => {
    const comm = new Map(["a", "b", "c", "d", "e", "f"].map(id => [id, 0] as [string, number]));
    expect(modularity(twoTriangles(), comm)).toBeCloseTo(0, 10);
  });

  it("rates a split that cuts the triangles worse than the natural split", () => {
    const g = twoTriangles();
    const good = new Map([["a", 0], ["b", 0], ["c", 0], ["d", 1], ["e", 1], ["f", 1]]);
    const bad = new Map([["a", 0], ["b", 1], ["c", 0], ["d", 1], ["e", 0], ["f", 1]]);
    expect(modularity(g, bad)).toBeLessThan(modularity(g, good));
  });

  it("returns 0 for a graph without edges", () => {
    expect(modularity(build(["a", "b"], []), new Map([["a", 0], ["b", 1]]))).toBe(0);
  });

  it("agrees with louvain: its partition scores positively", () => {
    const g = twoTriangles();
    expect(modularity(g, louvain(g))).toBeGreaterThan(0.3);
  });

  it("rejects negative edge weights in louvain and modularity", () => {
    const neg = build(["a", "b", "c"], [["a", "b", 1], ["b", "c", -1]]);
    expect(() => louvain(neg)).toThrow(RangeError);
    expect(() => modularity(neg, new Map([["a", 0], ["b", 0], ["c", 1]]))).toThrow(RangeError);
  });
});
