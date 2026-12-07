import { describe, it, expect } from "vitest";
import { Graph } from "@quokkaquery/graph";
import {
  jaccardSimilarity,
  allJaccardSimilarities,
  cosineSimilarity,
  commonNeighbors,
  adamicAdar,
  preferentialAttachment,
  resourceAllocation,
} from "./similarity.js";

function build(ids: string[], edges: [string, string][]) {
  const g = new Graph<string>({ directed: false });
  for (const id of ids) g.addNode(id, "");
  for (const [a, b] of edges) g.addEdge(a, b);
  return g;
}

// N(a)={x,y}  N(b)={x,y,z}  N(x)={a,b,w}  N(y)={a,b}  N(z)={b}  N(w)={x}
const sample = () =>
  build(
    ["a", "b", "x", "y", "z", "w"],
    [["a", "x"], ["a", "y"], ["b", "x"], ["b", "y"], ["b", "z"], ["x", "w"]]
  );

describe("jaccardSimilarity", () => {
  it("is shared neighbours over the union", () => {
    expect(jaccardSimilarity(sample(), "a", "b")).toBeCloseTo(2 / 3);
  });

  it("is 0 when only one node is isolated and undefined when both are", () => {
    const g = build(["p", "q", "r", "s"], [["p", "q"]]);
    expect(jaccardSimilarity(g, "p", "r")).toBe(0);
    expect(jaccardSimilarity(g, "r", "s")).toBeUndefined();
  });
});

describe("allJaccardSimilarities", () => {
  it("lists each unordered pair with a shared neighbour exactly once", () => {
    const pairs = allJaccardSimilarities(sample());
    const byKey = new Map(
      pairs.map((p) => [[p.a, p.b].sort().join(""), p.score] as const)
    );

    expect(pairs).toHaveLength(6);
    expect(byKey.size).toBe(6);
    expect(byKey.get("ab")).toBeCloseTo(2 / 3);
    expect(byKey.get("xy")).toBeCloseTo(2 / 3);
    expect(byKey.get("aw")).toBeCloseTo(1 / 2);
    expect(byKey.get("bw")).toBeCloseTo(1 / 3);
  });

  it("agrees with jaccardSimilarity and omits zero-score pairs", () => {
    const g = sample();
    for (const { a, b, score } of allJaccardSimilarities(g)) {
      expect(score).toBeGreaterThan(0);
      expect(score).toBeCloseTo(jaccardSimilarity(g, a, b)!);
    }
    expect(allJaccardSimilarities(build(["p", "q"], []))).toEqual([]);
  });
});

describe("cosineSimilarity", () => {
  it("divides the overlap by the geometric mean of the degrees", () => {
    expect(cosineSimilarity(sample(), "a", "b")).toBeCloseTo(2 / Math.sqrt(6));
  });

  it("is undefined if either node has no neighbours", () => {
    const g = build(["p", "q", "r"], [["p", "q"]]);
    expect(cosineSimilarity(g, "p", "r")).toBeUndefined();
    expect(cosineSimilarity(g, "r", "r")).toBeUndefined();
  });
});

describe("commonNeighbors", () => {
  it("returns the shared neighbour ids, not a count", () => {
    expect(commonNeighbors(sample(), "a", "b").sort()).toEqual(["x", "y"]);
  });

  it("is empty when nothing is shared", () => {
    expect(commonNeighbors(sample(), "a", "z")).toEqual([]);
  });
});

describe("link-prediction scores", () => {
  it("adamicAdar weights shared neighbours by 1/ln(degree)", () => {
    // x has degree 3, y has degree 2
    expect(adamicAdar(sample(), "a", "b")).toBeCloseTo(
      1 / Math.log(3) + 1 / Math.log(2)
    );
  });

  it("resourceAllocation weights shared neighbours by 1/degree", () => {
    expect(resourceAllocation(sample(), "a", "b")).toBeCloseTo(1 / 3 + 1 / 2);
  });

  it("both are 0 with no shared neighbours", () => {
    expect(adamicAdar(sample(), "a", "z")).toBe(0);
    expect(resourceAllocation(sample(), "a", "z")).toBe(0);
  });

  it("preferentialAttachment multiplies degrees", () => {
    expect(preferentialAttachment(sample(), "a", "b")).toBe(6);
    expect(preferentialAttachment(build(["p", "q"], []), "p", "q")).toBe(0);
  });

  it("iterates distinct shared neighbours on parallel-edge graphs without multiplying terms or inflating degrees", () => {
    const g = new Graph<string>({ directed: true });
    g.addNode("a", "").addNode("b", "").addNode("z", "").addNode("u", "").addNode("v", "");
    for (let i = 0; i < 200; i++) g.addEdge("a", "z");
    g.addEdge("b", "z");
    for (let i = 0; i < 50; i++) g.addEdge("z", "u");
    g.addEdge("z", "v");
    expect(adamicAdar(g, "a", "b")).toBeCloseTo(1 / Math.log(2));
    expect(resourceAllocation(g, "a", "b")).toBeCloseTo(1 / 2);
    expect(preferentialAttachment(g, "a", "b")).toBe(1);
  });
});
