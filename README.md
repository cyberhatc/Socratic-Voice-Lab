# VECTRA // Socratic Voice Lab

**VECTRA** is a real-time, voice-first adversarial AI tutor and **"Speak-to-Compile" mental model debugger** built for Hack K-State 2026 (36-hour hackathon).

Students explain a technical concept out loud. VECTRA compiles their speech into a live **React Flow** architecture graph, flags logical/security gaps as pulsing red nodes, and interrupts with an expressive **ElevenLabs** voice that challenges the flaw. When the student verbally patches the architecture, the graph turns green and the mastery score rises.

## The Winning Hook

- **Speak-to-Compile:** spoken explanations become nodes and edges in real time.
- **Adversarial tutoring:** Gemini evaluates the mental model, not just the final answer.
- **Voice interruption loop:** ElevenLabs speaks sharp, persona-driven challenges (<35 words).
- **Visible learning:** flawed assumptions glow red; corrected architecture turns emerald.

## Core Features

- **3 built-in challenges (with rubrics):**
  - SQL Injection & Query Defense (Cybersecurity)
  - TCP 3-Way Handshake & SYN Floods (Networking)
  - OAuth2 Authorization Code Flow (System Design)
- **3 adversary personas:**
  - Socratic TA (encouraging, probes fundamentals)
  - Red-Team Pentester (ruthless exploit hunter)
  - FAANG Staff Eng (scale/reliability pressure)
- **Live React Flow mental model canvas** with custom nodes (`valid` / `flawed` / `missing`) and animated edges.
- **Gemini Structured Outputs** (`gemini-2.5-flash`) for strict JSON evaluation + graph updates.
- **ElevenLabs low-latency TTS** (`eleven_flash_v2_5` by default) with persona/emotion voice tuning.
- **Browser SpeechRecognition** (continuous + 1.6s silence auto-evaluate) + text fallback.
- **Judge/demo-safe controls:** "Simulate Flawed Explanation" and "Simulate Verbal Patch" buttons.
- **Mastery gauge + Export Architecture Report** (`.md` audit/certificate).
- **Local session persistence** (`localStorage`) and **graceful fallbacks** when API keys are missing.

## Tech Stack

- **Framework:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS
- **Graph:** `@xyflow/react` (React Flow) + `dagre` auto-layout
- **UI/Motion:** `lucide-react`, `framer-motion`
- **AI Brain:** `@google/genai` (`gemini-2.5-flash`, JSON schema / structured output)
- **Voice:** ElevenLabs Text-to-Speech REST API + browser SpeechRecognition / speechSynthesis fallbacks

## Architecture

```text
Browser (Next.js App)
├─ Mic / Text / Demo Trigger
│  └─ transcript -> POST /api/evaluate
│                 ├─ Gemini 2.5 Flash (structured JSON schema)
│                 │  -> spokenReply, emotionTag, masteryScore, detectedFlaw, graph{nodes,edges}
│                 └─ Smart deterministic fallback (if key missing/rate-limited)
├─ Graph Compiler (client)
│  └─ JSON graph -> dagre layout -> React Flow custom nodes/edges
└─ Voice Loop
   └─ spokenReply -> POST /api/speak
                    ├─ ElevenLabs TTS (audio/mpeg stream)
                    └─ 204 fallback -> browser speechSynthesis
```

## Project Structure

```text
src/
  app/
    api/
      evaluate/route.ts      # Gemini structured evaluation + fallback engine
      speak/route.ts         # ElevenLabs TTS streaming + browser-TTS fallback signal
    page.tsx                 # Mission-control UI, speech loop, state, demo controls
    layout.tsx               # Fonts + metadata
    globals.css              # Dark cyber-synthesis theme
  components/
    ArchitectureNode.tsx     # Custom React Flow node (valid/flawed/missing)
    MentalModelCanvas.tsx    # React Flow canvas, custom edges, legend, empty state
    AudioWaveform.tsx        # Live canvas waveform visualizer
    MasteryModal.tsx         # Exportable architecture audit report
  data/
    challenges.ts            # 3 challenges, rubrics, personas, demo transcripts
  lib/
    dagreLayout.ts           # Automatic graph layout
  types/
    vectra.ts                # Shared TypeScript types
```

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment (optional but recommended)

Copy `.env.example` to `.env.local` and add your keys:

```bash
cp .env.example .env.local
```

```env
GEMINI_API_KEY=your_gemini_api_key_here
ELEVENLABS_API_KEY=your_elevenlabs_api_key_here
```

> **No keys? No problem.** VECTRA still runs:
> - `/api/evaluate` uses a smart deterministic fallback state machine for the 3 preset challenges.
> - `/api/speak` returns `204` and the UI falls back to browser `speechSynthesis`.

### 3. Run locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### 4. Production build

```bash
npm run build
npm run start
```

## Demo Script (60 seconds)

1. Select **SQL Injection & Query Defense** and persona **Red-Team Pentester**.
2. Click **"Simulate Flawed Explanation"**.
   - Watch the graph compile and the vulnerable node/edge turn red.
   - VECTRA interrupts with a skeptical voice challenge.
3. Click **"Simulate Verbal Patch"**.
   - Watch the node turn green and mastery score jump.
4. Click **Export Architecture Report** to show the audit summary.

This flow works even in noisy rooms because it does not require microphone input.

## API Contracts

### `POST /api/evaluate`
Request:
```json
{
  "transcript": "string",
  "challengeId": "sql-injection-defense",
  "persona": "red_team",
  "currentNodes": [],
  "currentEdges": [],
  "history": []
}
```

Response (Gemini structured output / fallback-compatible):
```json
{
  "spokenReply": "Short spoken challenge (max ~35 words).",
  "emotionTag": "skeptical",
  "masteryScore": 28,
  "detectedFlaw": {
    "hasFlaw": true,
    "title": "Unsanitized SQL concatenation",
    "explanation": "Why the architecture is unsafe."
  },
  "graph": {
    "nodes": [{ "id": "n1", "label": "Client Browser", "sublabel": "Sends credentials", "status": "valid", "flawLabel": null }],
    "edges": [{ "id": "e1", "source": "n1", "target": "n2", "label": "Raw SQL String", "isFlawed": true }]
  }
}
```

### `POST /api/speak`
Request:
```json
{ "text": "Short response", "persona": "red_team", "emotionTag": "warning" }
```
Response:
- `200 audio/mpeg` (ElevenLabs audio stream)
- `204` (no key/quota/error) -> frontend uses browser TTS fallback

## Devpost Notes

- **AI tools used in the app:** Gemini API (`gemini-2.5-flash` Structured Outputs) + ElevenLabs (`eleven_flash_v2_5` / Turbo TTS).
- **Suggested Devpost track opt-ins:** Best Overall Hack, ACM Education Track, [MLH] Best Use of Gemini API, [MLH] Best Use of ElevenLabs.
- **Live demo tip:** keep demo trigger buttons visible for judges; they prove the full loop without mic setup.

## License

MIT (hackathon prototype).
