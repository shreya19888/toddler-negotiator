import OpenAI, { toFile } from "openai";

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

function extensionForMime(mime: string): string {
  if (mime.includes("mp4") || mime.includes("m4a")) return "m4a";
  if (mime.includes("ogg")) return "ogg";
  if (mime.includes("wav")) return "wav";
  return "webm";
}

export async function POST(req: Request) {
  try {
    if (!process.env.OPENAI_API_KEY) {
      return Response.json(
        { error: "Missing OPENAI_API_KEY in .env" },
        { status: 500 }
      );
    }

    const formData = await req.formData();
    const audio = formData.get("audio");

    if (!audio || typeof audio === "string") {
      return Response.json(
        { error: "No audio received. Hold the button and speak." },
        { status: 400 }
      );
    }

    if (!(audio instanceof Blob) || audio.size === 0) {
      return Response.json(
        { error: "Recording was empty. Hold the button a bit longer." },
        { status: 400 }
      );
    }

    const mime = audio.type || "audio/webm";
    const ext = extensionForMime(mime);
    const file = await toFile(audio, `recording.${ext}`, { type: mime });

    const result = await openai.audio.transcriptions.create({
      file,
      model: "whisper-1",
    });

    const text = result.text?.trim();
    if (!text) {
      return Response.json(
        { error: "Could not understand audio. Try speaking louder." },
        { status: 422 }
      );
    }

    return Response.json({ transcript: text });
  } catch (error) {
    console.error("Transcription error:", error);
    const message =
      error instanceof Error ? error.message : "Transcription failed";
    return Response.json({ error: message }, { status: 500 });
  }
}
