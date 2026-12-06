import { GoogleGenAI, Type } from "@google/genai";
import { NextResponse } from "next/server";
import { getChallengeById, getPersonaById } from "@/data/challenges";
import type {
  EvaluateRequest,
  EvaluationResponse,
  PersonaId,
} from "@/types/vectra";

export const runtime = "nodejs";

const MODEL = "gemini-2.5-flash";

const responseSchema = {
  type: Type.OBJECT,
  properties: {
    spokenReply: { type: Type.STRING },
    emotionTag: {
      type: Type.STRING,
      enum: ["skeptical", "impressed", "probing", "warning"],
    },
    masteryScore: { type: Type.NUMBER },
    detectedFlaw: {
      type: Type.OBJECT,
      properties: {
        hasFlaw: { type: Type.BOOLEAN },
        title: { type: Type.STRING, nullable: true },
        explanation: { type: Type.STRING, nullable: true },
      },
      required: ["hasFlaw", "title", "explanation"],
    },
    graph: {
      type: Type.OBJECT,
      properties: {
        nodes: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              label: { type: Type.STRING },
              sublabel: { type: Type.STRING },
              status: { type: Type.STRING, enum: ["valid", "flawed", "missing"] },
              flawLabel: { type: Type.STRING, nullable: true },
            },
            required: ["id", "label", "sublabel", "status", "flawLabel"],
          },
        },
        edges: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              source: { type: Type.STRING },
              target: { type: Type.STRING },
              label: { type: Type.STRING },
              isFlawed: { type: Type.BOOLEAN },
            },
            required: ["id", "source", "target", "label", "isFlawed"],
          },
        },
      },
      required: ["nodes", "edges"],
    },
  },
  required: ["spokenReply", "emotionTag", "masteryScore", "detectedFlaw", "graph"],
};

function clampScore(n: number): number {
  if (Number.isNaN(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function sanitizeEvaluation(raw: EvaluationResponse): EvaluationResponse {
  return {
    spokenReply: String(raw.spokenReply || "").slice(0, 280),
    emotionTag: raw.emotionTag || "probing",
    masteryScore: clampScore(raw.masteryScore),
    detectedFlaw: {
      hasFlaw: Boolean(raw.detectedFlaw?.hasFlaw),
      title: raw.detectedFlaw?.title ?? null,
      explanation: raw.detectedFlaw?.explanation ?? null,
    },
    graph: {
      nodes: (raw.graph?.nodes || []).map((n) => ({
        id: String(n.id),
        label: String(n.label),
        sublabel: String(n.sublabel || ""),
        status: (n.status === "valid" || n.status === "flawed" || n.status === "missing")
          ? n.status
          : "missing",
        flawLabel: n.flawLabel ?? null,
      })),
      edges: (raw.graph?.edges || []).map((e) => ({
        id: String(e.id),
        source: String(e.source),
        target: String(e.target),
        label: String(e.label || ""),
        isFlawed: Boolean(e.isFlawed),
      })),
    },
  };
}

function buildSystemPrompt(personaId: PersonaId, challengeTitle: string, rubric: string[], goal: string): string {
  const persona = getPersonaById(personaId);
  const personaStyle =
    persona.id === "red_team"
      ? "You are a ruthless Red-Team pentester. Hunt for exploit paths, trust boundaries, and weak assumptions. Be blunt but technical."
      : persona.id === "faang_staff"
        ? "You are a FAANG Staff Engineer. Pressure-test for scale, reliability, failure modes, and operability. Be direct and exacting."
        : "You are a Socratic TA. Be encouraging but never hand over the answer. Probe fundamentals with pointed questions.";

  return `You are VECTRA, a real-time adversarial voice tutor that compiles a student's spoken mental model into a system architecture graph.
${personaStyle}

Challenge: ${challengeTitle}
Goal architecture: ${goal}
Rubric checkpoints:
${rubric.map((r, i) => `${i + 1}. ${r}`).join("\n")}

Rules:
- Evaluate the student's transcript against the rubric and the current graph.
- NEVER give away the full answer. Force the student to deduce the missing/fix component.
- Keep spokenReply conversational, sharp, and UNDER 35 words (1-2 sentences max). It will be spoken aloud.
- If the student reveals a misconception or skips a critical step, mark the relevant node/edge as "flawed" with a short flawLabel and set detectedFlaw.hasFlaw=true.
- If the student fixes a previously flawed concept, mark it "valid" and acknowledge briefly.
- Use "missing" for important components the student hasn't addressed yet.
- masteryScore is 0-100 reflecting rubric coverage and correctness.
- Return nodes/edges representing the student's CURRENT mental model (not the ideal answer). Include 4-7 nodes max for clarity.
- When isFlawed is true on an edge, the source/target relationship is dangerous or wrong.
- emotionTag must match tone: skeptical/warning when flawed, probing when incomplete, impressed when corrected.
- Output ONLY valid JSON matching the schema.`;
}

function buildUserPrompt(body: EvaluateRequest): string {
  const historyText = (body.history || [])
    .slice(-6)
    .map((t) => `${t.role.toUpperCase()}: ${t.text}`)
    .join("\n");
  return `Current graph nodes: ${JSON.stringify(body.currentNodes)}
Current graph edges: ${JSON.stringify(body.currentEdges)}
Recent conversation:
${historyText || "(none)"}

Latest student transcript:
"${body.transcript}"

Evaluate this transcript. Update the graph to reflect what the student actually described. Flag flaws precisely.`;
}

// ---------------------- Fallback engine ----------------------
function hasAny(text: string, words: string[]): boolean {
  return words.some((w) => text.includes(w));
}

function fallbackEvaluate(body: EvaluateRequest): EvaluationResponse {
  const t = body.transcript.toLowerCase();
  const challenge = getChallengeById(body.challengeId);
  const persona = body.persona;

  if (challenge.id === "sql-injection-defense") {
    const fixed = hasAny(t, ["parameterized", "prepared statement", "prepared", "bind", "least privilege", "sanitize", "validate"]) && !hasAny(t, ["concatenat"]);
    const flawed = hasAny(t, ["concatenat", "string query", "build a sql", "raw sql", "interpolat"]) || (!fixed && hasAny(t, ["sql", "login", "query"]));
    if (fixed) {
      return {
        spokenReply: pickPersona(persona,
          "Nice fix. How would you stop the database from leaking details on errors?",
          "Better. But what stops a leaked stack trace from helping me map your schema?",
          "Good patch. Now define your failure mode when the DB is down."),
        emotionTag: "impressed",
        masteryScore: 82,
        detectedFlaw: { hasFlaw: false, title: null, explanation: null },
        graph: {
          nodes: [
            { id: "n1", label: "User Browser", sublabel: "Submits credentials", status: "valid" },
            { id: "n2", label: "API Server", sublabel: "Auth endpoint", status: "valid" },
            { id: "n3", label: "Input Validation", sublabel: "Normalize + reject bad input", status: "valid" },
            { id: "n4", label: "Parameterized Query", sublabel: "Prepared statement", status: "valid" },
            { id: "n5", label: "Database", sublabel: "Least-privilege account", status: "valid" },
            { id: "n6", label: "Safe Error Handler", sublabel: "Generic auth failure", status: "missing", flawLabel: "? MISSING" },
          ],
          edges: [
            { id: "e1", source: "n1", target: "n2", label: "POST /login", isFlawed: false },
            { id: "e2", source: "n2", target: "n3", label: "untrusted input", isFlawed: false },
            { id: "e3", source: "n3", target: "n4", label: "bound params", isFlawed: false },
            { id: "e4", source: "n4", target: "n5", label: "parameterized SQL", isFlawed: false },
            { id: "e5", source: "n2", target: "n6", label: "on failure", isFlawed: false },
          ],
        },
      };
    }
    if (flawed) {
      return {
        spokenReply: pickPersona(persona,
          "I see the flow, but how does the server treat the raw input before querying?",
          "You just handed me a SQLi. Why are you concatenating untrusted input into a query?",
          "That works until scale meets attackers. Where is your query boundary and input contract?"),
        emotionTag: "warning",
        masteryScore: 28,
        detectedFlaw: {
          hasFlaw: true,
          title: "Unsanitized SQL concatenation",
          explanation: "Building SQL by concatenating user input allows attackers to alter query logic (SQL injection).",
        },
        graph: {
          nodes: [
            { id: "n1", label: "User Browser", sublabel: "Submits credentials", status: "valid" },
            { id: "n2", label: "API Server", sublabel: "Builds query string", status: "flawed", flawLabel: "⚠️ TRUSTS RAW INPUT" },
            { id: "n3", label: "SQL Query Builder", sublabel: "String concatenation", status: "flawed", flawLabel: "⚠️ SQL INJECTION" },
            { id: "n4", label: "Database", sublabel: "Executes query", status: "valid" },
            { id: "n5", label: "Input Validation", sublabel: "Not present", status: "missing", flawLabel: "? MISSING" },
            { id: "n6", label: "Parameterized Query", sublabel: "Not present", status: "missing", flawLabel: "? MISSING" },
          ],
          edges: [
            { id: "e1", source: "n1", target: "n2", label: "POST /login", isFlawed: false },
            { id: "e2", source: "n2", target: "n3", label: "raw user input", isFlawed: true },
            { id: "e3", source: "n3", target: "n4", label: "concatenated SQL", isFlawed: true },
          ],
        },
      };
    }
  }

  if (challenge.id === "tcp-handshake-syn-flood") {
    const fixed = hasAny(t, ["syn-ack", "syn ack", "three-way", "3-way", "three way"]) && hasAny(t, ["half-open", "backlog", "syn cookies", "rate limit", "firewall"]);
    const flawed = hasAny(t, ["sends back an ack", "bandwidth", "increase the server bandwidth"]) || (hasAny(t, ["syn"]) && !hasAny(t, ["syn-ack", "syn ack"]));
    if (fixed) {
      return {
        spokenReply: pickPersona(persona,
          "Great recovery. How do SYN cookies avoid storing half-open state?",
          "Solid. Now prove you can tell spoofed SYNs from legit burst traffic.",
          "Better. What's the latency tradeoff when SYN cookies kick in at scale?"),
        emotionTag: "impressed",
        masteryScore: 84,
        detectedFlaw: { hasFlaw: false, title: null, explanation: null },
        graph: {
          nodes: [
            { id: "n1", label: "Client", sublabel: "Initiates SYN", status: "valid" },
            { id: "n2", label: "Server Listener", sublabel: "Replies SYN-ACK", status: "valid" },
            { id: "n3", label: "Half-Open Queue", sublabel: "Backlog tracked", status: "valid" },
            { id: "n4", label: "Established Session", sublabel: "ACK completes handshake", status: "valid" },
            { id: "n5", label: "SYN Flood", sublabel: "Spoofed SYN burst", status: "flawed", flawLabel: "⚠️ ATTACK VECTOR" },
            { id: "n6", label: "Mitigation", sublabel: "SYN cookies + rate limit", status: "valid" },
          ],
          edges: [
            { id: "e1", source: "n1", target: "n2", label: "SYN", isFlawed: false },
            { id: "e2", source: "n2", target: "n1", label: "SYN-ACK", isFlawed: false },
            { id: "e3", source: "n1", target: "n4", label: "ACK", isFlawed: false },
            { id: "e4", source: "n5", target: "n3", label: "spoofed SYNs", isFlawed: true },
            { id: "e5", source: "n6", target: "n3", label: "protects backlog", isFlawed: false },
          ],
        },
      };
    }
    if (flawed) {
      return {
        spokenReply: pickPersona(persona,
          "Close start. What does the server send back before the final ACK?",
          "Wrong handshake. You're skipping SYN-ACK and ignoring half-open state exhaustion.",
          "That breaks under load. Which queue fills up during a SYN flood, exactly?"),
        emotionTag: "warning",
        masteryScore: 24,
        detectedFlaw: {
          hasFlaw: true,
          title: "Broken handshake & bad mitigation",
          explanation: "TCP uses SYN, SYN-ACK, ACK. SYN floods exhaust the half-open backlog; bandwidth alone does not stop spoofed SYNs.",
        },
        graph: {
          nodes: [
            { id: "n1", label: "Client", sublabel: "Sends SYN", status: "valid" },
            { id: "n2", label: "Server", sublabel: "Replies ACK (wrong)", status: "flawed", flawLabel: "⚠️ MISSING SYN-ACK" },
            { id: "n3", label: "Half-Open Queue", sublabel: "Untracked", status: "missing", flawLabel: "? MISSING" },
            { id: "n4", label: "Connection State", sublabel: "Assumed established", status: "flawed", flawLabel: "⚠️ INVALID STATE" },
            { id: "n5", label: "Mitigation", sublabel: "Bandwidth only", status: "flawed", flawLabel: "⚠️ INEFFECTIVE" },
          ],
          edges: [
            { id: "e1", source: "n1", target: "n2", label: "SYN", isFlawed: false },
            { id: "e2", source: "n2", target: "n4", label: "ACK (wrong)", isFlawed: true },
            { id: "e3", source: "n5", target: "n2", label: "more bandwidth", isFlawed: true },
          ],
        },
      };
    }
  }

  if (challenge.id === "oauth2-auth-code-flow") {
    const fixed = hasAny(t, ["authorization code", "auth code", "state", "pkce", "backend exchanges", "server exchanges", "client secret server"]) && !hasAny(t, ["token back in the url", "localstorage and the frontend calls the api directly with the client secret"]);
    const flawed = hasAny(t, ["access token back in the url", "token in the url", "localstorage", "client secret embedded", "frontend calls the api directly with the client secret"]) || hasAny(t, ["oauth", "login", "google"]);
    if (fixed) {
      return {
        spokenReply: pickPersona(persona,
          "Much safer. Where do you validate the state parameter, and why?",
          "Better. But if I steal the auth code, what stops me without PKCE?",
          "Good flow. Now where do tokens live and how do you rotate them?"),
        emotionTag: "impressed",
        masteryScore: 86,
        detectedFlaw: { hasFlaw: false, title: null, explanation: null },
        graph: {
          nodes: [
            { id: "n1", label: "User Browser", sublabel: "Starts login", status: "valid" },
            { id: "n2", label: "Client Backend", sublabel: "Handles callback", status: "valid" },
            { id: "n3", label: "Auth Server", sublabel: "Issues auth code", status: "valid" },
            { id: "n4", label: "Token Endpoint", sublabel: "Code + secret/PKCE", status: "valid" },
            { id: "n5", label: "Resource API", sublabel: "Bearer token", status: "valid" },
            { id: "n6", label: "State/PKCE Check", sublabel: "CSRF protection", status: "valid" },
          ],
          edges: [
            { id: "e1", source: "n1", target: "n2", label: "login", isFlawed: false },
            { id: "e2", source: "n2", target: "n3", label: "redirect + state", isFlawed: false },
            { id: "e3", source: "n3", target: "n2", label: "auth code", isFlawed: false },
            { id: "e4", source: "n2", target: "n4", label: "code + secret/PKCE", isFlawed: false },
            { id: "e5", source: "n4", target: "n2", label: "access token", isFlawed: false },
            { id: "e6", source: "n2", target: "n5", label: "API request", isFlawed: false },
          ],
        },
      };
    }
    if (flawed) {
      return {
        spokenReply: pickPersona(persona,
          "I hear the login, but should the browser ever see the access token directly?",
          "That's a token leak and a secret leak. Why is your client secret in frontend code?",
          "This won't survive prod. Where's the backend code exchange and CSRF protection?"),
        emotionTag: "warning",
        masteryScore: 22,
        detectedFlaw: {
          hasFlaw: true,
          title: "Token/secret exposure",
          explanation: "Returning tokens to the browser and embedding client secrets in frontend code exposes credentials and breaks OAuth2 code flow security.",
        },
        graph: {
          nodes: [
            { id: "n1", label: "User Browser", sublabel: "Clicks login", status: "valid" },
            { id: "n2", label: "Frontend SPA", sublabel: "Holds client secret", status: "flawed", flawLabel: "⚠️ SECRET IN CLIENT" },
            { id: "n3", label: "Auth Provider", sublabel: "Returns token to URL", status: "flawed", flawLabel: "⚠️ TOKEN LEAK" },
            { id: "n4", label: "LocalStorage", sublabel: "Stores access token", status: "flawed", flawLabel: "⚠️ EXPOSED STORAGE" },
            { id: "n5", label: "Backend Callback", sublabel: "Missing", status: "missing", flawLabel: "? MISSING" },
            { id: "n6", label: "Token Endpoint Exchange", sublabel: "Missing", status: "missing", flawLabel: "? MISSING" },
          ],
          edges: [
            { id: "e1", source: "n1", target: "n2", label: "login", isFlawed: false },
            { id: "e2", source: "n2", target: "n3", label: "redirect", isFlawed: false },
            { id: "e3", source: "n3", target: "n2", label: "access token in URL", isFlawed: true },
            { id: "e4", source: "n2", target: "n4", label: "store token", isFlawed: true },
          ],
        },
      };
    }
  }

  // Generic probing fallback
  return {
    spokenReply: pickPersona(persona,
      "Walk me through the first component. What talks to what, and what can go wrong?",
      "Too vague. Give me the exact trust boundary and the weakest link.",
      "Start with the request path. What are the components and failure points?"),
    emotionTag: "probing",
    masteryScore: 10,
    detectedFlaw: { hasFlaw: false, title: null, explanation: null },
    graph: {
      nodes: challenge.starterNodes,
      edges: challenge.starterEdges,
    },
  };
}

function pickPersona(persona: PersonaId, ta: string, red: string, staff: string): string {
  if (persona === "red_team") return red;
  if (persona === "faang_staff") return staff;
  return ta;
}

export async function POST(req: Request) {
  let body: EvaluateRequest;
  try {
    body = (await req.json()) as EvaluateRequest;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body?.transcript || !body?.challengeId || !body?.persona) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(fallbackEvaluate(body));
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const challenge = getChallengeById(body.challengeId);
    const systemInstruction = buildSystemPrompt(
      body.persona,
      challenge.title,
      challenge.rubric,
      challenge.goal,
    );
    const prompt = buildUserPrompt(body);

    const response = await ai.models.generateContent({
      model: MODEL,
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseSchema,
        temperature: 0.4,
      },
    });

    const text = response.text;
    if (!text) {
      return NextResponse.json(fallbackEvaluate(body));
    }

    const parsed = JSON.parse(text) as EvaluationResponse;
    return NextResponse.json(sanitizeEvaluation(parsed));
  } catch (error) {
    console.error("[/api/evaluate] Gemini error, using fallback:", error);
    return NextResponse.json(fallbackEvaluate(body));
  }
}
