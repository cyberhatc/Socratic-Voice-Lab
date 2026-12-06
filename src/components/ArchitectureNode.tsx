"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps, type Node } from "@xyflow/react";
import { motion } from "framer-motion";
import { AlertTriangle, CheckCircle2, CircleDashed } from "lucide-react";
import type { ArchitectureNodeData } from "@/types/vectra";

type ArchNode = Node<ArchitectureNodeData, "architecture">;

function statusStyles(status: ArchitectureNodeData["status"]) {
  switch (status) {
    case "valid":
      return {
        border: "border-emerald-400/80",
        glow: "shadow-[0_0_0_1px_rgba(16,185,129,0.4),0_0_24px_rgba(16,185,129,0.18)]",
        bg: "bg-emerald-950/30",
        badge: "bg-emerald-500/15 text-emerald-300 border-emerald-400/30",
        icon: <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />,
        label: "VERIFIED",
      };
    case "flawed":
      return {
        border: "border-red-400/90",
        glow: "shadow-[0_0_0_1px_rgba(239,68,68,0.5),0_0_28px_rgba(239,68,68,0.25)]",
        bg: "bg-red-950/30",
        badge: "bg-red-500/15 text-red-300 border-red-400/30",
        icon: <AlertTriangle className="h-3.5 w-3.5 text-red-400" />,
        label: "FLAWED",
      };
    case "missing":
    default:
      return {
        border: "border-amber-400/60 border-dashed",
        glow: "shadow-[0_0_0_1px_rgba(245,158,11,0.2)]",
        bg: "bg-amber-950/10",
        badge: "bg-amber-500/10 text-amber-300 border-amber-400/30",
        icon: <CircleDashed className="h-3.5 w-3.5 text-amber-400" />,
        label: "MISSING",
      };
  }
}

function ArchitectureNodeInner({ data, selected }: NodeProps<ArchNode>) {
  const s = statusStyles(data.status);
  const isFlawed = data.status === "flawed";
  const isMissing = data.status === "missing";

  return (
    <motion.div
      initial={{ scale: 0.9, opacity: 0 }}
      animate={
        isFlawed
          ? { scale: 1, opacity: 1, x: [0, -3, 3, -2, 2, 0] }
          : { scale: 1, opacity: isMissing ? 0.72 : 1, x: 0 }
      }
      transition={
        isFlawed
          ? { duration: 0.4, x: { duration: 0.35 } }
          : { type: "spring", stiffness: 260, damping: 22 }
      }
      className={[
        "relative min-w-[210px] max-w-[260px] rounded-lg border px-3.5 py-3 backdrop-blur-md",
        s.border,
        s.glow,
        s.bg,
        selected ? "ring-1 ring-cyan-400/60" : "",
      ].join(" ")}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!h-2.5 !w-2.5 !border-2 !border-[#0E131F] !bg-cyan-400/80"
      />

      {isFlawed && (
        <motion.div
          className="absolute -inset-px rounded-lg border border-red-500/60"
          animate={{ opacity: [0.2, 0.7, 0.2] }}
          transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
        />
      )}

      <div className="mb-2 flex items-center justify-between gap-2">
        <span
          className={[
            "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[9px] tracking-[0.14em]",
            s.badge,
          ].join(" ")}
        >
          {s.icon}
          {s.label}
        </span>
        <span className="font-mono text-[9px] text-slate-500">NODE</span>
      </div>

      <div className="space-y-1">
        <p className="text-[13px] font-semibold leading-tight text-slate-100">
          {data.label}
        </p>
        <p className="text-[11px] leading-snug text-slate-400">{data.sublabel}</p>
      </div>

      {isFlawed && data.flawLabel && (
        <motion.div
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-2.5 inline-flex max-w-full items-start gap-1.5 rounded border border-red-500/30 bg-red-500/10 px-2 py-1"
        >
          <span className="mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-red-400 shadow-[0_0_8px_rgba(248,113,113,0.9)]" />
          <span className="font-mono text-[9px] leading-snug tracking-wide text-red-200">
            {data.flawLabel}
          </span>
        </motion.div>
      )}

      {isMissing && (
        <div className="mt-2.5 font-mono text-[9px] tracking-wider text-amber-300/80">
          ? MISSING STEP
        </div>
      )}

      <Handle
        type="source"
        position={Position.Bottom}
        className="!h-2.5 !w-2.5 !border-2 !border-[#0E131F] !bg-cyan-400/80"
      />
    </motion.div>
  );
}

export const ArchitectureNode = memo(ArchitectureNodeInner);
export default ArchitectureNode;
