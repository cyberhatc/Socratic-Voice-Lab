import { NextResponse } from "next/server";
import type { EmotionTag, PersonaId, SpeakRequest } from "@/types/vectra";

export const runtime = "nodejs";

const DEFAULT_VOICES: Record<PersonaId, string> = {
  socratic_ta: "21m00Tcm4TlvDq8ikWAM", // Rachel
  red_team: "pNInz6obpgDQGcFmaJgB", // Adam
  faang_staff: "ErXwobaYiN019PkySvjV", // Antoni
};

function resolveVoiceId(persona: PersonaId): string {
  const perPersona =
    persona === "socratic_ta"
      ? process.env.ELEVENLABS_VOICE_ID_SOCRATIC_TA
      : persona === "red_team"
        ? process.env.ELEVENLABS_VOICE_ID_RED_TEAM
        : process.env.ELEVENLABS_VOICE_ID_FAANG_STAFF;
  return (
    perPersona ||
    process.env.ELEVENLABS_VOICE_ID ||
    DEFAULT_VOICES[persona] ||
    DEFAULT_VOICES.socratic_ta
  );
}

function voiceSettings(emotion: EmotionTag) {
  switch (emotion) {
    case "skeptical":
      return { stability: 0.35, similarity_boost: 0.75, style: 0.55, use_speaker_boost: true };
    case "warning":
      return { stability: 0.3, similarity_boost: 0.7, style: 0.6, use_speaker_boost: true };
    case "impressed":
      return { stability: 0.55, similarity_boost: 0.8, style: 0.35, use_speaker_boost: true };
    case "probing":
    default:
      return { stability: 0.45, similarity_boost: 0.75, style: 0.45, use_speaker_boost: true };
  }
}

export async function POST(req: Request) {
  let body: SpeakRequest;
  try {
    body = (await req.json()) as SpeakRequest;
  } catch {
    return new NextResponse(null, { status: 204 });
  }

  const apiKey = process.env.ELEVENLABS_API_KEY;
  const text = (body?.text || "").trim();
  if (!apiKey || !text) {
    return new NextResponse(null, { status: 204 });
  }

  const persona: PersonaId = body.persona || "socratic_ta";
  const emotion: EmotionTag = body.emotionTag || "probing";
  const voiceId = resolveVoiceId(persona);
  const modelId = process.env.ELEVENLABS_MODEL_ID || "eleven_flash_v2_5";

  try {
    const elevenRes = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
          "xi-api-key": apiKey,
        },
        body: JSON.stringify({
          text: text.slice(0, 500),
          model_id: modelId,
          voice_settings: voiceSettings(emotion),
        }),
      },
    );

    if (!elevenRes.ok) {
      const errText = await elevenRes.text().catch(() => "");
      console.error("[/api/speak] ElevenLabs error:", elevenRes.status, errText);
      return new NextResponse(null, { status: 204 });
    }

    const audioBuffer = await elevenRes.arrayBuffer();
    if (!audioBuffer || audioBuffer.byteLength === 0) {
      return new NextResponse(null, { status: 204 });
    }

    return new NextResponse(audioBuffer, {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Length": String(audioBuffer.byteLength),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[/api/speak] error:", error);
    return new NextResponse(null, { status: 204 });
  }
}
