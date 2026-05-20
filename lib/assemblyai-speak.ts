const WS_URL = "wss://agents.assemblyai.com/v1/ws";

/** Warm, high-pitched voice suited for toddler-facing playback. */
export const TODDLER_VOICE = "bella";

function buildWav(pcm: Buffer, sampleRate = 24000): Buffer {
  const byteRate = sampleRate * 2;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

export async function synthesizeWithAssemblyAI(
  text: string,
  apiKey: string,
  voice = TODDLER_VOICE
): Promise<Buffer> {
  const url = `${WS_URL}?token=${encodeURIComponent(apiKey)}`;

  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const chunks: Buffer[] = [];
    let finished = false;

    const timeout = setTimeout(() => {
      fail(new Error("Speech synthesis timed out"));
    }, 30_000);

    const fail = (err: Error) => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      try {
        ws.close();
      } catch {
        /* already closed */
      }
      reject(err);
    };

    const succeed = (pcm: Buffer) => {
      if (finished) return;
      if (pcm.length === 0) {
        fail(new Error("No audio received from voice agent"));
        return;
      }
      finished = true;
      clearTimeout(timeout);
      try {
        ws.close();
      } catch {
        /* already closed */
      }
      resolve(buildWav(pcm));
    };

    ws.addEventListener("open", () => {
      // Greeting is sent straight to TTS (verbatim, no LLM). reply.create
      // triggers open-ended generation and never completes for this use case.
      ws.send(
        JSON.stringify({
          type: "session.update",
          session: {
            greeting: text,
            output: {
              voice,
              format: { encoding: "audio/pcm" },
            },
          },
        })
      );
    });

    ws.addEventListener("message", (event) => {
      const msg = JSON.parse(String(event.data)) as {
        type: string;
        data?: string;
        status?: string;
        code?: string;
        message?: string;
        interrupted?: boolean;
      };

      switch (msg.type) {
        case "reply.audio":
          if (msg.data) chunks.push(Buffer.from(msg.data, "base64"));
          break;
        case "transcript.agent":
          if (msg.interrupted) {
            fail(new Error("Speech synthesis was interrupted"));
          } else {
            succeed(Buffer.concat(chunks));
          }
          break;
        case "reply.done":
          if (msg.status === "interrupted") {
            fail(new Error("Speech synthesis was interrupted"));
          } else if (chunks.length > 0) {
            succeed(Buffer.concat(chunks));
          }
          break;
        case "session.error":
          fail(new Error(msg.message || msg.code || "Voice agent error"));
          break;
      }
    });

    ws.addEventListener("error", () => {
      fail(new Error("Could not connect to AssemblyAI voice agent"));
    });

    ws.addEventListener("close", () => {
      if (!finished) {
        fail(new Error("Voice connection closed before speech finished"));
      }
    });
  });
}
