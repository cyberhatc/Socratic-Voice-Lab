import dagre from "dagre";
import { Position, type Edge, type Node } from "@xyflow/react";

const NODE_WIDTH = 240;
const NODE_HEIGHT = 110;

export type LayoutDirection = "TB" | "LR";

export function layoutGraph<T extends Node>(
  nodes: T[],
  edges: Edge[],
  direction: LayoutDirection = "TB",
): T[] {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({
    rankdir: direction,
    nodesep: 50,
    ranksep: 70,
    marginx: 30,
    marginy: 30,
  });

  nodes.forEach((node) => {
    g.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  });

  edges.forEach((edge) => {
    g.setEdge(edge.source, edge.target);
  });

  dagre.layout(g);

  return nodes.map((node) => {
    const pos = g.node(node.id);
    if (!pos) return node;
    return {
      ...node,
      position: {
        x: pos.x - NODE_WIDTH / 2,
        y: pos.y - NODE_HEIGHT / 2,
      },
      targetPosition: direction === "LR" ? Position.Left : Position.Top,
      sourcePosition: direction === "LR" ? Position.Right : Position.Bottom,
    };
  });
}

export const GRAPH_NODE_SIZE = { width: NODE_WIDTH, height: NODE_HEIGHT };
