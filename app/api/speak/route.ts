import { synthesizeWithAssemblyAI } from "@/lib/assemblyai-speak";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const apiKey = process.env.ASSEMBLYAI_API_KEY;
    if (!apiKey) {
      return Response.json(
        { error: "Missing ASSEMBLYAI_API_KEY in .env" },
        { status: 500 }
      );
    }

    const { text } = (await req.json()) as { text?: string };
    const trimmed = text?.trim();
    if (!trimmed) {
      return Response.json({ error: "No text to speak." }, { status: 400 });
    }

    const wav = await synthesizeWithAssemblyAI(trimmed, apiKey);

    return new Response(new Uint8Array(wav), {
      headers: {
        "Content-Type": "audio/wav",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Speech synthesis error:", error);
    const message =
      error instanceof Error ? error.message : "Speech synthesis failed";
    return Response.json({ error: message }, { status: 500 });
  }
}
