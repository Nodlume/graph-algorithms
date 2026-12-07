/**
 * Maximum flow over a weighted directed graph. The residual network is built
 * in nested `NodeId` maps, so endpoint types and delimiters never collide and
 * the input graph is only read, never mutated.
 */
import type { Graph, NodeId } from "@quokkaquery/graph";
import type { MaxFlowResult } from "./types.js";

function normalizeId(id: NodeId): NodeId {
  if ((typeof id !== "string" && typeof id !== "number") || Number.isNaN(id)) {
    throw new TypeError("NodeId must be a string or non-NaN number");
  }
  return id === 0 ? 0 : id;
}

function getPair(map: Map<NodeId, Map<NodeId, number>>, u: NodeId, v: NodeId): number {
  return map.get(u)?.get(v) ?? 0;
}

function setPair(map: Map<NodeId, Map<NodeId, number>>, u: NodeId, v: NodeId, val: number): void {
  let row = map.get(u);
  if (!row) {
    row = new Map<NodeId, number>();
    map.set(u, row);
  }
  row.set(v, val);
}

/**
 * Edmonds-Karp maximum flow algorithm (BFS-based Ford-Fulkerson).
 * Edge weights are treated as finite non-negative capacities.
 *
 * @returns Maximum flow value, legacy `"from->to"` flow map, and typed `edgeFlows` map.
 */
export function maxFlow<T, E>(
  graph: Graph<T, E>,
  source: NodeId,
  sink: NodeId
): MaxFlowResult {
  const normSource = normalizeId(source);
  const normSink = normalizeId(sink);

  const residual = new Map<NodeId, Map<NodeId, number>>();
  const netFlow = new Map<NodeId, Map<NodeId, number>>();
  const adj = new Map<NodeId, Set<NodeId>>();

  function ensureAdj(id: NodeId): void {
    if (!adj.has(id)) adj.set(id, new Set());
  }

  for (const rawId of graph.nodeIds()) {
    ensureAdj(normalizeId(rawId));
  }

  for (const e of graph.edges()) {
    const u = normalizeId(e.from);
    const v = normalizeId(e.to);
    if (typeof e.weight !== "number" || !Number.isFinite(e.weight) || e.weight < 0) {
      throw new RangeError("Edge capacities in maxFlow must be finite non-negative numbers");
    }
    ensureAdj(u);
    ensureAdj(v);
    if (Object.is(u, v) || e.weight === 0) continue;

    setPair(residual, u, v, getPair(residual, u, v) + e.weight);
    if (residual.get(v)?.get(u) === undefined) {
      setPair(residual, v, u, 0);
    }
    adj.get(u)!.add(v);
    adj.get(v)!.add(u);
  }

  if (Object.is(normSource, normSink) || !adj.has(normSource) || !adj.has(normSink)) {
    return { maxFlow: 0, flow: new Map(), edgeFlows: new Map() };
  }

  let totalFlow = 0;

  function bfs(): NodeId[] | null {
    const parent = new Map<NodeId, NodeId>();
    const visited = new Set<NodeId>([normSource]);
    const queue: NodeId[] = [normSource];
    let head = 0;

    while (head < queue.length) {
      const u = queue[head++]!;
      for (const v of adj.get(u) ?? []) {
        if (!visited.has(v) && getPair(residual, u, v) > 0) {
          visited.add(v);
          parent.set(v, u);
          if (Object.is(v, normSink)) {
            const path: NodeId[] = [normSink];
            let cur = normSink;
            let hops = 0;
            while (!Object.is(cur, normSource)) {
              const p = parent.get(cur);
              if (p === undefined || ++hops > adj.size) {
                throw new Error("Invalid augmenting path in maxFlow");
              }
              path.push(p);
              cur = p;
            }
            path.reverse();
            return path;
          }
          queue.push(v);
        }
      }
    }
    return null;
  }

  let path: NodeId[] | null;
  while ((path = bfs()) !== null) {
    let bottleneck = Infinity;
    for (let i = 0; i < path.length - 1; i++) {
      bottleneck = Math.min(bottleneck, getPair(residual, path[i]!, path[i + 1]!));
    }
    if (!(bottleneck > 0) || !Number.isFinite(bottleneck)) break;

    for (let i = 0; i < path.length - 1; i++) {
      const u = path[i]!;
      const v = path[i + 1]!;
      setPair(residual, u, v, getPair(residual, u, v) - bottleneck);
      setPair(residual, v, u, getPair(residual, v, u) + bottleneck);

      const revUsed = getPair(netFlow, v, u);
      const cancel = Math.min(bottleneck, revUsed);
      if (cancel > 0) {
        setPair(netFlow, v, u, revUsed - cancel);
      }
      const fwdAdd = bottleneck - cancel;
      if (fwdAdd > 0) {
        setPair(netFlow, u, v, getPair(netFlow, u, v) + fwdAdd);
      }
    }

    totalFlow += bottleneck;
    if (!Number.isFinite(totalFlow)) {
      throw new RangeError("Maximum flow overflowed finite number range");
    }
  }

  const flow = new Map<string, number>();
  const edgeFlows = new Map<NodeId, Map<NodeId, number>>();
  for (const [u, targets] of netFlow) {
    for (const [v, val] of targets) {
      if (val > 0) {
        setPair(edgeFlows, u, v, val);
        const k = `${u}->${v}`;
        flow.set(k, (flow.get(k) ?? 0) + val);
      }
    }
  }

  return { maxFlow: totalFlow, flow, edgeFlows };
}
