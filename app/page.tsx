"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Phase = "idle" | "recording" | "transcribing" | "thinking" | "speaking";

const MISSION_LINES = [
  "Mission Control online. State your demands, tiny astronaut.",
  "Roger that. Negotiating with the snack galaxy…",
  "Houston, we have a meltdown — but we're staying calm.",
];

export default function ToddlerNegotiationPage() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [transcript, setTranscript] = useState("");
  const [response, setResponse] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [missionLine, setMissionLine] = useState(MISSION_LINES[0]);

  useEffect(() => {
    setMissionLine(
      MISSION_LINES[Math.floor(Math.random() * MISSION_LINES.length)]
    );
  }, []);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const mimeTypeRef = useRef("audio/webm");
  const playbackRef = useRef<HTMLAudioElement | null>(null);
  const playbackUrlRef = useRef<string | null>(null);

  async function readApiError(res: Response): Promise<string> {
    const text = await res.text();
    try {
      const body = JSON.parse(text) as { error?: string };
      if (body.error) return body.error;
    } catch {
      /* plain text */
    }
    return text || `Request failed (${res.status})`;
  }

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => () => stopStream(), [stopStream]);

  const stopPlayback = useCallback(() => {
    playbackRef.current?.pause();
    playbackRef.current = null;
    if (playbackUrlRef.current) {
      URL.revokeObjectURL(playbackUrlRef.current);
      playbackUrlRef.current = null;
    }
  }, []);

  useEffect(() => () => stopPlayback(), [stopPlayback]);

  const speak = useCallback(
    async (text: string) => {
      stopPlayback();
      setPhase("speaking");

      const res = await fetch("/api/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });

      if (!res.ok) throw new Error(await readApiError(res));

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      playbackUrlRef.current = url;

      const audio = new Audio(url);
      playbackRef.current = audio;
      audio.onended = () => {
        stopPlayback();
        setPhase("idle");
      };
      audio.onerror = () => {
        stopPlayback();
        setPhase("idle");
      };

      await audio.play();
    },
    [stopPlayback]
  );

  const processAudio = useCallback(
    async (blob: Blob) => {
      setError(null);
      setTranscript("");
      setResponse("");
      setPhase("transcribing");

      try {
        const mime = blob.type || mimeTypeRef.current;
        const ext = mime.includes("mp4") ? "m4a" : "webm";
        const form = new FormData();
        form.append("audio", blob, `negotiation.${ext}`);

        const tr = await fetch("/api/transcribe", { method: "POST", body: form });
        if (!tr.ok) throw new Error(await readApiError(tr));
        const { transcript: text } = (await tr.json()) as { transcript: string };

        setTranscript(text);
        setPhase("thinking");

        const cr = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ transcript: text }),
        });
        if (!cr.ok) throw new Error(await readApiError(cr));
        const { reply } = (await cr.json()) as { reply: string };

        setResponse(reply);
        await speak(reply);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Mission aborted.");
        setPhase("idle");
      }
    },
    [speak]
  );

  const startRecording = useCallback(async () => {
    if (phase !== "idle") return;
    setError(null);
    chunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : MediaRecorder.isTypeSupported("audio/mp4")
            ? "audio/mp4"
            : "";

      mimeTypeRef.current = mimeType || "audio/webm";
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        stopStream();
        const blob = new Blob(chunksRef.current, {
          type: mimeTypeRef.current || recorder.mimeType || "audio/webm",
        });
        if (blob.size > 0) void processAudio(blob);
        else {
          setError("No audio detected. Try again, commander.");
          setPhase("idle");
        }
      };

      recorder.start(250);
      setPhase("recording");
    } catch {
      setError("Microphone access denied.");
      setPhase("idle");
    }
  }, [phase, processAudio, stopStream]);

  const stopRecording = useCallback(() => {
    if (phase !== "recording") return;
    mediaRecorderRef.current?.stop();
    mediaRecorderRef.current = null;
  }, [phase]);

  const isBusy = phase !== "idle" && phase !== "recording";
  const buttonLabel =
    phase === "recording"
      ? "Release to transmit"
      : phase === "transcribing"
        ? "Decoding transmission…"
        : phase === "thinking"
          ? "Mission Control thinking…"
          : phase === "speaking"
            ? "Broadcasting reply…"
            : "Hold to negotiate";

  return (
    <main className="relative min-h-screen overflow-hidden bg-gradient-to-b from-slate-950 via-indigo-950 to-slate-900 text-white">
      <Starfield />

      <div className="relative z-10 mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center gap-8 px-6 py-12">
        <header className="text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.35em] text-cyan-300/80">
            Operation Bedtime · Phase 7
          </p>
          <h1 className="mt-2 text-3xl font-black sm:text-4xl">
            🚀 Toddler Negotiation
            <span className="mt-1 block text-lg font-medium text-violet-300">
              Voice Link to Mission Control
            </span>
          </h1>
          <p className="mt-3 text-sm text-slate-300">{missionLine}</p>
        </header>

        <button
          type="button"
          disabled={isBusy}
          onPointerDown={(e) => {
            e.preventDefault();
            void startRecording();
          }}
          onPointerUp={stopRecording}
          onPointerLeave={phase === "recording" ? stopRecording : undefined}
          onPointerCancel={stopRecording}
          className={[
            "relative flex h-44 w-44 touch-none select-none items-center justify-center rounded-full border-4 shadow-2xl transition active:scale-95",
            phase === "recording"
              ? "animate-pulse border-rose-400 bg-rose-500/30 shadow-rose-500/40"
              : "border-cyan-400/60 bg-cyan-500/20 shadow-cyan-500/30 hover:bg-cyan-500/30",
            isBusy ? "cursor-not-allowed opacity-60" : "cursor-pointer",
          ].join(" ")}
          aria-label={buttonLabel}
        >
          <span className="text-center text-lg font-bold">
            {phase === "recording" ? "🎙️ LIVE" : "🛸 PTT"}
            <span className="mt-1 block text-xs font-normal text-slate-200">
              {buttonLabel}
            </span>
          </span>
          {phase === "recording" && (
            <span className="absolute inset-0 animate-ping rounded-full border-4 border-rose-300/50" />
          )}
        </button>

        <p className="text-center text-xs text-slate-400">
          Hold the button, make your case, release to send.
        </p>

        {error && (
          <div className="w-full rounded-xl border border-rose-500/50 bg-rose-950/50 px-4 py-3 text-sm text-rose-200">
            ⚠️ {error}
          </div>
        )}

        <section className="w-full rounded-2xl border border-cyan-500/30 bg-slate-900/60 p-4 backdrop-blur">
          <h2 className="text-xs font-semibold uppercase tracking-widest text-cyan-300">
            📡 Incoming transmission
          </h2>
          <p className="mt-2 min-h-12 text-base">
            {transcript || (
              <span className="italic text-slate-500">Awaiting toddler communiqué…</span>
            )}
          </p>
        </section>

        <section className="w-full rounded-2xl border border-violet-500/30 bg-violet-950/40 p-4 backdrop-blur">
          <h2 className="text-xs font-semibold uppercase tracking-widest text-violet-300">
            🪐 Mission Control reply
          </h2>
          <p className="mt-2 min-h-12 text-base text-violet-50">
            {response || (
              <span className="italic text-slate-500">
                Funny diplomatic response appears here…
              </span>
            )}
          </p>
          {response && phase === "idle" && (
            <button
              type="button"
              onClick={() => void speak(response)}
              className="mt-3 text-xs text-cyan-300 underline hover:text-cyan-200"
            >
              🔊 Replay transmission
            </button>
          )}
        </section>

        <footer className="text-center text-[10px] text-slate-500">
          All negotiations final. Snacks subject to orbital delay.
        </footer>
      </div>
    </main>
  );
}

function Starfield() {
  return (
    <div className="pointer-events-none fixed inset-0" aria-hidden>
      {Array.from({ length: 60 }).map((_, i) => (
        <span
          key={i}
          className="absolute h-0.5 w-0.5 rounded-full bg-white opacity-70 animate-pulse"
          style={{
            left: `${(i * 17) % 100}%`,
            top: `${(i * 23) % 100}%`,
            animationDuration: `${2 + (i % 5)}s`,
            animationDelay: `${(i % 10) * 0.2}s`,
          }}
        />
      ))}
    </div>
  );
}