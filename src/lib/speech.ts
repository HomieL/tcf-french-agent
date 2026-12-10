"use client";

import { useSyncExternalStore } from "react";

/**
 * Browser speech synthesis for lesson and exercise text (never learner text). Voices differ by browser and
 * device; this picks the best French one available and reports when there is none.
 */

const QUALITY = /natural|neural|online|premium|enhanced|google/i;

function rank(v: SpeechSynthesisVoice): number {
  const lang = v.lang.toLowerCase().replace("_", "-");
  if (!lang.startsWith("fr")) return -1;
  let score = 1;
  if (lang === "fr-ca") score += 4;
  else if (lang === "fr-fr") score += 2;
  if (QUALITY.test(v.name)) score += 3;
  if (v.localService === false) score += 1;
  return score;
}

export function bestFrenchVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices().filter((v) => rank(v) >= 0);
  voices.sort((a, b) => rank(b) - rank(a));
  return voices[0] ?? null;
}

export function speakFrench(text: string, rate = 0.9): boolean {
  const voice = bestFrenchVoice();
  if (!voice) return false;
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = rate;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(u);
  return true;
}

// Voices load asynchronously. Until the browser has announced them (or 1.5 s passed), the answer is unknown.
let settled = false;
const listeners = new Set<() => void>();
let started = false;

function notify() {
  for (const l of listeners) l();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (!started && typeof window !== "undefined" && "speechSynthesis" in window) {
    started = true;
    window.speechSynthesis.addEventListener("voiceschanged", () => {
      settled = true;
      notify();
    });
    // Some browsers never fire voiceschanged when there are no voices.
    setTimeout(() => {
      settled = true;
      notify();
    }, 1500);
  }
  return () => listeners.delete(cb);
}

function snapshot(): boolean | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
  if (bestFrenchVoice()) return true;
  return settled ? false : null;
}

/** null while unknown (server render, voices still loading), then whether a French voice exists. */
export function useFrenchVoice(): boolean | null {
  return useSyncExternalStore(subscribe, snapshot, () => null);
}
