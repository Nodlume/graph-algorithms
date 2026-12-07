/**
 * Weighted shortest-path algorithms over a `Graph`: Bellman-Ford for single
 * sources with negative weights, Floyd-Warshall for all pairs, and A* for
 * heuristic-guided point-to-point search. Bellman-Ford and Floyd-Warshall
 * throw on negative-weight cycles rather than returning meaningless distances.
 */
import type { Graph, NodeId, Edge } from "@quokkaquery/graph";
import type {
  ShortestPathResult,
  DistanceMap,
  PredecessorMap,
  DistanceMatrix,
  NextHopMatrix,
  Heuristic,
  AStarOptions,
} from "./types.js";
import { MinHeap } from "./heap.js";

function normalizeId(id: NodeId): NodeId {
  if ((typeof id !== "string" && typeof id !== "number") || Number.isNaN(id)) {
    throw new TypeError("NodeId must be a string or non-NaN number");
  }
  return id === 0 ? 0 : id;
}

function assertFiniteWeight(weight: number): number {
  if (typeof weight !== "number" || !Number.isFinite(weight)) {
    throw new RangeError("Edge weight must be a finite number");
  }
  return weight === 0 ? 0 : weight;
}

/**
 * Every traversable edge as a directed (from, to, weight) triple. Unlike
 * `graph.edges()`, which lists each undirected edge once, this includes both
 * directions of an undirected edge, which is what edge relaxation needs.
 */
function traversableEdges<T, E>(graph: Graph<T, E>, ids: NodeId[]): Array<{ from: NodeId; to: NodeId; weight: number }> {
  const result: Array<{ from: NodeId; to: NodeId; weight: number }> = [];
  for (const id of ids) {
    for (const e of graph.outEdges(id) as Edge<E>[]) {
      result.push({
        from: normalizeId(e.from),
        to: normalizeId(e.to),
        weight: assertFiniteWeight(e.weight),
      });
    }
  }
  return result;
}

// ── Bellman-Ford ─────────────────────────────────────────────────

/**
 * Bellman-Ford single-source shortest paths.
 * Supports negative edge weights. Detects negative cycles.
 * In an undirected graph an edge can be walked both ways, so any negative
 * edge forms a negative cycle (u → v → u) and causes a throw.
 *
 * @returns Distance and predecessor maps, or throws if a negative cycle is reachable.
 */
export function bellmanFord<T, E>(
  graph: Graph<T, E>,
  source: NodeId
): { distances: DistanceMap; predecessors: PredecessorMap } {
  const normSource = normalizeId(source);
  const ids = graph.nodeIds().map(normalizeId);
  const dist: DistanceMap = new Map();
  const prev: PredecessorMap = new Map();

  for (const id of ids) {
    dist.set(id, Infinity);
    prev.set(id, null);
  }
  if (dist.has(normSource)) {
    dist.set(normSource, 0);
  }

  const allEdges = traversableEdges(graph, ids);
  const n = ids.length;

  // Relax edges n-1 times
  for (let i = 0; i < n - 1; i++) {
    let changed = false;
    for (const e of allEdges) {
      const du = dist.get(e.from);
      if (du === undefined || du === Infinity) continue;
      const dt = dist.get(e.to);
      if (dt === undefined) continue;
      const alt = du + e.weight;
      if (!Number.isFinite(alt)) {
        throw new RangeError("Shortest-path distance overflowed finite number range");
      }
      if (alt < dt) {
        dist.set(e.to, alt);
        prev.set(e.to, e.from);
        changed = true;
      }
    }
    if (!changed) break;
  }

  // Check for negative cycles
  for (const e of allEdges) {
    const du = dist.get(e.from);
    if (du === undefined || du === Infinity) continue;
    const dt = dist.get(e.to);
    if (dt === undefined) continue;
    const alt = du + e.weight;
    if (!Number.isFinite(alt)) {
      throw new RangeError("Shortest-path distance overflowed finite number range");
    }
    if (alt < dt) {
      throw new Error("Graph contains a negative-weight cycle");
    }
  }

  return { distances: dist, predecessors: prev };
}

/**
 * Bellman-Ford shortest path between two nodes.
 * Returns the path and distance, or undefined if unreachable.
 * Throws if a negative cycle is reachable from the source.
 */
export function bellmanFordPath<T, E>(
  graph: Graph<T, E>,
  source: NodeId,
  target: NodeId
): ShortestPathResult | undefined {
  const normTarget = normalizeId(target);
  const { distances, predecessors } = bellmanFord(graph, source);
  const d = distances.get(normTarget);
  if (d === undefined || d === Infinity) return undefined;
  if (!Number.isFinite(d)) {
    throw new RangeError("Shortest-path distance overflowed finite number range");
  }

  const path: NodeId[] = [];
  const seen = new Set<NodeId>();
  let cur: NodeId | null = normTarget;
  while (cur !== null) {
    if (seen.has(cur)) {
      throw new Error("Graph contains a negative-weight cycle");
    }
    seen.add(cur);
    path.push(cur);
    cur = predecessors.get(cur) ?? null;
  }
  path.reverse();
  return { distance: d, path };
}

// ── Floyd-Warshall ───────────────────────────────────────────────

/**
 * Floyd-Warshall all-pairs shortest paths.
 * Returns distance and next-hop matrices for path reconstruction.
 * As with Bellman-Ford, any negative edge in an undirected graph is a
 * negative cycle.
 *
 * @throws If the graph contains a negative cycle (detected via negative diagonal).
 */
export function floydWarshall<T, E>(
  graph: Graph<T, E>
): { distances: DistanceMatrix; nextHop: NextHopMatrix } {
  const ids = graph.nodeIds().map(normalizeId);
  const dist: DistanceMatrix = new Map();
  const next: NextHopMatrix = new Map();

  // Initialize
  for (const u of ids) {
    dist.set(u, new Map());
    next.set(u, new Map());
    for (const v of ids) {
      dist.get(u)!.set(v, Object.is(u, v) ? 0 : Infinity);
      next.get(u)!.set(v, null);
    }
  }

  // Seed with direct edges
  for (const e of traversableEdges(graph, ids)) {
    const row = dist.get(e.from);
    if (!row || !row.has(e.to)) continue;
    const current = row.get(e.to)!;
    if (e.weight < current) {
      row.set(e.to, e.weight);
      next.get(e.from)!.set(e.to, e.to);
    }
  }

  // Relax through each intermediate
  for (const k of ids) {
    for (const i of ids) {
      const ik = dist.get(i)!.get(k)!;
      if (ik === Infinity) continue;
      for (const j of ids) {
        const kj = dist.get(k)!.get(j)!;
        if (kj === Infinity) continue;
        const through = ik + kj;
        if (!Number.isFinite(through)) {
          throw new RangeError("Shortest-path distance overflowed finite number range");
        }
        if (through < dist.get(i)!.get(j)!) {
          dist.get(i)!.set(j, through);
          next.get(i)!.set(j, next.get(i)!.get(k) ?? null);
        }
      }
    }
  }

  // Negative cycle detection
  for (const id of ids) {
    if (dist.get(id)!.get(id)! < 0) {
      throw new Error("Graph contains a negative-weight cycle");
    }
  }

  return { distances: dist, nextHop: next };
}

/**
 * Walks the `nextHop` matrix from `floydWarshall` to rebuild the node sequence
 * from `source` to `target`, inclusive. Returns undefined when `target` is
 * unreachable, when either node is missing from the matrix, when `source === target`,
 * or if the supplied matrix contains a cycle.
 */
export function reconstructPath(
  nextHop: NextHopMatrix,
  source: NodeId,
  target: NodeId
): NodeId[] | undefined {
  const normSource = normalizeId(source);
  const normTarget = normalizeId(target);
  const firstHop = nextHop.get(normSource)?.get(normTarget);
  if (firstHop === null || firstHop === undefined) return undefined;
  if (Object.is(normSource, normTarget)) return undefined;

  const path: NodeId[] = [normSource];
  const visited = new Set<NodeId>([normSource]);
  let cur = normSource;
  while (!Object.is(cur, normTarget)) {
    const hop = nextHop.get(cur)?.get(normTarget);
    if (hop === null || hop === undefined) return undefined;
    const normHop = normalizeId(hop);
    if (visited.has(normHop)) return undefined;
    visited.add(normHop);
    path.push(normHop);
    cur = normHop;
  }
  return path;
}

// ── A* ───────────────────────────────────────────────────────────

/**
 * A* shortest path with a heuristic function.
 * Expanded nodes are closed and never reopened, so the heuristic must be
 * consistent (h(u) <= w(u,v) + h(v), which implies admissible) for the
 * result to be optimal; an admissible but inconsistent heuristic can return
 * a longer path.
 *
 * The open list is a binary min-heap ordered by f = g + h, with ties broken
 * toward the larger g (the node closer to the goal). It uses lazy deletion:
 * when a node's cost improves a new entry is pushed and the outdated one is
 * skipped when popped. Each step is O(log k) in the open-list size, so a full
 * search is O(E log E).
 *
 * @param heuristic - Estimates cost from a node to the goal; called as `heuristic(node, goal)`.
 * @param options - Optional search limits; see {@link AStarOptions}.
 * @returns Shortest path result, or undefined if the goal is unreachable or
 *   `maxExpansions` was reached before the goal was found.
 */
export function astar<T, E>(
  graph: Graph<T, E>,
  start: NodeId,
  goal: NodeId,
  heuristic: Heuristic,
  options: AStarOptions = {}
): ShortestPathResult | undefined {
  const normStart = normalizeId(start);
  const normGoal = normalizeId(goal);
  const maxExpansions = options.maxExpansions ?? Infinity;
  if (typeof maxExpansions !== "number" || Number.isNaN(maxExpansions) || maxExpansions < 0) {
    throw new RangeError("maxExpansions must be a non-negative number");
  }

  const startExists =
    graph.hasNode(normStart) || graph.outDegree(normStart) > 0 || graph.inDegree(normStart) > 0;
  const goalExists =
    graph.hasNode(normGoal) || graph.outDegree(normGoal) > 0 || graph.inDegree(normGoal) > 0;
  if (!startExists || !goalExists) return undefined;

  const gScore = new Map<NodeId, number>();
  const prev = new Map<NodeId, NodeId | null>();
  const closed = new Set<NodeId>();

  interface OpenEntry {
    node: NodeId;
    g: number;
    f: number;
  }
  const open = new MinHeap<OpenEntry>((a, b) => a.f < b.f || (a.f === b.f && a.g > b.g));

  const initialH = heuristic(normStart, normGoal);
  if (typeof initialH !== "number" || !Number.isFinite(initialH)) {
    throw new RangeError("Heuristic must return a finite number");
  }
  gScore.set(normStart, 0);
  prev.set(normStart, null);
  open.push({ node: normStart, g: 0, f: initialH });

  let expansions = 0;
  while (open.size > 0) {
    const entry = open.pop()!;
    const current = entry.node;
    if (closed.has(current) || entry.g > gScore.get(current)!) continue;

    if (Object.is(current, normGoal)) {
      const path: NodeId[] = [];
      const seen = new Set<NodeId>();
      let cur: NodeId | null = normGoal;
      while (cur !== null) {
        if (seen.has(cur)) {
          throw new RangeError("Cyclic predecessor chain in astar");
        }
        seen.add(cur);
        path.push(cur);
        cur = prev.get(cur) ?? null;
      }
      path.reverse();
      return { distance: gScore.get(normGoal)!, path };
    }

    if (expansions >= maxExpansions) return undefined;
    expansions++;
    closed.add(current);

    for (const edge of graph.outEdges(current)) {
      const to = normalizeId(edge.to);
      const weight = assertFiniteWeight(edge.weight);
      if (weight < 0) {
        throw new RangeError("A* requires non-negative edge weights");
      }
      if (closed.has(to)) continue;

      const tentativeG = entry.g + weight;
      if (!Number.isFinite(tentativeG)) {
        throw new RangeError("Shortest-path distance overflowed finite number range");
      }
      const currentG = gScore.get(to) ?? Infinity;

      if (tentativeG < currentG) {
        const h = heuristic(to, normGoal);
        if (typeof h !== "number" || !Number.isFinite(h)) {
          throw new RangeError("Heuristic must return a finite number");
        }
        const fScore = tentativeG + h;
        if (!Number.isFinite(fScore)) {
          throw new RangeError("A* priority score overflowed finite number range");
        }
        prev.set(to, current);
        gScore.set(to, tentativeG);
        open.push({ node: to, g: tentativeG, f: fScore });
      }
    }
  }

  return undefined;
}
