// "Talk to the board" — the elderly-facing voice entry point. Listen → interpret → (confirm)
// → execute, speaking the result back. Everything routes through /api/voice, which dispatches
// to the same services the buttons use. Falls back to a typed box where speech isn't supported.
import { useState } from "react";
import { Mic, Send, Loader2, Check, X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import { keys, useAppConfig } from "@/api/hooks";
import { notify } from "@/lib/toast";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listenOnce, speak, speechRecognitionSupported } from "@/lib/voice";

interface Intent {
  action: string;
  params: Record<string, unknown>;
  confidence: number;
  needs_confirmation: boolean;
  speak: string;
}

type Phase = "idle" | "listening" | "thinking" | "confirm" | "done";

export function TalkToBoard() {
  const qc = useQueryClient();
  const { data: config } = useAppConfig();
  const [phase, setPhase] = useState<Phase>("idle");
  const [heard, setHeard] = useState("");
  const [intent, setIntent] = useState<Intent | null>(null);
  const [result, setResult] = useState("");
  const [typed, setTyped] = useState("");
  const canSpeak = speechRecognitionSupported();

  // The server has no language router configured → the whole voice path would
  // 503. Vanish quietly rather than show a dead mic. (Buttons cover everything.)
  if (config?.voice_enabled === false) return null;

  function refreshEverything() {
    // A voice action can touch almost anything — refresh the surfaces that show it.
    [keys.today, keys.careFeed, keys.todos, ["grocery"], ["bp"], ["medAdmin"]].forEach((k) =>
      qc.invalidateQueries({ queryKey: k as unknown[] }),
    );
  }

  async function interpret(transcript: string) {
    setHeard(transcript);
    setPhase("thinking");
    try {
      const it = await api.post<Intent>("/api/voice/interpret", { transcript });
      if (it.action === "unknown") {
        setResult(it.speak);
        speak(it.speak);
        setPhase("done");
        return;
      }
      if (it.needs_confirmation) {
        setIntent(it);
        speak(it.speak);
        setPhase("confirm");
      } else {
        await execute(it); // read-only (e.g. read_day) — go straight through
      }
    } catch (e) {
      notify.error(e);
      setPhase("idle");
    }
  }

  async function execute(it: Intent) {
    setPhase("thinking");
    try {
      const res = await api.post<{ ok: boolean; speak: string }>("/api/voice/execute", {
        action: it.action,
        params: it.params,
      });
      setResult(res.speak);
      speak(res.speak);
      if (res.ok) refreshEverything();
      setPhase("done");
    } catch (e) {
      notify.error(e);
      setPhase("idle");
    } finally {
      setIntent(null);
    }
  }

  async function startListening() {
    setResult("");
    setHeard("");
    setPhase("listening");
    try {
      const transcript = await listenOnce();
      await interpret(transcript);
    } catch {
      notify.error("Didn't catch that — try again, or type it below.");
      setPhase("idle");
    }
  }

  return (
    <Card className="flex flex-col gap-3 p-5">
      <h3 className="font-display text-big font-bold">Talk to the board</h3>

      {phase === "confirm" && intent ? (
        <div className="flex flex-col gap-3">
          {heard && <p className="text-base text-muted-foreground">You said: "{heard}"</p>}
          <p className="text-big font-semibold">{intent.speak}</p>
          <div className="flex gap-touch">
            <Button onClick={() => execute(intent)} aria-label="Yes, do it">
              <Check className="h-5 w-5" /> Yes
            </Button>
            <Button variant="ghost" onClick={() => { setIntent(null); setPhase("idle"); }} aria-label="Cancel">
              <X className="h-5 w-5" /> Cancel
            </Button>
          </div>
        </div>
      ) : (
        <>
          <button
            onClick={startListening}
            disabled={phase === "listening" || phase === "thinking" || !canSpeak}
            aria-label="Tap and talk"
            className="flex min-h-[6rem] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-primary bg-primary/5 p-4 font-semibold text-primary disabled:opacity-60"
          >
            {phase === "thinking" ? (
              <Loader2 className="h-10 w-10 animate-spin" aria-hidden="true" />
            ) : (
              <Mic className={`h-10 w-10 ${phase === "listening" ? "animate-pulse" : ""}`} aria-hidden="true" />
            )}
            <span className="text-big">
              {phase === "listening" ? "Listening…" : phase === "thinking" ? "One moment…" : "Tap and talk"}
            </span>
          </button>

          {!canSpeak && (
            <p className="text-base text-muted-foreground">
              Voice isn't available here — type what you'd say:
            </p>
          )}
          {(!canSpeak || phase === "done") && (
            <form
              className="flex gap-touch"
              onSubmit={(e) => { e.preventDefault(); if (typed.trim()) { interpret(typed.trim()); setTyped(""); } }}
            >
              <Input
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder="e.g. log my blood pressure 130 over 80"
                aria-label="Type a command"
              />
              <Button type="submit" aria-label="Send command">
                <Send className="h-5 w-5" />
              </Button>
            </form>
          )}

          {phase === "done" && result && (
            <p className="text-big font-semibold text-confirm" role="status">{result}</p>
          )}
        </>
      )}
    </Card>
  );
}
