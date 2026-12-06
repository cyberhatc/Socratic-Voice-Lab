export type PersonaId = "socratic_ta" | "red_team" | "faang_staff";

export type NodeStatus = "valid" | "flawed" | "missing";

export type EmotionTag = "skeptical" | "impressed" | "probing" | "warning";

export interface Persona {
  id: PersonaId;
  label: string;
  shortLabel: string;
  description: string;
  voiceHint: string;
}

export interface Challenge {
  id: string;
  title: string;
  subtitle: string;
  domain: string;
  prompt: string;
  goal: string;
  rubric: string[];
  starterNodes: GraphNodeSpec[];
  starterEdges: GraphEdgeSpec[];
  demoFlawedTranscript: string;
  demoPatchedTranscript: string;
}

export interface GraphNodeSpec {
  id: string;
  label: string;
  sublabel: string;
  status: NodeStatus;
  flawLabel?: string | null;
}

export interface GraphEdgeSpec {
  id: string;
  source: string;
  target: string;
  label: string;
  isFlawed: boolean;
}

export interface ArchitectureNodeData extends Record<string, unknown> {
  label: string;
  sublabel: string;
  status: NodeStatus;
  flawLabel?: string | null;
}

export interface DetectedFlaw {
  hasFlaw: boolean;
  title: string | null;
  explanation: string | null;
}

export interface EvaluationGraph {
  nodes: GraphNodeSpec[];
  edges: GraphEdgeSpec[];
}

export interface EvaluationResponse {
  spokenReply: string;
  emotionTag: EmotionTag;
  masteryScore: number;
  detectedFlaw: DetectedFlaw;
  graph: EvaluationGraph;
}

export interface EvaluateRequest {
  transcript: string;
  challengeId: string;
  persona: PersonaId;
  currentNodes: GraphNodeSpec[];
  currentEdges: GraphEdgeSpec[];
  history: ConversationTurn[];
}

export interface ConversationTurn {
  role: "student" | "vectra";
  text: string;
  emotionTag?: EmotionTag;
  flawTitle?: string | null;
}

export interface SpeakRequest {
  text: string;
  persona: PersonaId;
  emotionTag: EmotionTag;
}

export interface TranscriptEntry {
  id: string;
  role: "student" | "vectra" | "system";
  text: string;
  timestamp: number;
  emotionTag?: EmotionTag;
  detectedFlaw?: DetectedFlaw | null;
}

export interface MasterySnapshot {
  score: number;
  nodes: GraphNodeSpec[];
  edges: GraphEdgeSpec[];
  flawCount: number;
  validCount: number;
  missingCount: number;
}
