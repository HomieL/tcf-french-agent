"use client";

import { useEffect, useState } from "react";

/** Prefer a Canadian French voice, then any French voice. */
function frenchVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang.toLowerCase() === "fr-ca") ??
    voices.find((v) => v.lang.toLowerCase().startsWith("fr")) ??
    null
  );
}

/**
 * Reads lesson text aloud with the browser's speech synthesis. Only curated lesson text is ever passed
 * here, never learner input. Hidden when the browser has no French voice.
 */
export function SpeakButton({ text, label }: { text: string; label?: string }) {
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const update = () => setAvailable(frenchVoice() !== null);
    update();
    window.speechSynthesis.addEventListener("voiceschanged", update);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", update);
  }, []);

  if (!available) return null;

  function speak() {
    const voice = frenchVoice();
    const u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.lang = voice?.lang ?? "fr-FR";
    u.rate = 0.9;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  }

  return (
    <button
      type="button"
      onClick={speak}
      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-accent"
      aria-label={label ?? `Listen: ${text}`}
      title="Listen (synthetic voice)"
    >
      <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden="true">
        <path d="M9.4 3.2a.75.75 0 0 1 .35.64v12.32a.75.75 0 0 1-1.22.58L4.9 13.8H2.75A.75.75 0 0 1 2 13.05v-6.1c0-.41.34-.75.75-.75H4.9l3.63-2.94a.75.75 0 0 1 .87-.06ZM13.36 6.2a.75.75 0 0 1 1.06.02 5.5 5.5 0 0 1 0 7.56.75.75 0 1 1-1.08-1.04 4 4 0 0 0 0-5.48.75.75 0 0 1 .02-1.06Z" />
      </svg>
    </button>
  );
}
