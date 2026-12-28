"use client";

import { useRef, useState } from "react";
import { Mic, MicOff, Sparkles, Volume2 } from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "https://api-realestateaiagent.theconverseai.com";

interface Props {
  leadId: string;
  onQualified?: (info: any) => void;
  compact?: boolean;
}

export default function VoiceAgentWidget({ leadId, onQualified, compact = false }: Props) {
  const [status, setStatus] = useState<"idle" | "connecting" | "live" | "error">("idle");
  const [qualifiedInfo, setQualifiedInfo] = useState<string>("");
  const wsRef = useRef<WebSocket | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const procRef = useRef<ScriptProcessorNode | null>(null);
  const nextPlayTimeRef = useRef<number>(0);

  function downsampleTo16k(input: Float32Array, inputRate: number): Int16Array {
    if (inputRate === 16000) {
      const out = new Int16Array(input.length);
      for (let i = 0; i < input.length; i++) {
        const s = Math.max(-1, Math.min(1, input[i]));
        out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
      }
      return out;
    }
    const ratio = inputRate / 16000;
    const newLen = Math.round(input.length / ratio);
    const out = new Int16Array(newLen);
    for (let i = 0; i < newLen; i++) {
      const idx = Math.min(input.length - 1, Math.round(i * ratio));
      const s = Math.max(-1, Math.min(1, input[idx]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  function arrayBufferToBase64(buf: ArrayBuffer): string {
    const bytes = new Uint8Array(buf);
    let bin = "";
    for (let i = 0; i < bytes.byteLength; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin);
  }

  function playPcm24k(b64: string) {
    const ctx = ctxRef.current;
    if (!ctx) return;
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const int16 = new Int16Array(bytes.buffer);
    const float32 = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) float32[i] = int16[i] / 32768;

    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.copyToChannel(float32, 0);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now, nextPlayTimeRef.current);
    src.start(startAt);
    nextPlayTimeRef.current = startAt + buffer.duration;
  }

  async function startVoice() {
    if (!leadId) return;
    setStatus("connecting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const ctx = new AudioContext();
      ctxRef.current = ctx;
      nextPlayTimeRef.current = ctx.currentTime;

      const wsBase = API_URL.replace("https://", "wss://").replace("http://", "ws://").replace(/\/$/, "");
      const ws = new WebSocket(`${wsBase}/ws/browser/voice/${leadId}`);
      wsRef.current = ws;

      ws.onmessage = (e) => {
        const msg = JSON.parse(e.data);
        if (msg.type === "ready") {
          setStatus("live");
        } else if (msg.type === "audio" && msg.data) {
          playPcm24k(msg.data);
        } else if (msg.type === "qualified") {
          setQualifiedInfo(`AI Saved: ₹${msg.budget_lakhs || "?"}L • ${msg.preferred_bhk || "?"} BHK (${msg.stage})`);
          onQualified?.(msg);
        } else if (msg.type === "error") {
          setStatus("error");
        }
      };

      ws.onclose = () => stopVoice();
      ws.onerror = () => setStatus("error");

      const source = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(4096, 1, 1);
      procRef.current = proc;

      proc.onaudioprocess = (ev) => {
        if (ws.readyState !== WebSocket.OPEN) return;
        const input = ev.inputBuffer.getChannelData(0);
        const pcm16 = downsampleTo16k(input, ctx.sampleRate);
        ws.send(JSON.stringify({ type: "audio", data: arrayBufferToBase64(pcm16.buffer as ArrayBuffer) }));
      };

      source.connect(proc);
      proc.connect(ctx.destination);
    } catch {
      setStatus("error");
      stopVoice();
    }
  }

  function stopVoice() {
    procRef.current?.disconnect();
    procRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    ctxRef.current?.close().catch(() => {});
    ctxRef.current = null;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.close();
    }
    wsRef.current = null;
    setStatus("idle");
  }

  return (
    <div className={compact ? "inline-flex items-center gap-2" : "rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 p-4 text-white shadow-md"}>
      {status === "live" ? (
        <button
          type="button"
          onClick={stopVoice}
          className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow transition hover:bg-rose-700"
        >
          <span className="h-2 w-2 animate-ping rounded-full bg-white" />
          <MicOff className="h-3.5 w-3.5" /> End Voice AI
        </button>
      ) : (
        <button
          type="button"
          disabled={status === "connecting"}
          onClick={startVoice}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold shadow transition ${
            compact
              ? "bg-violet-600 text-white hover:bg-violet-700"
              : "bg-white text-indigo-700 hover:bg-indigo-50"
          }`}
        >
          {status === "connecting" ? (
            <>
              <Volume2 className="h-3.5 w-3.5 animate-pulse" /> Connecting Male Voice AI...
            </>
          ) : (
            <>
              <Mic className="h-3.5 w-3.5" /> Talk to Voice AI (Live Mic)
            </>
          )}
        </button>
      )}
      {!compact && (
        <div className="mt-2 flex items-center gap-1.5 text-[11px] text-indigo-100">
          <Sparkles className="h-3 w-3" />
          {status === "live"
            ? "Listening in Hinglish/English — speak naturally!"
            : "Gemini Live Speech-to-Speech (Male Voice: Charon)"}
        </div>
      )}
      {qualifiedInfo && (
        <span className="mt-2 inline-block rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-100">
          {qualifiedInfo}
        </span>
      )}
    </div>
  );
}
