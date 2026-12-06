"use client";

import { useEffect, useRef } from "react";
import type { EmotionTag } from "@/types/vectra";

interface AudioWaveformProps {
  analyser: AnalyserNode | null;
  mode: "idle" | "listening" | "speaking";
  emotionTag?: EmotionTag;
}

function colorFor(mode: AudioWaveformProps["mode"], emotionTag?: EmotionTag) {
  if (mode === "listening") {
    return { stroke: "#22D3EE", glow: "rgba(34,211,238,0.6)", fill: "rgba(34,211,238,0.08)" };
  }
  if (mode === "speaking") {
    if (emotionTag === "warning" || emotionTag === "skeptical") {
      return { stroke: "#FB7185", glow: "rgba(251,113,133,0.6)", fill: "rgba(251,113,133,0.08)" };
    }
    return { stroke: "#FBBF24", glow: "rgba(251,191,36,0.55)", fill: "rgba(251,191,36,0.08)" };
  }
  return { stroke: "#64748B", glow: "rgba(100,116,139,0.25)", fill: "rgba(100,116,139,0.05)" };
}

export default function AudioWaveform({ analyser, mode, emotionTag }: AudioWaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(300, Math.floor(rect.width));
      const height = Math.max(120, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const bufferLength = analyser ? analyser.frequencyBinCount : 128;
    const dataArray = new Uint8Array(bufferLength);
    let t = 0;

    const draw = () => {
      t += 0.02;
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(300, Math.floor(rect.width));
      const h = Math.max(120, Math.floor(rect.height));
      ctx.clearRect(0, 0, w, h);

      // background grid
      ctx.save();
      ctx.strokeStyle = "rgba(148, 163, 184, 0.08)";
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 28) {
        ctx.beginPath();
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, h);
        ctx.stroke();
      }
      for (let y = 0; y < h; y += 28) {
        ctx.beginPath();
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(w, y + 0.5);
        ctx.stroke();
      }
      ctx.restore();

      const mid = h / 2;
      const { stroke, glow, fill } = colorFor(mode, emotionTag);

      if (analyser && mode !== "idle") {
        analyser.getByteTimeDomainData(dataArray);
      } else {
        // synthetic waveform
        const amp = mode === "idle" ? 0.06 : mode === "listening" ? 0.35 : 0.28;
        const freq = mode === "idle" ? 1.2 : mode === "listening" ? 2.4 : 1.8;
        for (let i = 0; i < bufferLength; i++) {
          const p = i / bufferLength;
          const wave =
            Math.sin(p * Math.PI * 6 * freq + t * 2.2) * 0.6 +
            Math.sin(p * Math.PI * 14 * freq - t * 1.3) * 0.25 +
            Math.sin(p * Math.PI * 2.5 + t * 0.8) * 0.15;
          const v = 128 + wave * amp * 120;
          dataArray[i] = Math.max(0, Math.min(255, v));
        }
      }

      // fill area
      ctx.beginPath();
      const slice = w / bufferLength;
      for (let i = 0; i < bufferLength; i++) {
        const v = dataArray[i] / 128.0;
        const y = (v * h) / 2;
        const x = i * slice;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.lineTo(w, mid);
      ctx.lineTo(0, mid);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();

      // main line
      ctx.beginPath();
      for (let i = 0; i < bufferLength; i++) {
        const v = dataArray[i] / 128.0;
        const y = (v * h) / 2;
        const x = i * slice;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2;
      ctx.shadowColor = glow;
      ctx.shadowBlur = 12;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // secondary echo line
      ctx.beginPath();
      for (let i = 0; i < bufferLength; i++) {
        const v = dataArray[i] / 128.0;
        const y = h - (v * h) / 2;
        const x = i * slice;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = stroke;
      ctx.globalAlpha = 0.18;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.globalAlpha = 1;

      // center line
      ctx.beginPath();
      ctx.moveTo(0, mid + 0.5);
      ctx.lineTo(w, mid + 0.5);
      ctx.strokeStyle = "rgba(148,163,184,0.15)";
      ctx.lineWidth = 1;
      ctx.stroke();

      rafRef.current = requestAnimationFrame(draw);
    };

    draw();

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      ro.disconnect();
    };
  }, [analyser, mode, emotionTag]);

  return (
    <div className="relative h-full w-full overflow-hidden rounded-lg border border-[#1B2436] bg-[#070B13]">
      <div className="pointer-events-none absolute left-3 top-2 z-10 flex items-center gap-2">
        <span className="font-mono text-[9px] tracking-[0.18em] text-slate-400">
          VOICE SIGNAL
        </span>
        <span
          className={[
            "inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[9px] tracking-wider",
            mode === "listening"
              ? "bg-cyan-500/10 text-cyan-300"
              : mode === "speaking"
                ? "bg-amber-500/10 text-amber-300"
                : "bg-slate-500/10 text-slate-400",
          ].join(" ")}
        >
          <span
            className={[
              "h-1.5 w-1.5 rounded-full",
              mode === "listening"
                ? "bg-cyan-400 animate-pulse"
                : mode === "speaking"
                  ? "bg-amber-400 animate-pulse"
                  : "bg-slate-500",
            ].join(" ")}
          />
          {mode === "listening" ? "STUDENT LIVE" : mode === "speaking" ? "VECTRA SPEAKING" : "IDLE"}
        </span>
      </div>
      <canvas ref={canvasRef} className="h-full w-full" />
    </div>
  );
}
