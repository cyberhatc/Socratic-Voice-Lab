"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  type Edge,
  type Node,
} from "@xyflow/react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Mic,
  MicOff,
  Send,
  Radio,
  Sparkles,
  Volume2,
  BrainCircuit,
  Shield,
  Cpu,
  ChevronDown,
  Activity,
  FileText,
  Zap,
  RotateCcw,
  Bug,
  Wrench,
} from "lucide-react";
import MentalModelCanvas, {
  type ArchFlowEdge,
  type ArchFlowNode,
} from "@/components/MentalModelCanvas";
import AudioWaveform from "@/components/AudioWaveform";
import MasteryModal from "@/components/MasteryModal";
import { CHALLENGES, PERSONAS, getChallengeById, getPersonaById } from "@/data/challenges";
import { layoutGraph, type LayoutDirection } from "@/lib/dagreLayout";
import type {
  ArchitectureNodeData,
  ConversationTurn,
  EmotionTag,
  EvaluateRequest,
  EvaluationResponse,
  GraphEdgeSpec,
  GraphNodeSpec,
  PersonaId,
  TranscriptEntry,
} from "@/types/vectra";

const STORAGE_KEY = "vectra-session-v1";

type SpeechRecognitionType = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: unknown) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onend: (() => void) | null;
};

declare global {
  interface Window {
    webkitSpeechRecognition?: new () => SpeechRecognitionType;
    SpeechRecognition?: new () => SpeechRecognitionType;
  }
}

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}-${Date.now().toString(36).slice(-4)}`;
}

function toFlowNodes(specs: GraphNodeSpec[]): ArchFlowNode[] {
  return specs.map((n) => ({
    id: n.id,
    type: "architecture",
    position: { x: 0, y: 0 },
    data: {
      label: n.label,
      sublabel: n.sublabel,
      status: n.status,
      flawLabel: n.flawLabel ?? null,
    },
  }));
}

function toFlowEdges(specs: GraphEdgeSpec[]): ArchFlowEdge[] {
  return specs.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    type: "flowEdge",
    animated: false,
    data: { label: e.label, isFlawed: e.isFlawed },
  }));
}

function specsFromFlow(nodes: Node[], edges: Edge[]): { nodes: GraphNodeSpec[]; edges: GraphEdgeSpec[] } {
  return {
    nodes: nodes.map((n) => {
      const d = (n.data || {}) as Partial<ArchitectureNodeData>;
      return {
        id: n.id,
        label: String(d.label || n.id),
        sublabel: String(d.sublabel || ""),
        status: (d.status as GraphNodeSpec["status"]) || "missing",
        flawLabel: (d.flawLabel as string | null | undefined) ?? null,
      };
    }),
    edges: edges.map((e) => {
      const data = (e.data || {}) as { label?: string; isFlawed?: boolean };
      return {
        id: e.id,
        source: e.source,
        target: e.target,
        label: String(data.label || ""),
        isFlawed: Boolean(data.isFlawed),
      };
    }),
  };
}

function emotionLabel(tag?: EmotionTag): string {
  switch (tag) {
    case "skeptical":
      return "SKEPTICAL";
    case "impressed":
      return "VERIFIED";
    case "probing":
      return "PROBING";
    case "warning":
      return "WARNING";
    default:
      return "SYSTEM";
  }
}

function emotionColor(tag?: EmotionTag): string {
  switch (tag) {
    case "skeptical":
    case "warning":
      return "text-red-300 bg-red-500/10 border-red-400/30";
    case "impressed":
      return "text-emerald-300 bg-emerald-500/10 border-emerald-400/30";
    case "probing":
      return "text-amber-300 bg-amber-500/10 border-amber-400/30";
    default:
      return "text-slate-300 bg-slate-500/10 border-slate-400/30";
  }
}

export default function Home() {
  return (
    <ReactFlowProvider>
      <VectraApp />
    </ReactFlowProvider>
  );
}

function VectraApp() {
  const [challengeId, setChallengeId] = useState(CHALLENGES[0].id);
  const [personaId, setPersonaId] = useState<PersonaId>("socratic_ta");
  const [nodes, setNodes, onNodesChange] = useNodesState<ArchFlowNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<ArchFlowEdge>([]);
  const [masteryScore, setMasteryScore] = useState(0);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [manualInput, setManualInput] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [lastEmotion, setLastEmotion] = useState<EmotionTag>("probing");
  const [interimText, setInterimText] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [layoutDir, setLayoutDir] = useState<LayoutDirection>("TB");
  const [micSupported, setMicSupported] = useState(true);
  const [speechSupported, setSpeechSupported] = useState(true);
  const [hasStarted, setHasStarted] = useState(false);
  const [sessionSeconds, setSessionSeconds] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setSessionSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const sessionClock = useMemo(() => {
    const m = Math.floor(sessionSeconds / 60).toString().padStart(2, "0");
    const sec = (sessionSeconds % 60).toString().padStart(2, "0");
    return `${m}:${sec}`;
  }, [sessionSeconds]);

  const recognitionRef = useRef<SpeechRecognitionType | null>(null);
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finalBufferRef = useRef<string>("");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const feedRef = useRef<HTMLDivElement | null>(null);

  const challenge = useMemo(() => getChallengeById(challengeId), [challengeId]);
  const persona = useMemo(() => getPersonaById(personaId), [personaId]);

  // Load persisted session
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        challengeId?: string;
        personaId?: PersonaId;
        masteryScore?: number;
        transcript?: TranscriptEntry[];
        graph?: { nodes: GraphNodeSpec[]; edges: GraphEdgeSpec[] };
        layoutDir?: LayoutDirection;
      };
      if (parsed.challengeId) setChallengeId(parsed.challengeId);
      if (parsed.personaId) setPersonaId(parsed.personaId);
      if (typeof parsed.masteryScore === "number") setMasteryScore(parsed.masteryScore);
      if (Array.isArray(parsed.transcript)) setTranscript(parsed.transcript.slice(-40));
      if (parsed.layoutDir) setLayoutDir(parsed.layoutDir);
      if (parsed.graph?.nodes?.length) {
        const dir = parsed.layoutDir || "TB";
        const nextEdges = toFlowEdges(parsed.graph.edges);
        const laid = layoutGraph(toFlowNodes(parsed.graph.nodes), nextEdges, dir);
        setNodes(laid);
        setEdges(nextEdges);
        setHasStarted(true);
      }
    } catch {
      // ignore bad localStorage
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist session
  useEffect(() => {
    try {
      const graph = specsFromFlow(nodes as unknown as Node[], edges as unknown as Edge[]);
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          challengeId,
          personaId,
          masteryScore,
          transcript: transcript.slice(-40),
          graph,
          layoutDir,
        }),
      );
    } catch {
      // ignore
    }
  }, [challengeId, personaId, masteryScore, transcript, nodes, edges, layoutDir]);

  // Feature detection
  useEffect(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    setMicSupported(Boolean(SR && navigator.mediaDevices?.getUserMedia));
    setSpeechSupported(typeof window !== "undefined" && "speechSynthesis" in window);
  }, []);

  // Auto-scroll transcript feed
  useEffect(() => {
    feedRef.current?.scrollTo({ top: feedRef.current.scrollHeight, behavior: "smooth" });
  }, [transcript, interimText, isEvaluating]);

  const stopSpeaking = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = "";
      audioRef.current = null;
    }
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const speakText = useCallback(
    async (text: string, emotion: EmotionTag) => {
      if (!text.trim()) return;
      stopSpeaking();
      setIsSpeaking(true);
      setLastEmotion(emotion);

      try {
        const res = await fetch("/api/speak", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, persona: personaId, emotionTag: emotion }),
        });

        if (res.status === 204) {
          // Fallback to browser TTS
          if (typeof window !== "undefined" && window.speechSynthesis) {
            const utter = new SpeechSynthesisUtterance(text);
            utter.rate = personaId === "faang_staff" ? 1.02 : personaId === "red_team" ? 0.98 : 1;
            utter.pitch = personaId === "red_team" ? 0.9 : 1;
            utter.onend = () => setIsSpeaking(false);
            utter.onerror = () => setIsSpeaking(false);
            window.speechSynthesis.speak(utter);
            return;
          }
          setIsSpeaking(false);
          return;
        }

        if (!res.ok) {
          setIsSpeaking(false);
          return;
        }

        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audioRef.current = audio;

        // Try to wire analyser for TTS audio
        try {
          const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          const ctx = audioCtxRef.current || new Ctx();
          audioCtxRef.current = ctx;
          if (ctx.state === "suspended") await ctx.resume();
          const source = ctx.createMediaElementSource(audio);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          analyser.connect(ctx.destination);
          analyserRef.current = analyser;
        } catch {
          // ignore analyser errors
        }

        audio.onended = () => {
          URL.revokeObjectURL(url);
          setIsSpeaking(false);
        };
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          setIsSpeaking(false);
        };
        await audio.play();
      } catch {
        // final fallback
        if (typeof window !== "undefined" && window.speechSynthesis) {
          try {
            const utter = new SpeechSynthesisUtterance(text);
            utter.onend = () => setIsSpeaking(false);
            utter.onerror = () => setIsSpeaking(false);
            window.speechSynthesis.speak(utter);
            return;
          } catch {
            // ignore
          }
        }
        setIsSpeaking(false);
      }
    },
    [personaId, stopSpeaking],
  );

  const applyEvaluation = useCallback(
    (result: EvaluationResponse) => {
      const dir = layoutDir;
      const nextNodes = toFlowNodes(result.graph.nodes);
      const nextEdges = toFlowEdges(result.graph.edges);
      const laidOut = layoutGraph(nextNodes, nextEdges, dir);
      setNodes(laidOut);
      setEdges(nextEdges);
      setMasteryScore(result.masteryScore);
      setLastEmotion(result.emotionTag);
      setHasStarted(true);
    },
    [layoutDir, setNodes, setEdges],
  );

  const evaluateTranscript = useCallback(
    async (text: string, source: "voice" | "text" | "demo") => {
      const trimmed = text.trim();
      if (!trimmed || isEvaluating) return;

      stopSpeaking();
      setIsEvaluating(true);
      setInterimText("");

      const studentEntry: TranscriptEntry = {
        id: uid("student"),
        role: "student",
        text: trimmed,
        timestamp: Date.now(),
      };
      setTranscript((prev) => [...prev, studentEntry]);

      const graph = specsFromFlow(nodes as unknown as Node[], edges as unknown as Edge[]);
      const history: ConversationTurn[] = [...transcript, studentEntry]
        .filter((t) => t.role === "student" || t.role === "vectra")
        .slice(-8)
        .map((t) => ({
          role: t.role === "student" ? "student" : "vectra",
          text: t.text,
          emotionTag: t.emotionTag,
          flawTitle: t.detectedFlaw?.title ?? null,
        }));

      const payload: EvaluateRequest = {
        transcript: trimmed,
        challengeId,
        persona: personaId,
        currentNodes: graph.nodes,
        currentEdges: graph.edges,
        history,
      };

      try {
        const res = await fetch("/api/evaluate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as EvaluationResponse;
        applyEvaluation(data);

        const vectraEntry: TranscriptEntry = {
          id: uid("vectra"),
          role: "vectra",
          text: data.spokenReply,
          timestamp: Date.now(),
          emotionTag: data.emotionTag,
          detectedFlaw: data.detectedFlaw,
        };
        setTranscript((prev) => [...prev, vectraEntry]);

        // Speak the reply (interrupting feel is natural because we stopped prior speech)
        await speakText(data.spokenReply, data.emotionTag);
      } catch (error) {
        console.error("Evaluation failed:", error);
        const errEntry: TranscriptEntry = {
          id: uid("system"),
          role: "system",
          text: "Evaluation failed. Check the console or try again. (Fallback should keep the app running.)",
          timestamp: Date.now(),
        };
        setTranscript((prev) => [...prev, errEntry]);
      } finally {
        setIsEvaluating(false);
        if (source === "text" || source === "demo") setManualInput("");
      }
    },
    [isEvaluating, stopSpeaking, nodes, edges, transcript, challengeId, personaId, applyEvaluation, speakText],
  );

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const scheduleSilenceEvaluation = useCallback(() => {
    clearSilenceTimer();
    silenceTimerRef.current = setTimeout(() => {
      const text = finalBufferRef.current.trim();
      if (text) {
        finalBufferRef.current = "";
        void evaluateTranscript(text, "voice");
      }
    }, 1600);
  }, [clearSilenceTimer, evaluateTranscript]);

  const stopListening = useCallback(() => {
    clearSilenceTimer();
    const rec = recognitionRef.current;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    setIsListening(false);
    // flush any buffered text
    const buffered = finalBufferRef.current.trim();
    finalBufferRef.current = "";
    setInterimText("");
    if (buffered) {
      void evaluateTranscript(buffered, "voice");
    }
  }, [clearSilenceTimer, evaluateTranscript]);

  const startListening = useCallback(async () => {
    if (isListening || isEvaluating) return;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      setMicSupported(false);
      return;
    }

    stopSpeaking();

    try {
      // get mic stream for analyser visualization
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        micStreamRef.current = stream;
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = audioCtxRef.current || new Ctx();
        audioCtxRef.current = ctx;
        if (ctx.state === "suspended") await ctx.resume();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        analyserRef.current = analyser;
      } catch {
        // mic analyser is optional
      }

      const rec = new SR();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = "en-US";
      finalBufferRef.current = "";

      rec.onresult = (event: unknown) => {
        const e = event as { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> };
        let interim = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const res = e.results[i];
          const text = res[0]?.transcript || "";
          if (res.isFinal) {
            finalBufferRef.current = `${finalBufferRef.current} ${text}`.trim();
          } else {
            interim += text;
          }
        }
        setInterimText(interim);
        if (finalBufferRef.current || interim) {
          scheduleSilenceEvaluation();
        }
      };

      rec.onerror = () => {
        // On error, keep buffered text and stop gracefully
        setIsListening(false);
        clearSilenceTimer();
      };

      rec.onend = () => {
        // If we are still in listening mode (unexpected end), flush buffer
        setIsListening((prev) => {
          if (prev) {
            // ended unexpectedly; flush
            const buffered = finalBufferRef.current.trim();
            finalBufferRef.current = "";
            setInterimText("");
            if (buffered) void evaluateTranscript(buffered, "voice");
          }
          return false;
        });
      };

      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
    } catch (err) {
      console.error("Mic start failed:", err);
      setMicSupported(false);
      setIsListening(false);
    }
  }, [isListening, isEvaluating, stopSpeaking, scheduleSilenceEvaluation, clearSilenceTimer, evaluateTranscript]);

  const toggleListening = useCallback(() => {
    if (isListening) stopListening();
    else void startListening();
  }, [isListening, startListening, stopListening]);

  const handleManualSubmit = useCallback(
    async (e?: React.FormEvent) => {
      e?.preventDefault();
      const text = manualInput.trim();
      if (!text) return;
      setManualInput("");
      await evaluateTranscript(text, "text");
    },
    [manualInput, evaluateTranscript],
  );

  const handleSimulateFlaw = useCallback(() => {
    finalBufferRef.current = "";
    setInterimText("");
    if (isListening) stopListening();
    void evaluateTranscript(challenge.demoFlawedTranscript, "demo");
  }, [challenge, evaluateTranscript, isListening, stopListening]);

  const handleSimulateFix = useCallback(() => {
    finalBufferRef.current = "";
    setInterimText("");
    if (isListening) stopListening();
    void evaluateTranscript(challenge.demoPatchedTranscript, "demo");
  }, [challenge, evaluateTranscript, isListening, stopListening]);

  const handleChallengeChange = useCallback(
    (nextId: string) => {
      if (nextId === challengeId) return;
      stopListening();
      stopSpeaking();
      setChallengeId(nextId);
      setNodes([]);
      setEdges([]);
      setMasteryScore(0);
      setTranscript([]);
      setInterimText("");
      setLastEmotion("probing");
      setHasStarted(false);
      finalBufferRef.current = "";
    },
    [challengeId, stopListening, stopSpeaking, setNodes, setEdges],
  );

  const handleReset = useCallback(() => {
    stopListening();
    stopSpeaking();
    setNodes([]);
    setEdges([]);
    setMasteryScore(0);
    setTranscript([]);
    setInterimText("");
    setLastEmotion("probing");
    setHasStarted(false);
    finalBufferRef.current = "";
  }, [stopListening, stopSpeaking, setNodes, setEdges]);

  const handleAutoLayout = useCallback(
    (dir: LayoutDirection) => {
      setLayoutDir(dir);
      setNodes((nds) => layoutGraph([...nds], [...edges] as Edge[], dir));
    },
    [edges, setNodes],
  );

  // Keyboard shortcuts for live demo
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || (e.target as HTMLElement | null)?.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "d") { e.preventDefault(); handleSimulateFlaw(); }
      if (k === "f") { e.preventDefault(); handleSimulateFix(); }
      if (k === "m") { e.preventDefault(); toggleListening(); }
      if (k === "r") { e.preventDefault(); setReportOpen(true); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleSimulateFlaw, handleSimulateFix, toggleListening]);

  const currentGraphSpecs = useMemo(
    () => specsFromFlow(nodes as unknown as Node[], edges as unknown as Edge[]),
    [nodes, edges],
  );

  const rubricStatus = useMemo(() => {
    const flawedCount = currentGraphSpecs.nodes.filter((n) => n.status === "flawed").length;
    const validCount = currentGraphSpecs.nodes.filter((n) => n.status === "valid").length;
    return challenge.rubric.map((item, idx) => {
      const threshold = [15, 35, 55, 75, 90][idx] ?? 90;
      const met = masteryScore >= threshold && flawedCount === 0;
      const partial = !met && (masteryScore >= threshold - 15 || validCount > idx);
      return { item, met, partial, atRisk: !met && flawedCount > 0 && idx < 3 };
    });
  }, [challenge.rubric, currentGraphSpecs.nodes, masteryScore]);

  const prevScoreRef = useRef(masteryScore);
  const [scoreDelta, setScoreDelta] = useState<number | null>(null);

  useEffect(() => {
    const prev = prevScoreRef.current;
    if (masteryScore !== prev) {
      const delta = masteryScore - prev;
      setScoreDelta(delta);
      prevScoreRef.current = masteryScore;
      const t = setTimeout(() => setScoreDelta(null), 1800);
      return () => clearTimeout(t);
    }
  }, [masteryScore]);

  const threatLevel = useMemo(() => {
    const flawed = currentGraphSpecs.nodes.filter((n) => n.status === "flawed").length;
    const missing = currentGraphSpecs.nodes.filter((n) => n.status === "missing").length;
    if (flawed >= 2) return { label: "CRITICAL", color: "text-red-300 bg-red-500/10 border-red-400/30", dot: "bg-red-400" };
    if (flawed === 1) return { label: "ELEVATED", color: "text-amber-300 bg-amber-500/10 border-amber-400/30", dot: "bg-amber-400" };
    if (hasStarted && missing === 0) return { label: "CLEAR", color: "text-emerald-300 bg-emerald-500/10 border-emerald-400/30", dot: "bg-emerald-400" };
    return { label: "SCANNING", color: "text-cyan-300 bg-cyan-500/10 border-cyan-400/30", dot: "bg-cyan-400" };
  }, [currentGraphSpecs.nodes, hasStarted]);

  const sessionStats = useMemo(() => {
    const flaws = transcript.filter((t) => t.detectedFlaw?.hasFlaw).length;
    const verified = transcript.filter((t) => t.role === "vectra" && t.emotionTag === "impressed").length;
    return { flaws, verified, turns: transcript.filter((t) => t.role === "student").length };
  }, [transcript]);

  const isEmpty = !hasStarted && nodes.length === 0;

  return (
    <div className="min-h-screen bg-[#07090E] text-slate-100">
      {/* Top Command Header */}
      <header className="border-b border-[#1A2233] bg-[#090D15]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1800px] flex-col gap-4 px-4 py-4 xl:px-6">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex items-center gap-4">
              <div className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-cyan-400/30 bg-cyan-500/10 shadow-[0_0_30px_rgba(34,211,238,0.12)]">
                <BrainCircuit className="h-6 w-6 text-cyan-300" />
                <span className="absolute -right-1 -top-1 flex h-3 w-3">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-400" />
                </span>
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-mono text-lg font-semibold tracking-[0.18em] text-slate-100 sm:text-xl">
                    VECTRA <span className="text-cyan-300">{"//"}</span> SOCRATIC VOICE LAB
                  </h1>
                  <span className="rounded border border-emerald-400/25 bg-emerald-500/10 px-2 py-0.5 font-mono text-[9px] tracking-[0.16em] text-emerald-300">
                    LIVE
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] tracking-[0.14em] text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" />
                    ENGINE: GEMINI-2.5-FLASH
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                    VOICE: ELEVENLABS-TURBO
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    MODE: SPEAK-TO-COMPILE
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-slate-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
                    SESSION: {sessionClock}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* Mastery gauge */}
              <div className="flex items-center gap-3 rounded-xl border border-[#1B2436] bg-[#0C121D] px-3 py-2">
                <div className="relative h-11 w-11">
                  <svg viewBox="0 0 36 36" className="h-11 w-11 -rotate-90">
                    <path
                      d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                      fill="none"
                      stroke="rgba(148,163,184,0.15)"
                      strokeWidth="3"
                    />
                    <path
                      d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                      fill="none"
                      stroke={masteryScore >= 70 ? "#34D399" : masteryScore >= 40 ? "#FBBF24" : "#22D3EE"}
                      strokeWidth="3"
                      strokeDasharray={`${masteryScore}, 100`}
                      strokeLinecap="round"
                    />
                  </svg>
                  <div className="absolute inset-0 flex items-center justify-center">
                    <span className="font-mono text-[10px] font-semibold text-slate-100">{masteryScore}</span>
                  </div>
                </div>
                <div>
                  <p className="font-mono text-[9px] tracking-[0.16em] text-slate-400">MASTERY</p>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium text-slate-200">{masteryScore}% <span className="text-slate-500">/ 100</span></p>
                    {scoreDelta !== null && scoreDelta !== 0 && (
                      <span className={`font-mono text-[10px] ${scoreDelta > 0 ? "text-emerald-300" : "text-red-300"}`}>
                        {scoreDelta > 0 ? `+${scoreDelta}` : scoreDelta}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="hidden sm:flex items-center gap-3 rounded-xl border border-[#1B2436] bg-[#0C121D] px-3 py-2">
                <div>
                  <p className="font-mono text-[9px] tracking-[0.16em] text-slate-400">THREAT LEVEL</p>
                  <div className={`mt-1 inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[10px] tracking-[0.12em] ${threatLevel.color}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${threatLevel.dot} ${threatLevel.label !== "CLEAR" ? "animate-pulse" : ""}`} />
                    {threatLevel.label}
                  </div>
                </div>
                <div className="h-8 w-px bg-white/10" />
                <div className="font-mono text-[9px] tracking-[0.08em] text-slate-400 space-y-0.5">
                  <div><span className="text-slate-500">FLAWS</span> <span className="text-red-300">{sessionStats.flaws}</span></div>
                  <div><span className="text-slate-500">FIXES</span> <span className="text-emerald-300">{sessionStats.verified}</span></div>
                  <div><span className="text-slate-500">TURNS</span> <span className="text-cyan-300">{sessionStats.turns}</span></div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setReportOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-4 py-2.5 text-sm font-medium text-cyan-100 transition hover:bg-cyan-500/15"
              >
                <FileText className="h-4 w-4" />
                Export Architecture Report
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              {/* Challenge selector */}
              <label className="flex items-center gap-2">
                <span className="font-mono text-[10px] tracking-[0.16em] text-slate-400">CHALLENGE</span>
                <div className="relative">
                  <select
                    value={challengeId}
                    onChange={(e) => handleChallengeChange(e.target.value)}
                    className="appearance-none rounded-lg border border-[#26324A] bg-[#0E1522] py-2 pl-3 pr-9 text-sm text-slate-100 outline-none ring-cyan-400/30 transition focus:border-cyan-400/50 focus:ring-2"
                  >
                    {CHALLENGES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                </div>
              </label>

              <div className="hidden h-6 w-px bg-white/10 md:block" />

              {/* Persona switcher */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[10px] tracking-[0.16em] text-slate-400">ADVERSARY</span>
                <div className="flex flex-wrap gap-1 rounded-lg border border-[#26324A] bg-[#0B111B] p-1">
                  {PERSONAS.map((p) => {
                    const active = p.id === personaId;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setPersonaId(p.id)}
                        className={[
                          "rounded-md px-3 py-1.5 text-[11px] font-medium transition",
                          active
                            ? "bg-cyan-500/15 text-cyan-100 shadow-[inset_0_0_0_1px_rgba(34,211,238,0.35)]"
                            : "text-slate-400 hover:text-slate-200",
                        ].join(" ")}
                        title={p.description}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-300 hover:border-white/20 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset session
              </button>
            </div>
          </div>
        </div>
      </header>
      {/* Main Workspace */}
      <main className="mx-auto grid max-w-[1800px] gap-4 px-4 py-4 xl:px-6 xl:py-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        {/* LEFT: Canvas */}
        <section className="min-h-[560px] lg:min-h-[760px]">
          <MentalModelCanvas
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            challengeTitle={challenge.title}
            challengePrompt={challenge.prompt}
            challengeGoal={challenge.goal}
            isEmpty={isEmpty}
            onAutoLayout={handleAutoLayout}
          />
        </section>

        {/* RIGHT: Voice & telemetry */}
        <section className="flex min-h-[560px] flex-col gap-4 lg:min-h-[760px]">
          {/* Visualizer */}
          <div className="rounded-xl border border-[#1B2436] bg-[#0E131F] p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-cyan-300" />
                <span className="font-mono text-[10px] tracking-[0.18em] text-slate-300">ADVERSARIAL VOICE CHANNEL</span>
              </div>
              <div className="flex items-center gap-2 font-mono text-[9px] text-slate-500">
                <span className="inline-flex items-center gap-1"><Cpu className="h-3 w-3" />{persona.shortLabel}</span>
                <span className="inline-flex items-center gap-1"><Shield className="h-3 w-3" />{challenge.domain}</span>
              </div>
            </div>
            <div className="h-[170px] sm:h-[190px]">
              <AudioWaveform
                analyser={analyserRef.current}
                mode={isListening ? "listening" : isSpeaking ? "speaking" : "idle"}
                emotionTag={lastEmotion}
              />
            </div>
          </div>

          {/* Mic & demo controls */}
          <div className="rounded-xl border border-[#1B2436] bg-[#0E131F] p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-mono text-[10px] tracking-[0.18em] text-slate-400">VOICE CONTROL</p>
                <p className="mt-1 text-sm text-slate-300">
                  {isListening ? "Listening... explain your architecture out loud." : "Click to speak, or use a demo trigger."}
                </p>
              </div>
              <button
                type="button"
                onClick={toggleListening}
                disabled={isEvaluating}
                className={[
                  "inline-flex items-center justify-center gap-2 rounded-xl border px-5 py-3 font-medium transition disabled:cursor-not-allowed disabled:opacity-60",
                  isListening
                    ? "border-red-400/40 bg-red-500/10 text-red-100 shadow-[0_0_24px_rgba(239,68,68,0.15)]"
                    : "border-cyan-400/40 bg-cyan-500/10 text-cyan-100 shadow-[0_0_24px_rgba(34,211,238,0.12)] hover:bg-cyan-500/15",
                ].join(" ")}
              >
                {isListening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
                {isListening ? "Stop Listening" : "Click to Speak"}
              </button>
            </div>

            {interimText && (
              <div className="mt-3 rounded-lg border border-cyan-500/20 bg-cyan-500/5 px-3 py-2">
                <p className="font-mono text-[9px] tracking-[0.16em] text-cyan-300/80">LIVE TRANSCRIPT</p>
                <p className="mt-1 text-sm text-slate-200">{interimText}</p>
              </div>
            )}

            {!micSupported && (
              <p className="mt-3 text-xs text-amber-300/90">
                Microphone speech recognition is unavailable in this browser. Use the text input or demo triggers below.
              </p>
            )}

            <div className="mt-4 border-t border-[#1B2436] pt-3">
              <div className="mb-2 flex items-center gap-2">
                <Zap className="h-3.5 w-3.5 text-amber-300" />
                <p className="font-mono text-[10px] tracking-[0.16em] text-slate-400">DEMO TRIGGERS (JUDGE MODE)</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleSimulateFlaw}
                  disabled={isEvaluating}
                  className="inline-flex items-center gap-2 rounded-lg border border-red-400/25 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-100 hover:bg-red-500/15 disabled:opacity-60"
                >
                  <Bug className="h-3.5 w-3.5" /> Simulate Flawed Explanation
                </button>
                <button
                  type="button"
                  onClick={handleSimulateFix}
                  disabled={isEvaluating}
                  className="inline-flex items-center gap-2 rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-100 hover:bg-emerald-500/15 disabled:opacity-60"
                >
                  <Wrench className="h-3.5 w-3.5" /> Simulate Verbal Patch
                </button>
              </div>
              <p className="mt-2 font-mono text-[9px] tracking-[0.08em] text-slate-500">
                Shortcuts: <span className="text-slate-400">D</span> flaw · <span className="text-slate-400">F</span> fix · <span className="text-slate-400">M</span> mic · <span className="text-slate-400">R</span> report
              </p>
            </div>
          </div>

          {/* Rubric Intel */}
          <div className="rounded-xl border border-[#1B2436] bg-[#0E131F] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-cyan-300" />
                <span className="font-mono text-[10px] tracking-[0.18em] text-slate-300">RUBRIC INTEL</span>
              </div>
              <span className="font-mono text-[9px] tracking-[0.14em] text-slate-500">
                {rubricStatus.filter((r) => r.met).length}/{rubricStatus.length} MET
              </span>
            </div>
            <div className="mt-3 space-y-2">
              {rubricStatus.map((r, i) => (
                <div key={`${challenge.id}-r-${i}`} className="flex items-start gap-2.5">
                  <span
                    className={[
                      "mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border font-mono text-[8px]",
                      r.met
                        ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-300"
                        : r.atRisk
                          ? "border-red-400/50 bg-red-500/10 text-red-300"
                          : r.partial
                            ? "border-amber-400/50 bg-amber-500/10 text-amber-300"
                            : "border-white/15 bg-white/5 text-slate-500",
                    ].join(" ")}
                  >
                    {r.met ? "✓" : r.atRisk ? "!" : i + 1}
                  </span>
                  <p className={["text-[11px] leading-snug", r.met ? "text-slate-200" : "text-slate-400"].join(" ")}>
                    {r.item}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {masteryScore >= 85 && currentGraphSpecs.nodes.length > 0 && currentGraphSpecs.nodes.every((n) => n.status === "valid") && (
            <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 shadow-[0_0_30px_rgba(16,185,129,0.08)]">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-mono text-[10px] tracking-[0.18em] text-emerald-300">MASTERY UNLOCKED</p>
                  <p className="mt-1 text-sm text-emerald-100/90">Architecture verified. No flawed nodes detected — your mental model is secure.</p>
                </div>
                <div className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 font-mono text-[10px] text-emerald-200">
                  {masteryScore}%
                </div>
              </div>
            </div>
          )}

          {/* Transcript & Gap Audit Feed */}
          <div className="flex min-h-[260px] flex-1 flex-col rounded-xl border border-[#1B2436] bg-[#0E131F]">
            <div className="flex items-center justify-between gap-2 border-b border-[#1B2436] px-4 py-3">
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 text-cyan-300" />
                <span className="font-mono text-[10px] tracking-[0.18em] text-slate-300">ADVERSARIAL TRANSCRIPT & GAP AUDIT</span>
              </div>
              <div className="flex items-center gap-2 font-mono text-[9px] text-slate-500">
                {isEvaluating ? (
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400" /> EVALUATING
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> READY
                  </span>
                )}
              </div>
            </div>

            <div ref={feedRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
              {transcript.length === 0 && !isEvaluating && (
                <div className="rounded-lg border border-dashed border-[#26324A] bg-[#0A101A] px-4 py-5 text-center">
                  <Sparkles className="mx-auto mb-2 h-5 w-5 text-cyan-300/70" />
                  <p className="text-sm text-slate-300">No transcript yet.</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Explain the architecture out loud, type it below, or hit a demo trigger to see VECTRA challenge you.
                  </p>
                </div>
              )}

              <AnimatePresence initial={false}>
                {transcript.map((entry) => (
                  <motion.div
                    key={entry.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className={[
                      "rounded-lg border px-3.5 py-3",
                      entry.role === "student"
                        ? "border-cyan-500/20 bg-cyan-500/[0.06]"
                        : entry.role === "vectra"
                          ? "border-amber-500/20 bg-amber-500/[0.05]"
                          : "border-white/10 bg-white/[0.03]",
                    ].join(" ")}
                  >
                    <div className="mb-1.5 flex flex-wrap items-center gap-2">
                      <span
                        className={[
                          "font-mono text-[9px] tracking-[0.16em]",
                          entry.role === "student" ? "text-cyan-300" : entry.role === "vectra" ? "text-amber-300" : "text-slate-400",
                        ].join(" ")}
                      >
                        {entry.role === "student" ? "STUDENT" : entry.role === "vectra" ? "VECTRA" : "SYSTEM"}
                      </span>
                      {entry.role === "vectra" && entry.emotionTag && (
                        <span className={`rounded border px-1.5 py-0.5 font-mono text-[9px] tracking-[0.12em] ${emotionColor(entry.emotionTag)}`}>
                          [{emotionLabel(entry.emotionTag)}]
                        </span>
                      )}
                      <span className="ml-auto font-mono text-[9px] text-slate-500">
                        {new Date(entry.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                      </span>
                    </div>
                    <p className="text-sm leading-relaxed text-slate-200">{entry.text}</p>

                    {entry.detectedFlaw?.hasFlaw && (entry.detectedFlaw.title || entry.detectedFlaw.explanation) && (
                      <details className="mt-2 rounded-md border border-red-500/20 bg-red-500/[0.06] px-3 py-2">
                        <summary className="cursor-pointer list-none font-mono text-[10px] tracking-[0.12em] text-red-200">
                          <span className="inline-flex items-center gap-2">
                            <Shield className="h-3 w-3" />
                            DETECTED VULNERABILITY / LOGIC GAP: {entry.detectedFlaw.title || "Issue"}
                          </span>
                        </summary>
                        <p className="mt-2 text-[12px] leading-relaxed text-red-100/90">
                          {entry.detectedFlaw.explanation}
                        </p>
                      </details>
                    )}
                  </motion.div>
                ))}
              </AnimatePresence>

              {isEvaluating && (
                <div className="rounded-lg border border-amber-500/20 bg-amber-500/[0.05] px-3.5 py-3">
                  <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.14em] text-amber-200">
                    <span className="inline-flex gap-1">
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-amber-300 [animation-delay:0ms]" />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-amber-300 [animation-delay:120ms]" />
                      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-amber-300 [animation-delay:240ms]" />
                    </span>
                    VECTRA IS COMPILING YOUR MENTAL MODEL...
                  </div>
                </div>
              )}
            </div>

            {/* Manual text fallback */}
            <form onSubmit={handleManualSubmit} className="border-t border-[#1B2436] p-3">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  placeholder="Or type your explanation if mic is muted..."
                  className="min-w-0 flex-1 rounded-lg border border-[#26324A] bg-[#0A101A] px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 outline-none transition focus:border-cyan-400/50 focus:ring-2 focus:ring-cyan-400/20"
                  disabled={isEvaluating}
                />
                <button
                  type="submit"
                  disabled={isEvaluating || !manualInput.trim()}
                  className="inline-flex items-center gap-2 rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-4 py-2.5 text-sm font-medium text-cyan-100 hover:bg-cyan-500/15 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  <span className="hidden sm:inline">Send</span>
                </button>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2 font-mono text-[9px] text-slate-500">
                <span>TIP: explain components, trust boundaries, and failure paths.</span>
                <span className="inline-flex items-center gap-1"><Volume2 className="h-3 w-3" /> {speechSupported ? "TTS READY" : "TTS LIMITED"}</span>
              </div>
            </form>
          </div>
        </section>
      </main>

      <MasteryModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        challengeTitle={challenge.title}
        personaLabel={persona.label}
        score={masteryScore}
        nodes={currentGraphSpecs.nodes}
        edges={currentGraphSpecs.edges}
        transcript={transcript}
      />
    </div>
  );
}
