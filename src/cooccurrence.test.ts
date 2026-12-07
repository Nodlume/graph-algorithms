import { describe, it, expect } from "vitest";
import { Graph, type NodeId } from "@quokkaquery/graph";
import { cooccurrenceMatrix, pmi, ppmi } from "./cooccurrence.js";

function build(ids: string[], edges: [string, string][], directed = false) {
  const g = new Graph<string>({ directed });
  for (const id of ids) g.addNode(id, "");
  for (const [a, b] of edges) g.addEdge(a, b);
  return g;
}

const key = (p: { a: NodeId; b: NodeId }) => [String(p.a), String(p.b)].sort().join("-");

// Hub "c" with leaves x, y, z.
const star = () =>
  build(["c", "x", "y", "z"], [["c", "x"], ["c", "y"], ["c", "z"]]);

// Four-cycle a-b-c-d-a: opposite corners share two neighbors.
const square = () =>
  build(["a", "b", "c", "d"], [["a", "b"], ["b", "c"], ["c", "d"], ["d", "a"]]);

const k4 = () =>
  build(
    ["a", "b", "c", "d"],
    [["a", "b"], ["a", "c"], ["a", "d"], ["b", "c"], ["b", "d"], ["c", "d"]]
  );

describe("cooccurrenceMatrix", () => {
  it("counts shared neighbors only between leaves of a star", () => {
    const result = cooccurrenceMatrix(star());

    expect(result.map(key).sort()).toEqual(["x-y", "x-z", "y-z"]);
    for (const p of result) expect(p.score).toBe(1);
  });

  it("reports the number of shared neighbors for opposite corners of a cycle", () => {
    const result = cooccurrenceMatrix(square());

    expect(result.map(key).sort()).toEqual(["a-c", "b-d"]);
    for (const p of result) expect(p.score).toBe(2);
  });

  it("returns each unordered pair once", () => {
    const result = cooccurrenceMatrix(k4());

    expect(result).toHaveLength(6);
    expect(new Set(result.map(key)).size).toBe(6);
  });

  it("uses outgoing neighbors for directed graphs", () => {
    const g = build(["a", "b", "c"], [["a", "c"], ["b", "c"]], true);

    const result = cooccurrenceMatrix(g);

    expect(result).toHaveLength(1);
    expect(key(result[0])).toBe("a-b");
    expect(result[0].score).toBe(1);
  });

  it("returns nothing for empty, edgeless, or disjoint-edge graphs", () => {
    expect(cooccurrenceMatrix(new Graph<string>())).toEqual([]);
    expect(cooccurrenceMatrix(build(["a", "b"], []))).toEqual([]);
    expect(cooccurrenceMatrix(build(["a", "b", "c", "d"], [["a", "b"], ["c", "d"]]))).toEqual([]);
  });
});

describe("pmi", () => {
  it("scores star leaves at log2(4) = 2", () => {
    const result = pmi(star());

    expect(result.map(key).sort()).toEqual(["x-y", "x-z", "y-z"]);
    for (const p of result) expect(p.score).toBeCloseTo(2, 10);
  });

  it("scores cycle corners at log2(2) = 1", () => {
    const result = pmi(square());

    expect(result.map(key).sort()).toEqual(["a-c", "b-d"]);
    for (const p of result) expect(p.score).toBeCloseTo(1, 10);
  });

  it("omits pairs whose PMI is not positive", () => {
    // In K4 every pair shares 2 of 3 neighbors: 2*4/(3*3) < 1, so PMI < 0.
    expect(cooccurrenceMatrix(k4())).toHaveLength(6);
    expect(pmi(k4())).toEqual([]);
  });

  it("uses outgoing neighbors for directed graphs", () => {
    const g = build(["a", "b", "c"], [["a", "c"], ["b", "c"]], true);

    const result = pmi(g);

    expect(result).toHaveLength(1);
    expect(result[0].score).toBeCloseTo(Math.log2(3), 10);
  });

  it("returns an empty list for an empty graph", () => {
    expect(pmi(new Graph<string>())).toEqual([]);
  });
});

describe("ppmi", () => {
  it("matches pmi on graphs with positive scores", () => {
    expect(ppmi(star())).toEqual(pmi(star()));
    expect(ppmi(square())).toEqual(pmi(square()));
  });

  it("never returns zero or negative scores", () => {
    expect(ppmi(k4())).toEqual([]);

    const g = build(
      ["a", "b", "c", "d", "e"],
      [["a", "c"], ["b", "c"], ["a", "d"], ["b", "d"], ["a", "e"], ["b", "e"], ["c", "d"]]
    );
    for (const p of ppmi(g)) expect(p.score).toBeGreaterThan(0);
  });

  it("returns an empty list for an empty graph", () => {
    expect(ppmi(new Graph<string>())).toEqual([]);
  });

  it("rejects NaN node IDs across co-occurrence measures", () => {
    const fake = {
      nodeIds: () => [NaN, "a"],
      neighbors: () => [],
    } as unknown as Graph<string>;
    expect(() => cooccurrenceMatrix(fake)).toThrow(TypeError);
    expect(() => pmi(fake)).toThrow(TypeError);
    expect(() => ppmi(fake)).toThrow(TypeError);
  });
});
