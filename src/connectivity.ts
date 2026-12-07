/**
 * Connectivity structure of a graph: strongly connected components and their
 * condensation DAG, bridges, articulation points, and bipartiteness.
 *
 * All DFS and BFS traversals use explicit stacks and queues so deep graphs
 * never exhaust the JavaScript call stack.
 */
import { Graph as GraphClass, type NodeId } from "@quokkaquery/graph";
import type { Graph } from "@quokkaquery/graph";

function normalizeId(id: NodeId): NodeId {
  if ((typeof id !== "string" && typeof id !== "number") || Number.isNaN(id)) {
    throw new TypeError("NodeId must be a string or non-NaN number");
  }
  return id === 0 ? 0 : id;
}

// ── Strongly Connected Components ────────────────────────────────

/**
 * Tarjan's algorithm for strongly connected components.
 * Throws if the graph is undirected.
 *
 * @returns Array of components, each being an array of node ids.
 *          Components are in reverse topological order.
 */
export function stronglyConnectedComponents<T, E>(
  graph: Graph<T, E>
): NodeId[][] {
  if (!graph.directed) {
    throw new Error("Strongly connected components requires a directed graph");
  }

  let index = 0;
  const nodeIndex = new Map<NodeId, number>();
  const lowLink = new Map<NodeId, number>();
  const onStack = new Set<NodeId>();
  const stack: NodeId[] = [];
  const components: NodeId[][] = [];

  interface SccFrame {
    v: NodeId;
    neighbors: NodeId[];
    i: number;
  }
  const callStack: SccFrame[] = [];

  function enter(v: NodeId): void {
    nodeIndex.set(v, index);
    lowLink.set(v, index);
    index++;
    stack.push(v);
    onStack.add(v);
    const neighbors = graph.neighbors(v).map(normalizeId);
    callStack.push({ v, neighbors, i: 0 });
  }

  for (const rawId of graph.nodeIds()) {
    const startId = normalizeId(rawId);
    if (nodeIndex.has(startId)) continue;
    enter(startId);

    while (callStack.length > 0) {
      const top = callStack[callStack.length - 1]!;
      if (top.i < top.neighbors.length) {
        const w = top.neighbors[top.i++]!;
        if (!nodeIndex.has(w)) {
          enter(w);
        } else if (onStack.has(w)) {
          lowLink.set(top.v, Math.min(lowLink.get(top.v)!, nodeIndex.get(w)!));
        }
      } else {
        callStack.pop();
        if (callStack.length > 0) {
          const parent = callStack[callStack.length - 1]!;
          lowLink.set(parent.v, Math.min(lowLink.get(parent.v)!, lowLink.get(top.v)!));
        }
        if (lowLink.get(top.v) === nodeIndex.get(top.v)) {
          const component: NodeId[] = [];
          while (stack.length > 0) {
            const w = stack.pop()!;
            onStack.delete(w);
            component.push(w);
            if (Object.is(w, top.v)) break;
          }
          components.push(component);
        }
      }
    }
  }

  return components;
}

/**
 * Condensation graph: collapse each SCC into a single node.
 * The resulting DAG has SCC indices as node ids and data as the component members.
 * Edges between different SCCs are preserved (deduplicated).
 */
export function condensation<T, E>(
  graph: Graph<T, E>
): { components: NodeId[][]; dag: GraphClass<NodeId[], void> } {
  const components = stronglyConnectedComponents(graph);
  const nodeToComp = new Map<NodeId, number>();
  for (let i = 0; i < components.length; i++) {
    for (const id of components[i]!) {
      nodeToComp.set(id, i);
    }
  }

  const dag = new GraphClass<NodeId[], void>({ directed: true });
  for (let i = 0; i < components.length; i++) {
    dag.addNode(i, components[i]!);
  }

  const seenEdges = new Map<number, Set<number>>();
  for (const e of graph.edges()) {
    const from = nodeToComp.get(normalizeId(e.from));
    const to = nodeToComp.get(normalizeId(e.to));
    if (from === undefined || to === undefined || from === to) continue;
    let targets = seenEdges.get(from);
    if (!targets) {
      targets = new Set<number>();
      seenEdges.set(from, targets);
    }
    if (!targets.has(to)) {
      targets.add(to);
      dag.addEdge(from, to);
    }
  }

  return { components, dag };
}

// ── Bridges & Articulation Points ────────────────────────────────

/**
 * Find all bridges (cut edges) in an undirected graph.
 * A bridge is an edge whose removal disconnects the graph.
 *
 * Uses iterative Tarjan's bridge-finding algorithm.
 *
 * @returns Array of [parent, child] pairs in DFS-tree orientation, which
 *          may be the reverse of the edge's stored from/to.
 */
export function findBridges<T, E>(graph: Graph<T, E>): [NodeId, NodeId][] {
  let timer = 0;
  const disc = new Map<NodeId, number>();
  const low = new Map<NodeId, number>();
  const visited = new Set<NodeId>();
  const bridges: [NodeId, NodeId][] = [];

  interface BridgeFrame {
    u: NodeId;
    parent: NodeId | null;
    neighbors: NodeId[];
    i: number;
    skippedParent: boolean;
  }
  const stack: BridgeFrame[] = [];

  function enter(u: NodeId, parent: NodeId | null): void {
    visited.add(u);
    disc.set(u, timer);
    low.set(u, timer);
    timer++;
    const neighbors = graph.neighbors(u).map(normalizeId);
    stack.push({ u, parent, neighbors, i: 0, skippedParent: false });
  }

  for (const rawId of graph.nodeIds()) {
    const startId = normalizeId(rawId);
    if (visited.has(startId)) continue;
    enter(startId, null);

    while (stack.length > 0) {
      const frame = stack[stack.length - 1]!;
      if (frame.i < frame.neighbors.length) {
        const v = frame.neighbors[frame.i++]!;
        if (frame.parent !== null && Object.is(v, frame.parent) && !frame.skippedParent) {
          frame.skippedParent = true;
          continue;
        }
        if (!visited.has(v)) {
          enter(v, frame.u);
        } else {
          low.set(frame.u, Math.min(low.get(frame.u)!, disc.get(v)!));
        }
      } else {
        stack.pop();
        if (stack.length > 0) {
          const parentFrame = stack[stack.length - 1]!;
          const u = parentFrame.u;
          const v = frame.u;
          low.set(u, Math.min(low.get(u)!, low.get(v)!));
          if (low.get(v)! > disc.get(u)!) {
            bridges.push([u, v]);
          }
        }
      }
    }
  }

  return bridges;
}

/**
 * Find all articulation points (cut vertices) in an undirected graph.
 * An articulation point is a vertex whose removal disconnects the graph.
 *
 * @returns Array of node ids that are articulation points.
 */
export function findArticulationPoints<T, E>(graph: Graph<T, E>): NodeId[] {
  let timer = 0;
  const disc = new Map<NodeId, number>();
  const low = new Map<NodeId, number>();
  const visited = new Set<NodeId>();
  const ap = new Set<NodeId>();

  interface ApFrame {
    u: NodeId;
    parent: NodeId | null;
    neighbors: NodeId[];
    i: number;
    children: number;
    skippedParent: boolean;
  }
  const stack: ApFrame[] = [];

  function enter(u: NodeId, parent: NodeId | null): void {
    visited.add(u);
    disc.set(u, timer);
    low.set(u, timer);
    timer++;
    const neighbors = graph.neighbors(u).map(normalizeId);
    stack.push({ u, parent, neighbors, i: 0, children: 0, skippedParent: false });
  }

  for (const rawId of graph.nodeIds()) {
    const startId = normalizeId(rawId);
    if (visited.has(startId)) continue;
    enter(startId, null);

    while (stack.length > 0) {
      const frame = stack[stack.length - 1]!;
      if (frame.i < frame.neighbors.length) {
        const v = frame.neighbors[frame.i++]!;
        if (frame.parent !== null && Object.is(v, frame.parent) && !frame.skippedParent) {
          frame.skippedParent = true;
          continue;
        }
        if (!visited.has(v)) {
          frame.children++;
          enter(v, frame.u);
        } else {
          low.set(frame.u, Math.min(low.get(frame.u)!, disc.get(v)!));
        }
      } else {
        stack.pop();
        if (stack.length > 0) {
          const parentFrame = stack[stack.length - 1]!;
          const u = parentFrame.u;
          const v = frame.u;
          low.set(u, Math.min(low.get(u)!, low.get(v)!));
          if (parentFrame.parent === null && parentFrame.children > 1) ap.add(u);
          if (parentFrame.parent !== null && low.get(v)! >= disc.get(u)!) ap.add(u);
        }
      }
    }
  }

  return [...ap];
}

// ── Bipartite ────────────────────────────────────────────────────

/**
 * Check if a graph is bipartite (2-colorable).
 * Uses BFS coloring.
 *
 * @returns The two partitions if bipartite, or null if not.
 */
export function bipartiteCheck<T, E>(
  graph: Graph<T, E>
): { partA: NodeId[]; partB: NodeId[] } | null {
  const color = new Map<NodeId, 0 | 1>();
  const ids = graph.nodeIds().map(normalizeId);

  for (const start of ids) {
    if (color.has(start)) continue;
    color.set(start, 0);
    const queue: NodeId[] = [start];
    let head = 0;

    while (head < queue.length) {
      const u = queue[head++]!;
      const uColor = color.get(u)!;
      const nextColor: 0 | 1 = uColor === 0 ? 1 : 0;

      for (const rawV of graph.neighbors(u)) {
        const v = normalizeId(rawV);
        if (!color.has(v)) {
          color.set(v, nextColor);
          queue.push(v);
        } else if (color.get(v) === uColor) {
          return null;
        }
      }

      if (graph.directed) {
        for (const rawV of graph.predecessors(u)) {
          const v = normalizeId(rawV);
          if (!color.has(v)) {
            color.set(v, nextColor);
            queue.push(v);
          } else if (color.get(v) === uColor) {
            return null;
          }
        }
      }
    }
  }

  const partA: NodeId[] = [];
  const partB: NodeId[] = [];
  for (const [id, c] of color) {
    if (c === 0) partA.push(id);
    else partB.push(id);
  }

  return { partA, partB };
}
