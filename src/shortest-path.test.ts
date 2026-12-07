import { describe, it, expect, vi } from "vitest";
import { Graph } from "@quokkaquery/graph";
import type { NodeId } from "@quokkaquery/graph";
import { bellmanFord, bellmanFordPath, floydWarshall, reconstructPath, astar } from "./shortest-path.js";

function build(directed: boolean, ids: string[], edges: [string, string, number][]): Graph<string> {
  const g = new Graph<string>({ directed });
  for (const id of ids) g.addNode(id, "");
  for (const [from, to, w] of edges) g.addEdge(from, to, w);
  return g;
}

const zero = () => 0;

describe("bellmanFord", () => {
  it("returns infinity and null predecessors for unreachable nodes", () => {
    const g = build(true, ["a", "b", "c"], [["a", "b", 2]]);
    const { distances, predecessors } = bellmanFord(g, "a");
    expect(distances.get("b")).toBe(2);
    expect(distances.get("c")).toBe(Infinity);
    expect(predecessors.get("b")).toBe("a");
    expect(predecessors.get("a")).toBeNull();
    expect(predecessors.get("c")).toBeNull();
  });

  it("ignores a negative cycle that is not reachable from the source", () => {
    const g = build(
      true,
      ["a", "b", "x", "y"],
      [
        ["a", "b", 1],
        ["x", "y", -2],
        ["y", "x", -2],
      ]
    );
    const { distances } = bellmanFord(g, "a");
    expect(distances.get("b")).toBe(1);
    expect(distances.get("x")).toBe(Infinity);
  });

  it("throws on a reachable negative cycle", () => {
    const g = build(
      true,
      ["a", "b", "c"],
      [
        ["a", "b", 1],
        ["b", "c", -3],
        ["c", "b", 1],
      ]
    );
    expect(() => bellmanFord(g, "a")).toThrow("negative-weight cycle");
  });

  it("treats a negative undirected edge as a negative cycle", () => {
    const g = build(false, ["a", "b"], [["a", "b", -1]]);
    expect(() => bellmanFord(g, "a")).toThrow("negative-weight cycle");
  });
});

describe("bellmanFordPath", () => {
  it("returns the cheapest path using a negative edge", () => {
    const g = build(
      true,
      ["a", "b", "c"],
      [
        ["a", "b", 4],
        ["a", "c", 2],
        ["c", "b", -3],
      ]
    );
    expect(bellmanFordPath(g, "a", "b")).toEqual({ distance: -1, path: ["a", "c", "b"] });
  });

  it("returns a zero-length path when source equals target", () => {
    const g = build(true, ["a", "b"], [["a", "b", 1]]);
    expect(bellmanFordPath(g, "a", "a")).toEqual({ distance: 0, path: ["a"] });
  });

  it("returns undefined for unreachable or unknown targets", () => {
    const g = build(true, ["a", "b"], [["b", "a", 1]]);
    expect(bellmanFordPath(g, "a", "b")).toBeUndefined();
    expect(bellmanFordPath(g, "a", "missing")).toBeUndefined();
  });
});

describe("floydWarshall", () => {
  it("fills the diagonal with zero and unreachable pairs with infinity", () => {
    const g = build(true, ["a", "b", "c"], [["a", "b", 3]]);
    const { distances, nextHop } = floydWarshall(g);
    expect(distances.get("a")!.get("a")).toBe(0);
    expect(distances.get("b")!.get("a")).toBe(Infinity);
    expect(distances.get("a")!.get("c")).toBe(Infinity);
    expect(nextHop.get("a")!.get("b")).toBe("b");
    expect(nextHop.get("a")!.get("c")).toBeNull();
  });

  it("agrees with Bellman-Ford from every source", () => {
    const g = build(
      true,
      ["a", "b", "c", "d"],
      [
        ["a", "b", 5],
        ["a", "c", 2],
        ["c", "b", -1],
        ["b", "d", 3],
        ["c", "d", 7],
        ["d", "a", 10],
      ]
    );
    const { distances } = floydWarshall(g);
    for (const source of g.nodeIds()) {
      const bf = bellmanFord(g, source).distances;
      for (const target of g.nodeIds()) {
        expect(distances.get(source)!.get(target)).toBe(bf.get(target));
      }
    }
  });

  it("prefers the lower weight among parallel edges", () => {
    const g = build(
      true,
      ["a", "b"],
      [
        ["a", "b", 9],
        ["a", "b", 4],
      ]
    );
    expect(floydWarshall(g).distances.get("a")!.get("b")).toBe(4);
  });

  it("throws on a negative cycle", () => {
    const g = build(
      true,
      ["a", "b", "c"],
      [
        ["a", "b", 1],
        ["b", "c", -2],
        ["c", "a", -1],
      ]
    );
    expect(() => floydWarshall(g)).toThrow("negative-weight cycle");
  });

  it("returns empty matrices for an empty graph", () => {
    const { distances, nextHop } = floydWarshall(new Graph<string>({ directed: true }));
    expect(distances.size).toBe(0);
    expect(nextHop.size).toBe(0);
  });
});

describe("reconstructPath", () => {
  const g = build(
    true,
    ["a", "b", "c", "d"],
    [
      ["a", "b", 1],
      ["b", "c", 1],
      ["c", "d", 1],
      ["a", "d", 10],
    ]
  );
  const { nextHop } = floydWarshall(g);

  it("rebuilds a multi-hop path inclusive of both ends", () => {
    expect(reconstructPath(nextHop, "a", "d")).toEqual(["a", "b", "c", "d"]);
  });

  it("returns undefined when the target is unreachable", () => {
    expect(reconstructPath(nextHop, "d", "a")).toBeUndefined();
  });

  it("returns undefined for source === target and for unknown nodes", () => {
    expect(reconstructPath(nextHop, "a", "a")).toBeUndefined();
    expect(reconstructPath(nextHop, "a", "zzz")).toBeUndefined();
    expect(reconstructPath(nextHop, "zzz", "a")).toBeUndefined();
  });

  it("terminates and returns undefined on a cyclic next-hop table", () => {
    const cyclic = new Map<NodeId, Map<NodeId, NodeId | null>>([
      ["a", new Map<NodeId, NodeId | null>([["d", "b"]])],
      ["b", new Map<NodeId, NodeId | null>([["d", "c"]])],
      ["c", new Map<NodeId, NodeId | null>([["d", "a"]])],
    ]);
    expect(reconstructPath(cyclic, "a", "d")).toBeUndefined();
    expect(() => reconstructPath(cyclic, NaN, "d")).toThrow(TypeError);
  });
});

describe("numeric overflow & NaN guards", () => {
  it("throws RangeError instead of masking negative cycles when finite negative weights overflow to -Infinity", () => {
    const g = build(
      true,
      ["s", "a", "b", "t"],
      [
        ["s", "a", -1e308],
        ["a", "b", -1e308],
        ["b", "a", -1],
        ["b", "t", 0],
      ]
    );
    expect(() => bellmanFord(g, "s")).toThrow(RangeError);
    expect(() => bellmanFordPath(g, "s", "t")).toThrow(RangeError);
    expect(() => floydWarshall(g)).toThrow(RangeError);
  });
});

describe("astar", () => {
  it("prefers a cheaper multi-hop route over an expensive direct edge", () => {
    const g = build(
      true,
      ["a", "b", "c"],
      [
        ["a", "c", 10],
        ["a", "b", 2],
        ["b", "c", 3],
      ]
    );
    expect(astar(g, "a", "c", zero)).toEqual({ distance: 5, path: ["a", "b", "c"] });
  });

  it("returns a zero-cost single-node path when start equals goal", () => {
    const g = build(true, ["a", "b"], [["a", "b", 1]]);
    expect(astar(g, "a", "a", zero)).toEqual({ distance: 0, path: ["a"] });
  });

  it("returns undefined when the goal is unreachable", () => {
    const g = build(true, ["a", "b", "c"], [["a", "b", 1]]);
    expect(astar(g, "a", "c", zero)).toBeUndefined();
  });

  it("walks undirected edges in both directions", () => {
    const g = build(
      false,
      ["a", "b", "c"],
      [
        ["a", "b", 1],
        ["c", "b", 2],
      ]
    );
    expect(astar(g, "c", "a", zero)).toEqual({ distance: 3, path: ["c", "b", "a"] });
  });

  it("calls the heuristic as heuristic(node, goal)", () => {
    const g = build(
      true,
      ["a", "b", "c"],
      [
        ["a", "b", 1],
        ["b", "c", 1],
      ]
    );
    const h = vi.fn<(node: NodeId, goal: NodeId) => number>(() => 0);
    astar(g, "a", "c", h);
    expect(h).toHaveBeenCalledWith("a", "c");
    expect(h).toHaveBeenCalledWith("b", "c");
    expect(h.mock.calls.every(([, goal]) => goal === "c")).toBe(true);
  });

  it("matches Bellman-Ford with a consistent heuristic on a grid-like graph", () => {
    // 3x3 grid, unit steps, Manhattan distance to the goal is consistent.
    const ids: string[] = [];
    const edges: [string, string, number][] = [];
    for (let x = 0; x < 3; x++) {
      for (let y = 0; y < 3; y++) {
        ids.push(`${x},${y}`);
        if (x < 2) edges.push([`${x},${y}`, `${x + 1},${y}`, 1]);
        if (y < 2) edges.push([`${x},${y}`, `${x},${y + 1}`, 1]);
      }
    }
    const g = build(false, ids, edges);
    const manhattan = (n: NodeId, goal: NodeId) => {
      const [nx, ny] = String(n).split(",").map(Number);
      const [gx, gy] = String(goal).split(",").map(Number);
      return Math.abs(nx! - gx!) + Math.abs(ny! - gy!);
    };
    const result = astar(g, "0,0", "2,2", manhattan);
    expect(result?.distance).toBe(4);
    expect(result?.path).toHaveLength(5);
    expect(result?.path[0]).toBe("0,0");
    expect(result?.path[4]).toBe("2,2");
    expect(bellmanFordPath(g,"0,0", "2,2")?.distance).toBe(4);
  });

  it("gives up and returns undefined once maxExpansions is exhausted", () => {
    const g = build(
      true,
      ["a", "b", "c", "d"],
      [
        ["a", "b", 1],
        ["b", "c", 1],
        ["c", "d", 1],
      ]
    );
    expect(astar(g, "a", "d", zero, { maxExpansions: 2 })).toBeUndefined();
    // Expanding a, b, c is enough; the goal itself is popped without expansion.
    expect(astar(g, "a", "d", zero, { maxExpansions: 3 })).toEqual({
      distance: 3,
      path: ["a", "b", "c", "d"],
    });
    expect(astar(g, "a", "a", zero, { maxExpansions: 0 })).toEqual({ distance: 0, path: ["a"] });
  });

  it("finds the optimal path when a better route to a node is discovered later", () => {
    const g = build(
      true,
      ["s", "a", "b", "t"],
      [
        ["s", "a", 1],
        ["s", "b", 4],
        ["a", "b", 1],
        ["b", "t", 1],
      ]
    );
    expect(astar(g, "s", "t", zero)).toEqual({ distance: 3, path: ["s", "a", "b", "t"] });
  });

  it("rejects non-finite heuristic outputs and f-score overflow with RangeError", () => {
    const g = build(true, ["s", "a", "t"], [["s", "a", 1e308], ["a", "t", 1]]);
    expect(() => astar(g, "s", "t", () => Infinity)).toThrow(RangeError);
    expect(() => astar(g, "s", "t", () => -Infinity)).toThrow(RangeError);
    expect(() => astar(g, "s", "t", () => Number.NaN)).toThrow(RangeError);
    expect(() => astar(g, "s", "t", (n) => (n === "s" ? 0 : 1e308))).toThrow(RangeError);
  });
});
