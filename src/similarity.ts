/**
 * Neighborhood-overlap node similarity and link-prediction scores. Every
 * measure here is computed only from outgoing neighborhoods and degrees, so
 * edge data and weights are ignored.
 */
import type { Graph, NodeId } from "@quokkaquery/graph";
import type { NodePairScore } from "./types.js";

function normalizeId(id: NodeId): NodeId {
  if ((typeof id !== "string" && typeof id !== "number") || Number.isNaN(id)) {
    throw new TypeError("NodeId must be a string or non-NaN number");
  }
  return id === 0 ? 0 : id;
}

function distinctNeighborCount<T, E>(graph: Graph<T, E>, node: NodeId): number {
  const seen = new Set<NodeId>();
  for (const raw of graph.neighbors(node)) {
    seen.add(normalizeId(raw));
  }
  return seen.size;
}

/**
 * Jaccard similarity between two nodes based on shared neighbors.
 * J(a,b) = |N(a) ∩ N(b)| / |N(a) ∪ N(b)|
 *
 * @returns Score between 0 and 1, or undefined if both nodes have no neighbors.
 */
export function jaccardSimilarity<T, E>(
  graph: Graph<T, E>,
  a: NodeId,
  b: NodeId
): number | undefined {
  const setA = new Set(graph.neighbors(normalizeId(a)).map(normalizeId));
  const setB = new Set(graph.neighbors(normalizeId(b)).map(normalizeId));
  if (setA.size === 0 && setB.size === 0) return undefined;

  let intersection = 0;
  for (const n of setA) {
    if (setB.has(n)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Jaccard similarity for all pairs with score > 0.
 */
export function allJaccardSimilarities<T, E>(
  graph: Graph<T, E>
): NodePairScore[] {
  const ids = graph.nodeIds().map(normalizeId);
  const neighborSets = new Map<NodeId, Set<NodeId>>();
  for (const id of ids) {
    neighborSets.set(id, new Set(graph.neighbors(id).map(normalizeId)));
  }

  const pairs: NodePairScore[] = [];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = ids[i]!;
      const b = ids[j]!;
      const setA = neighborSets.get(a)!;
      const setB = neighborSets.get(b)!;
      if (setA.size === 0 && setB.size === 0) continue;

      let intersection = 0;
      for (const n of setA) {
        if (setB.has(n)) intersection++;
      }
      if (intersection === 0) continue;

      const union = setA.size + setB.size - intersection;
      pairs.push({ a, b, score: intersection / union });
    }
  }

  return pairs;
}

/**
 * Cosine similarity between two nodes' neighbor vectors.
 * Treats the adjacency row as a binary vector.
 *
 * cos(a,b) = |N(a) ∩ N(b)| / (√|N(a)| * √|N(b)|)
 *
 * @returns Score between 0 and 1, or undefined if either node has no
 *   neighbors (unlike Jaccard, which needs both to be empty).
 */
export function cosineSimilarity<T, E>(
  graph: Graph<T, E>,
  a: NodeId,
  b: NodeId
): number | undefined {
  const setA = new Set(graph.neighbors(normalizeId(a)).map(normalizeId));
  const setB = new Set(graph.neighbors(normalizeId(b)).map(normalizeId));
  if (setA.size === 0 || setB.size === 0) return undefined;

  let intersection = 0;
  for (const n of setA) {
    if (setB.has(n)) intersection++;
  }
  return intersection / (Math.sqrt(setA.size) * Math.sqrt(setB.size));
}

/**
 * Distinct neighbors shared by both nodes, returned as IDs (not a count) in the
 * order `graph.neighbors(a)` first yields them; take `.length` for the classic score.
 */
export function commonNeighbors<T, E>(
  graph: Graph<T, E>,
  a: NodeId,
  b: NodeId
): NodeId[] {
  const setB = new Set(graph.neighbors(normalizeId(b)).map(normalizeId));
  const seen = new Set<NodeId>();
  const shared: NodeId[] = [];
  for (const raw of graph.neighbors(normalizeId(a))) {
    const n = normalizeId(raw);
    if (setB.has(n) && !seen.has(n)) {
      seen.add(n);
      shared.push(n);
    }
  }
  return shared;
}

/**
 * Adamic-Adar index: weighted common neighbors.
 * Weights each shared neighbor by 1/log(degree), giving more weight
 * to neighbors that are themselves less connected (more "specific").
 *
 * AA(a,b) = Σ_{z ∈ N(a) ∩ N(b)} 1 / log(|N(z)|)
 *
 * Uses the natural log. Shared neighbors of degree 1 are skipped, since
 * log(1) = 0 would divide by zero.
 */
export function adamicAdar<T, E>(
  graph: Graph<T, E>,
  a: NodeId,
  b: NodeId
): number {
  const setA = new Set(graph.neighbors(normalizeId(a)).map(normalizeId));
  const setB = new Set(graph.neighbors(normalizeId(b)).map(normalizeId));
  let score = 0;
  for (const z of setA) {
    if (setB.has(z)) {
      const deg = distinctNeighborCount(graph, z);
      if (deg > 1) {
        score += 1 / Math.log(deg);
      }
    }
  }
  return score;
}

/**
 * Preferential attachment score: product of degrees.
 * PA(a,b) = |N(a)| * |N(b)|
 *
 * Higher for nodes that are both well-connected.
 */
export function preferentialAttachment<T, E>(
  graph: Graph<T, E>,
  a: NodeId,
  b: NodeId
): number {
  return distinctNeighborCount(graph, normalizeId(a)) * distinctNeighborCount(graph, normalizeId(b));
}

/**
 * Resource Allocation index.
 * RA(a,b) = Σ_{z ∈ N(a) ∩ N(b)} 1 / |N(z)|
 *
 * Similar to Adamic-Adar but without the log.
 */
export function resourceAllocation<T, E>(
  graph: Graph<T, E>,
  a: NodeId,
  b: NodeId
): number {
  const setA = new Set(graph.neighbors(normalizeId(a)).map(normalizeId));
  const setB = new Set(graph.neighbors(normalizeId(b)).map(normalizeId));
  let score = 0;
  for (const z of setA) {
    if (setB.has(z)) {
      const deg = distinctNeighborCount(graph, z);
      if (deg > 0) {
        score += 1 / deg;
      }
    }
  }
  return score;
}
