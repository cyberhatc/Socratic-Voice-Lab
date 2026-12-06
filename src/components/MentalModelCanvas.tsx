"use client";

import { useCallback, useMemo } from "react";
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  BaseEdge,
  getSmoothStepPath,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeTypes,
  type EdgeTypes,
  type OnEdgesChange,
  type OnNodesChange,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { GitBranch, LayoutGrid, ShieldAlert, ShieldCheck, CircleDashed } from "lucide-react";
import ArchitectureNode from "@/components/ArchitectureNode";
import type { ArchitectureNodeData } from "@/types/vectra";
import type { LayoutDirection } from "@/lib/dagreLayout";

export type ArchFlowNode = Node<ArchitectureNodeData, "architecture">;
export type ArchFlowEdge = Edge<{ label?: string; isFlawed?: boolean }, "flowEdge">;

function FlowEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  markerEnd,
}: EdgeProps<ArchFlowEdge>) {
  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 16,
  });

  const flawed = Boolean(data?.isFlawed);
  const stroke = flawed ? "#EF4444" : "#34D399";
  const dash = flawed ? "6 5" : "none";

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        style={{
          stroke,
          strokeWidth: flawed ? 2.2 : 2,
          strokeDasharray: dash,
          filter: flawed
            ? "drop-shadow(0 0 6px rgba(239,68,68,0.55))"
            : "drop-shadow(0 0 5px rgba(52,211,153,0.35))",
        }}
      />
      {/* animated particle */}
      <circle r="3" fill={flawed ? "#FCA5A5" : "#67E8F9"}>
        <animateMotion dur={flawed ? "1.2s" : "1.8s"} repeatCount="indefinite" path={edgePath} />
      </circle>
      {data?.label ? (
        <g transform={`translate(${labelX}, ${labelY})`}>
          <rect
            x={-Math.max(18, data.label.length * 3.2) - 6}
            y={-10}
            width={Math.max(36, data.label.length * 6.4) + 12}
            height={20}
            rx={4}
            fill="#0B101A"
            stroke={flawed ? "rgba(239,68,68,0.45)" : "rgba(52,211,153,0.35)"}
            strokeWidth={0.8}
          />
          <text
            x={0}
            y={3}
            textAnchor="middle"
            style={{
              fontSize: 9,
              fontFamily: "var(--font-mono), ui-monospace, monospace",
              fill: flawed ? "#FCA5A5" : "#A7F3D0",
              letterSpacing: "0.02em",
            }}
          >
            {data.label}
          </text>
        </g>
      ) : null}
    </>
  );
}

const nodeTypes: NodeTypes = { architecture: ArchitectureNode };
const edgeTypes: EdgeTypes = { flowEdge: FlowEdge };

interface MentalModelCanvasProps {
  nodes: ArchFlowNode[];
  edges: ArchFlowEdge[];
  onNodesChange: OnNodesChange<ArchFlowNode>;
  onEdgesChange: OnEdgesChange<ArchFlowEdge>;
  challengeTitle: string;
  challengePrompt: string;
  challengeGoal: string;
  isEmpty: boolean;
  onAutoLayout: (dir: LayoutDirection) => void;
}

export default function MentalModelCanvas({
  nodes,
  edges,
  onNodesChange,
  onEdgesChange,
  challengeTitle,
  challengePrompt,
  challengeGoal,
  isEmpty,
  onAutoLayout,
}: MentalModelCanvasProps) {
  const defaultEdgeOptions = useMemo(
    () => ({ type: "flowEdge" as const, animated: false }),
    [],
  );

  const handleLayoutTB = useCallback(() => onAutoLayout("TB"), [onAutoLayout]);
  const handleLayoutLR = useCallback(() => onAutoLayout("LR"), [onAutoLayout]);

  return (
    <div className="relative h-full w-full overflow-hidden rounded-xl border border-[#1B2436] bg-[#0A0F1A]">
      {/* Blueprint grid header */}
      <div className="pointer-events-none absolute left-4 top-4 z-10 flex items-center gap-2">
        <div className="rounded border border-cyan-500/20 bg-[#0B1220]/80 px-2.5 py-1 font-mono text-[10px] tracking-[0.18em] text-cyan-300/90 backdrop-blur">
          LIVE MENTAL MODEL
        </div>
        <div className="hidden rounded border border-white/10 bg-[#0B1220]/70 px-2 py-1 font-mono text-[10px] text-slate-400 backdrop-blur sm:block">
          {challengeTitle}
        </div>
      </div>

      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        defaultEdgeOptions={defaultEdgeOptions}
        fitView
        fitViewOptions={{ padding: 0.22 }}
        minZoom={0.35}
        maxZoom={1.6}
        proOptions={{ hideAttribution: true }}
        className="bg-[#0A0F1A]"
      >
        <Background
          variant={BackgroundVariant.Lines}
          gap={28}
          size={1}
          color="rgba(100, 140, 190, 0.10)"
        />
        <Background
          variant={BackgroundVariant.Lines}
          gap={140}
          size={1}
          color="rgba(100, 180, 255, 0.07)"
        />
        <MiniMap
          pannable
          zoomable
          maskColor="rgba(7, 9, 14, 0.75)"
          nodeColor={(n) => {
            const d = n.data as ArchitectureNodeData;
            if (d?.status === "flawed") return "#EF4444";
            if (d?.status === "valid") return "#10B981";
            return "#F59E0B";
          }}
          style={{
            background: "#0B1220",
            border: "1px solid #1B2436",
            borderRadius: 8,
          }}
        />
        <Controls
          showInteractive={false}
          style={{
            borderRadius: 8,
            border: "1px solid #1B2436",
            background: "#0B1220",
          }}
        />
      </ReactFlow>

      {/* Empty state overlay */}
      {isEmpty && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-8">
          <div className="max-w-xl rounded-xl border border-cyan-500/20 bg-[#0C1322]/85 p-6 text-center shadow-[0_0_60px_rgba(34,211,238,0.06)] backdrop-blur-md">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-cyan-400/30 bg-cyan-500/10">
              <LayoutGrid className="h-5 w-5 text-cyan-300" />
            </div>
            <p className="font-mono text-[10px] tracking-[0.25em] text-cyan-300/80">
              BLUEPRINT AWAITING SIGNAL
            </p>
            <h3 className="mt-3 text-lg font-semibold text-slate-100">
              {challengeTitle}
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-slate-300/90">
              {challengePrompt}
            </p>
            <div className="mt-4 rounded-lg border border-white/10 bg-black/20 px-4 py-3 text-left">
              <p className="font-mono text-[10px] tracking-[0.16em] text-slate-400">
                TARGET ARCHITECTURE
              </p>
              <p className="mt-1.5 text-[13px] leading-relaxed text-slate-300">
                {challengeGoal}
              </p>
            </div>
            <p className="mt-4 font-mono text-[10px] text-slate-500">
              Speak your explanation or use a demo trigger to compile the graph.
            </p>
          </div>
        </div>
      )}

      {/* Legend & auto-layout bar */}
      <div className="absolute bottom-4 left-4 z-10 flex flex-wrap items-center gap-2 rounded-lg border border-[#1B2436] bg-[#0B1220]/90 px-3 py-2 backdrop-blur">
        <span className="mr-1 font-mono text-[9px] tracking-[0.16em] text-slate-500">
          LEGEND
        </span>
        <span className="inline-flex items-center gap-1.5 text-[10px] text-slate-300">
          <ShieldCheck className="h-3 w-3 text-emerald-400" /> Valid
        </span>
        <span className="inline-flex items-center gap-1.5 text-[10px] text-slate-300">
          <ShieldAlert className="h-3 w-3 text-red-400" /> Flawed
        </span>
        <span className="inline-flex items-center gap-1.5 text-[10px] text-slate-300">
          <CircleDashed className="h-3 w-3 text-amber-400" /> Missing
        </span>
        <span className="mx-1 h-4 w-px bg-white/10" />
        <button
          type="button"
          onClick={handleLayoutTB}
          className="inline-flex items-center gap-1 rounded border border-white/10 bg-white/5 px-2 py-1 font-mono text-[9px] tracking-wide text-slate-300 transition hover:border-cyan-400/40 hover:text-cyan-200"
          title="Auto-layout top to bottom"
        >
          <GitBranch className="h-3 w-3" /> TB
        </button>
        <button
          type="button"
          onClick={handleLayoutLR}
          className="inline-flex items-center gap-1 rounded border border-white/10 bg-white/5 px-2 py-1 font-mono text-[9px] tracking-wide text-slate-300 transition hover:border-cyan-400/40 hover:text-cyan-200"
          title="Auto-layout left to right"
        >
          <GitBranch className="h-3 w-3 rotate-[-90deg]" /> LR
        </button>
      </div>
    </div>
  );
}
