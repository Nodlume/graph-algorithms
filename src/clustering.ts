/**
 * Local structure and community detection: per-node and average clustering
 * coefficients, triangle counts, label propagation and Louvain-style
 * community assignment, and a modularity score for judging an assignment.
 */
import type { Graph, NodeId } from "@quokkaquery/graph";
import type { LabelPropagationOptions } from "./types.js";

function normalizeId(id: NodeId): NodeId {
  if ((typeof id !== "string" && typeof id !== "number") || Number.isNaN(id)) {
    throw new TypeError("NodeId must be a string or non-NaN number");
  }
  return id === 0 ? 0 : id;
}

function distinctNeighbors<T, E>(graph: Graph<T, E>, node: NodeId): NodeId[] {
  const seen = new Set<NodeId>();
  for (const raw of graph.neighbors(node)) {
    const n = normalizeId(raw);
    if (!Object.is(n, node)) seen.add(n);
  }
  return [...seen];
}

function computeLocalCoefficient(
  neighbors: NodeId[],
  adjOf: (id: NodeId) => Set<NodeId>
): number {
  const k = neighbors.length;
  if (k < 2) return 0;

  let triangles = 0;
  for (let i = 0; i < k; i++) {
    const u = neighbors[i]!;
    const outU = adjOf(u);
    for (let j = i + 1; j < k; j++) {
      const v = neighbors[j]!;
      if (outU.has(v) || adjOf(v).has(u)) {
        triangles++;
      }
    }
  }
  return (2 * triangles) / (k * (k - 1));
}

/**
 * Local clustering coefficient for a single node.
 * Measures how close a node's distinct neighbors are to forming a clique.
 *
 * C(v) = 2 * triangles(v) / (degree(v) * (degree(v) - 1))
 *
 * Returns 0 for nodes with fewer than 2 distinct neighbors.
 */
export function localClusteringCoefficient<T, E>(
  graph: Graph<T, E>,
  node: NodeId
): number {
  const normNode = normalizeId(node);
  const neighbors = distinctNeighbors(graph, normNode);
  if (neighbors.length < 2) return 0;

  const cache = new Map<NodeId, Set<NodeId>>();
  const adjOf = (id: NodeId): Set<NodeId> => {
    let set = cache.get(id);
    if (!set) {
      set = new Set<NodeId>();
      for (const raw of graph.neighbors(id)) {
        set.add(normalizeId(raw));
      }
      cache.set(id, set);
    }
    return set;
  };

  return computeLocalCoefficient(neighbors, adjOf);
}

/**
 * Clustering coefficient for all nodes.
 */
export function clusteringCoefficients<T, E>(
  graph: Graph<T, E>
): Map<NodeId, number> {
  const ids = graph.nodeIds().map(normalizeId);
  const adj = new Map<NodeId, Set<NodeId>>();
  const distinctList = new Map<NodeId, NodeId[]>();

  for (const id of ids) {
    const set = new Set<NodeId>();
    for (const raw of graph.neighbors(id)) {
      const n = normalizeId(raw);
      if (!Object.is(n, id)) set.add(n);
    }
    adj.set(id, set);
    distinctList.set(id, [...set]);
  }

  const adjOf = (id: NodeId): Set<NodeId> => {
    let set = adj.get(id);
    if (!set) {
      set = new Set<NodeId>();
      for (const raw of graph.neighbors(id)) {
        const n = normalizeId(raw);
        if (!Object.is(n, id)) set.add(n);
      }
      adj.set(id, set);
    }
    return set;
  };

  const result = new Map<NodeId, number>();
  for (const id of ids) {
    result.set(id, computeLocalCoefficient(distinctList.get(id)!, adjOf));
  }
  return result;
}

/**
 * Global clustering coefficient (average of local coefficients).
 */
export function globalClusteringCoefficient<T, E>(
  graph: Graph<T, E>
): number {
  const coeffs = clusteringCoefficients(graph);
  if (coeffs.size === 0) return 0;
  let sum = 0;
  for (const c of coeffs.values()) sum += c;
  return sum / coeffs.size;
}

/**
 * Count the number of triangles each node participates in.
 */
export function triangleCount<T, E>(
  graph: Graph<T, E>
): Map<NodeId, number> {
  const ids = graph.nodeIds().map(normalizeId);
  const counts = new Map<NodeId, number>();
  const rank = new Map<NodeId, number>();
  const neighborSets = new Map<NodeId, Set<NodeId>>();

  ids.forEach((id, idx) => {
    counts.set(id, 0);
    rank.set(id, idx);
    const set = new Set<NodeId>();
    for (const raw of graph.neighbors(id)) {
      const n = normalizeId(raw);
      if (!Object.is(n, id)) set.add(n);
    }
    neighborSets.set(id, set);
  });

  for (const u of ids) {
    const rankU = rank.get(u)!;
    const neighborsU = [...neighborSets.get(u)!].filter((v) => {
      const rv = rank.get(v);
      return rv !== undefined && rv > rankU;
    });
    for (let i = 0; i < neighborsU.length; i++) {
      const v = neighborsU[i]!;
      const setV = neighborSets.get(v)!;
      for (let j = i + 1; j < neighborsU.length; j++) {
        const w = neighborsU[j]!;
        if (setV.has(w)) {
          counts.set(u, counts.get(u)! + 1);
          counts.set(v, counts.get(v)! + 1);
          counts.set(w, counts.get(w)! + 1);
        }
      }
    }
  }

  return counts;
}

/**
 * Small seeded pseudo-random generator (mulberry32) returning floats in [0, 1).
 * Not cryptographic; used only to make visiting orders reproducible.
 */
function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Label Propagation community detection.
 * Each node starts with its own label, then iteratively adopts
 * the most frequent label among its neighbors. Nodes are visited in a fresh
 * random order on each iteration, so the result can differ between runs
 * unless a `seed` is given.
 *
 * @param options - `{ maxIterations, seed }`, or the maximum iteration count
 *   alone (default 100).
 * @returns Map of node id → community label (a node id).
 */
export function labelPropagation<T, E>(
  graph: Graph<T, E>,
  options: number | LabelPropagationOptions = {}
): Map<NodeId, NodeId> {
  const { maxIterations = 100, seed } =
    typeof options === "number" ? { maxIterations: options } : options;
  if (typeof maxIterations !== "number" || Number.isNaN(maxIterations) || maxIterations < 0) {
    throw new RangeError("maxIterations must be a non-negative number");
  }
  const random = seed === undefined ? Math.random : seededRandom(seed);
  const ids = graph.nodeIds().map(normalizeId);
  const labels = new Map<NodeId, NodeId>();

  for (const id of ids) labels.set(id, id);

  for (let iter = 0; iter < maxIterations; iter++) {
    let changed = false;

    const shuffled = [...ids];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
    }

    for (const node of shuffled) {
      const neighbors = graph.neighbors(node).map(normalizeId);
      if (neighbors.length === 0) continue;

      const labelCounts = new Map<NodeId, number>();
      for (const n of neighbors) {
        const lbl = labels.get(n);
        if (lbl === undefined) continue;
        labelCounts.set(lbl, (labelCounts.get(lbl) ?? 0) + 1);
      }

      let maxCount = 0;
      let maxLabel = labels.get(node)!;
      for (const [lbl, count] of labelCounts) {
        if (count > maxCount || (count === maxCount && String(lbl) < String(maxLabel))) {
          maxCount = count;
          maxLabel = lbl;
        }
      }

      if (!Object.is(maxLabel, labels.get(node))) {
        labels.set(node, maxLabel);
        changed = true;
      }
    }

    if (!changed) break;
  }

  return labels;
}

/**
 * Extract communities from label propagation results.
 * @returns Array of communities, each being an array of node ids.
 */
export function extractCommunities(labels: Map<NodeId, NodeId>): NodeId[][] {
  const communities = new Map<NodeId, NodeId[]>();
  for (const [node, label] of labels) {
    if (!communities.has(label)) communities.set(label, []);
    communities.get(label)!.push(node);
  }
  return [...communities.values()];
}

/**
 * Louvain community detection (modularity optimization).
 * Runs only the local-moving phase: each node greedily joins the neighbouring
 * community with the largest positive gain, repeated for at most 20 passes.
 * There is no community-aggregation phase, so the result is a local optimum
 * rather than the full multi-level Louvain partition.
 *
 * @returns Map of node id → community id, renumbered to 0..k-1. A graph with
 *   zero total edge weight returns every node in its own community.
 */
export function louvain<T, E>(graph: Graph<T, E>): Map<NodeId, number> {
  const ids = graph.nodeIds().map(normalizeId);
  const community = new Map<NodeId, number>();
  let communityId = 0;
  for (const id of ids) {
    community.set(id, communityId++);
  }

  let totalWeight = 0;
  for (const e of graph.edges()) {
    if (typeof e.weight !== "number" || !Number.isFinite(e.weight) || e.weight < 0) {
      throw new RangeError("Louvain modularity requires finite non-negative edge weights");
    }
    totalWeight += e.weight;
  }
  if (!graph.directed) totalWeight *= 2;
  if (totalWeight === 0) return community;

  const weightedDeg = new Map<NodeId, number>();
  for (const id of ids) {
    let deg = 0;
    for (const e of graph.outEdges(id)) deg += e.weight;
    if (!graph.directed) {
      weightedDeg.set(id, deg);
    } else {
      for (const e of graph.inEdges(id)) deg += e.weight;
      weightedDeg.set(id, deg);
    }
  }

  const sigmaIn = new Map<number, number>();
  const sigmaTot = new Map<number, number>();
  for (const id of ids) {
    const c = community.get(id)!;
    sigmaIn.set(c, 0);
    sigmaTot.set(c, weightedDeg.get(id)!);
  }

  function weightToComm(node: NodeId, comm: number): number {
    let w = 0;
    for (const e of graph.outEdges(node)) {
      if (community.get(normalizeId(e.to)) === comm) w += e.weight;
    }
    return w;
  }

  let improved = true;
  let maxPasses = 20;
  while (improved && maxPasses-- > 0) {
    improved = false;
    for (const node of ids) {
      const nodeCom = community.get(node)!;
      const ki = weightedDeg.get(node)!;

      const kiIn = weightToComm(node, nodeCom);
      sigmaIn.set(nodeCom, (sigmaIn.get(nodeCom) ?? 0) - kiIn);
      sigmaTot.set(nodeCom, (sigmaTot.get(nodeCom) ?? 0) - ki);

      let bestCom = nodeCom;
      let bestDelta = 0;

      const neighborComms = new Set<number>();
      for (const rawN of graph.neighbors(node)) {
        const c = community.get(normalizeId(rawN));
        if (c !== undefined) neighborComms.add(c);
      }

      for (const c of neighborComms) {
        const kiC = weightToComm(node, c);
        const stot = sigmaTot.get(c) ?? 0;
        const delta = kiC - (stot * ki) / totalWeight;
        if (delta > bestDelta) {
          bestDelta = delta;
          bestCom = c;
        }
      }

      community.set(node, bestCom);
      const kiNew = weightToComm(node, bestCom);
      sigmaIn.set(bestCom, (sigmaIn.get(bestCom) ?? 0) + kiNew);
      sigmaTot.set(bestCom, (sigmaTot.get(bestCom) ?? 0) + ki);

      if (bestCom !== nodeCom) improved = true;
    }
  }

  const uniqueComms = [...new Set(community.values())];
  const remap = new Map<number, number>();
  uniqueComms.forEach((c, i) => remap.set(c, i));
  for (const [node, c] of community) {
    community.set(node, remap.get(c)!);
  }

  return community;
}

/**
 * Modularity score for a given community assignment.
 * Q = (1/2m) Σ [A_ij - (k_i * k_j)/(2m)] * δ(c_i, c_j)
 *
 * Compares every node pair, so cost is O(n²). Nodes missing from
 * `communities` all compare equal (undefined) and so count as one community.
 *
 * @returns Modularity value; 0 when total edge weight is 0. The [-0.5, 1]
 *   range holds for undirected graphs only. For directed graphs the
 *   normaliser is the plain edge-weight sum while degrees combine in- and
 *   out-weight, so the value can fall below -0.5.
 */
export function modularity<T, E>(
  graph: Graph<T, E>,
  communities: Map<NodeId, number>
): number {
  let totalWeight = 0;
  for (const e of graph.edges()) {
    if (typeof e.weight !== "number" || !Number.isFinite(e.weight) || e.weight < 0) {
      throw new RangeError("Modularity requires finite non-negative edge weights");
    }
    totalWeight += e.weight;
  }
  if (totalWeight === 0) return 0;

  const m2 = graph.directed ? totalWeight : totalWeight * 2;

  let q = 0;
  const ids = graph.nodeIds().map(normalizeId);
  for (const i of ids) {
    for (const j of ids) {
      if (communities.get(i) !== communities.get(j)) continue;
      let aij = 0;
      for (const edge of graph.outEdges(i)) {
        if (Object.is(normalizeId(edge.to), j)) aij += edge.weight;
      }
      const ki = weightedDegree(graph, i);
      const kj = weightedDegree(graph, j);
      q += aij - (ki * kj) / m2;
    }
  }

  return q / m2;
}

function weightedDegree<T, E>(graph: Graph<T, E>, node: NodeId): number {
  let deg = 0;
  for (const e of graph.outEdges(node)) deg += e.weight;
  if (graph.directed) {
    for (const e of graph.inEdges(node)) deg += e.weight;
  }
  return deg;
}
