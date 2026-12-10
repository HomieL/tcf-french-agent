"use client";

import { useRef } from "react";

import { speakFrench, useFrenchVoice } from "@/lib/speech";

const ICON = (
  <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden="true">
    <path d="M9.4 3.2a.75.75 0 0 1 .35.64v12.32a.75.75 0 0 1-1.22.58L4.9 13.8H2.75A.75.75 0 0 1 2 13.05v-6.1c0-.41.34-.75.75-.75H4.9l3.63-2.94a.75.75 0 0 1 .87-.06ZM13.36 6.2a.75.75 0 0 1 1.06.02 5.5 5.5 0 0 1 0 7.56.75.75 0 1 1-1.08-1.04 4 4 0 0 0 0-5.48.75.75 0 0 1 .02-1.06Z" />
  </svg>
);

/**
 * Plays French aloud. With `audioUrl` (a native speaker's recording, e.g. from Lingua Libre) it plays that
 * and falls back to the browser's synthetic voice if the file cannot load. Hidden when neither is possible.
 */
export function SpeakButton({ text, label, audioUrl }: { text: string; label?: string; audioUrl?: string | null }) {
  const voice = useFrenchVoice();
  const audio = useRef<HTMLAudioElement | null>(null);
  if (!audioUrl && !voice) return null;

  function play() {
    if (audioUrl) {
      audio.current ??= new Audio(audioUrl);
      audio.current.currentTime = 0;
      audio.current.play().catch(() => speakFrench(text));
      return;
    }
    speakFrench(text);
  }

  return (
    <button
      type="button"
      onClick={play}
      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-accent"
      aria-label={label ?? `Listen: ${text}`}
      title={audioUrl ? "Listen (native speaker recording)" : "Listen (synthetic voice)"}
    >
      {ICON}
    </button>
  );
}
