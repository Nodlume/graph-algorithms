/**
 * Node-pair association scores derived from shared neighbors: raw
 * co-occurrence counts and PMI/PPMI. Each function compares every unordered
 * pair of nodes once (O(n²) pairs) and returns only pairs with a nonzero score.
 */
import type { Graph, NodeId } from "@quokkaquery/graph";
import type { NodePairScore } from "./types.js";

function normalizeId(id: NodeId): NodeId {
  if ((typeof id !== "string" && typeof id !== "number") || Number.isNaN(id)) {
    throw new TypeError("NodeId must be a string or non-NaN number");
  }
  return id === 0 ? 0 : id;
}

function buildNeighborSets<T, E>(graph: Graph<T, E>): {
  ids: NodeId[];
  neighborSets: Map<NodeId, Set<NodeId>>;
} {
  const seenIds = new Set<NodeId>();
  const ids: NodeId[] = [];
  for (const raw of graph.nodeIds()) {
    const id = normalizeId(raw);
    if (!seenIds.has(id)) {
      seenIds.add(id);
      ids.push(id);
    }
  }
  const neighborSets = new Map<NodeId, Set<NodeId>>();
  for (const id of ids) {
    const s = new Set<NodeId>();
    for (const rawN of graph.neighbors(id)) {
      s.add(normalizeId(rawN));
    }
    neighborSets.set(id, s);
  }
  return { ids, neighborSets };
}

/**
 * Co-occurrence matrix from shared neighbors.
 * For each pair (a, b), counts how many neighbors they share.
 * Only returns pairs with count > 0.
 *
 * For directed graphs, uses outgoing neighbors.
 */
export function cooccurrenceMatrix<T, E>(
  graph: Graph<T, E>
): NodePairScore[] {
  const { ids, neighborSets } = buildNeighborSets(graph);

  const pairs: NodePairScore[] = [];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = ids[i];
      const b = ids[j];
      const setA = neighborSets.get(a)!;
      const setB = neighborSets.get(b)!;
      let count = 0;
      for (const n of setA) {
        if (setB.has(n)) count++;
      }
      if (count > 0) {
        pairs.push({ a, b, score: count });
      }
    }
  }

  return pairs;
}

/**
 * Pointwise Mutual Information (PMI) for node co-occurrence.
 * Measures how much more often two nodes share neighbors than expected by chance.
 *
 * PMI(a, b) = log2(P(a,b) / (P(a) * P(b)))
 * where P(a,b) = shared neighbors / total nodes,
 *       P(a) = degree(a) / total nodes.
 *
 * Only returns pairs with positive PMI (co-occur more than expected).
 */
export function pmi<T, E>(graph: Graph<T, E>): NodePairScore[] {
  const { ids, neighborSets } = buildNeighborSets(graph);
  const n = ids.length;
  if (n === 0) return [];

  const pairs: NodePairScore[] = [];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = ids[i];
      const b = ids[j];
      const setA = neighborSets.get(a)!;
      const setB = neighborSets.get(b)!;

      let shared = 0;
      for (const x of setA) {
        if (setB.has(x)) shared++;
      }
      if (shared === 0) continue;

      const pAB = shared / n;
      const pA = setA.size / n;
      const pB = setB.size / n;
      if (pA === 0 || pB === 0) continue;

      const score = Math.log2(pAB / (pA * pB));
      if (score > 0) {
        pairs.push({ a, b, score });
      }
    }
  }

  return pairs;
}

/**
 * Positive PMI (PPMI) — same as PMI but clamps negative values to 0.
 * Pairs whose clamped score is 0 are omitted, so only pairs with strictly
 * positive PMI are returned and the output matches `pmi`.
 */
export function ppmi<T, E>(graph: Graph<T, E>): NodePairScore[] {
  const { ids, neighborSets } = buildNeighborSets(graph);
  const n = ids.length;
  if (n === 0) return [];

  const pairs: NodePairScore[] = [];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = ids[i];
      const b = ids[j];
      const setA = neighborSets.get(a)!;
      const setB = neighborSets.get(b)!;

      let shared = 0;
      for (const x of setA) {
        if (setB.has(x)) shared++;
      }
      if (shared === 0) continue;

      const pAB = shared / n;
      const pA = setA.size / n;
      const pB = setB.size / n;
      if (pA === 0 || pB === 0) continue;

      const score = Math.max(0, Math.log2(pAB / (pA * pB)));
      if (score > 0) {
        pairs.push({ a, b, score });
      }
    }
  }

  return pairs;
}
