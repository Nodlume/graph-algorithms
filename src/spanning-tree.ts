/**
 * Minimum spanning tree algorithms. Both return the selected edges
 * rather than a new graph; edge weights are read from `Edge.weight`.
 */
import type { Graph, NodeId, Edge } from "@quokkaquery/graph";

function normalizeId(id: NodeId): NodeId {
  if ((typeof id !== "string" && typeof id !== "number") || Number.isNaN(id)) {
    throw new TypeError("NodeId must be a string or non-NaN number");
  }
  return id === 0 ? 0 : id;
}

function assertValidWeight(weight: number): void {
  if (typeof weight !== "number" || !Number.isFinite(weight)) {
    throw new RangeError("Edge weight must be a finite number");
  }
}

/**
 * Kruskal's minimum spanning tree / forest.
 * Works on undirected graphs. For directed graphs, operates on
 * edges as if they were undirected.
 *
 * @returns Array of edges forming the MST, sorted by weight.
 */
export function kruskal<T, E>(graph: Graph<T, E>): Edge<E>[] {
  const parent = new Map<NodeId, NodeId>();
  const rank = new Map<NodeId, number>();

  function ensureVertex(rawId: NodeId): NodeId {
    const id = normalizeId(rawId);
    if (!parent.has(id)) {
      parent.set(id, id);
      rank.set(id, 0);
    }
    return id;
  }

  for (const id of graph.nodeIds()) {
    ensureVertex(id);
  }

  const rawEdges = graph.edges();
  for (const e of rawEdges) {
    ensureVertex(e.from);
    ensureVertex(e.to);
    assertValidWeight(e.weight);
  }

  function find(x: NodeId): NodeId {
    while (!Object.is(parent.get(x), x)) {
      const p = parent.get(x)!;
      parent.set(x, parent.get(p)!);
      x = parent.get(x)!;
    }
    return x;
  }

  function union(a: NodeId, b: NodeId): boolean {
    const ra = find(a);
    const rb = find(b);
    if (Object.is(ra, rb)) return false;
    const rankA = rank.get(ra)!;
    const rankB = rank.get(rb)!;
    if (rankA < rankB) {
      parent.set(ra, rb);
    } else if (rankA > rankB) {
      parent.set(rb, ra);
    } else {
      parent.set(rb, ra);
      rank.set(ra, rankA + 1);
    }
    return true;
  }

  const edges = [...rawEdges].sort((a, b) => a.weight - b.weight);
  const mst: Edge<E>[] = [];

  for (const e of edges) {
    if (union(normalizeId(e.from), normalizeId(e.to))) {
      mst.push(e);
    }
  }

  return mst;
}

/**
 * Prim's minimum spanning tree starting from a given node.
 * Works on undirected graphs. Only edges returned by `outEdges` are
 * followed, so on a directed graph the tree covers just the nodes
 * reachable from `start` along edge direction.
 *
 * Unlike {@link kruskal}, this does not produce a forest: on a
 * disconnected graph the result spans only the start node's component.
 *
 * @param start Root of the tree; defaults to the first id from `graph.nodeIds()`.
 * @returns Edges in the order they were added to the tree (not globally
 *   sorted by weight); empty for a graph with no nodes.
 */
export function prim<T, E>(graph: Graph<T, E>, start?: NodeId): Edge<E>[] {
  const ids = graph.nodeIds().map(normalizeId);
  if (ids.length === 0) return [];

  const startNode = start === undefined ? ids[0]! : normalizeId(start);
  const inMST = new Set<NodeId>();
  const mst: Edge<E>[] = [];
  const candidates: Edge<E>[] = [];

  inMST.add(startNode);
  for (const e of graph.outEdges(startNode)) {
    normalizeId(e.to);
    assertValidWeight(e.weight);
    candidates.push(e);
  }

  while (candidates.length > 0 && inMST.size < ids.length) {
    candidates.sort((a, b) => a.weight - b.weight);
    let picked = -1;
    for (let i = 0; i < candidates.length; i++) {
      if (!inMST.has(normalizeId(candidates[i]!.to))) {
        picked = i;
        break;
      }
    }
    if (picked === -1) break;

    const edge = candidates.splice(picked, 1)[0]!;
    const target = normalizeId(edge.to);
    inMST.add(target);
    mst.push(edge);

    for (const e of graph.outEdges(target)) {
      const next = normalizeId(e.to);
      assertValidWeight(e.weight);
      if (!inMST.has(next)) {
        candidates.push(e);
      }
    }
  }

  return mst;
}
