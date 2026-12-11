"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import type { ProfileInput } from "@/lib/services/profile";
import { ArrowRightIcon, CheckIcon } from "./icons";

const STARTS = [
  { value: "none", label: "I'm new to French", detail: "Start from the first lesson: sounds, greetings, introducing yourself." },
  { value: "A1", label: "I know the basics (A1)", detail: "Present tense, simple questions, numbers. Start at A2." },
  { value: "A2", label: "I get by in everyday situations (A2)", detail: "Past tenses, pronouns, short messages. Start at B1." },
  { value: "B1", label: "I'm intermediate (B1 or above)", detail: "Start at B2: arguing, nuance, formal writing." },
] as const;

const DAILY = [
  { minutes: 15, label: "15 min a day", detail: "A lesson or a review, most days" },
  { minutes: 30, label: "30 min a day", detail: "Steady progress (recommended)" },
  { minutes: 45, label: "45 min a day", detail: "Intensive: exam coming up" },
] as const;

/** Starting confidence follows the starting level (the self-rating sliders asked beginners to guess). */
const CONFIDENCE: Record<string, number> = { none: 0.1, A1: 0.3, A2: 0.5, B1: 0.65 };

function Choice({ checked, onSelect, label, detail, name }: { checked: boolean; onSelect: () => void; label: string; detail: string; name: string }) {
  return (
    <label className={`tile items-start ${checked ? "border-accent bg-accent-soft" : ""}`}>
      <input type="radio" name={name} className="sr-only" checked={checked} onChange={onSelect} />
      <span
        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${checked ? "border-accent bg-accent text-on-accent" : "border-line"}`}
        aria-hidden="true"
      >
        {checked && <CheckIcon className="h-3 w-3" />}
      </span>
      <span>
        <span className="block font-semibold">{label}</span>
        <span className="block text-sm text-muted">{detail}</span>
      </span>
    </label>
  );
}

export function OnboardingForm({ initial }: { initial: ProfileInput | null }) {
  const router = useRouter();
  const editing = initial !== null;
  const [form, setForm] = useState<ProfileInput>(
    initial ?? {
      displayName: "",
      examDate: null,
      weeklyHours: 3,
      preferredSessionMinutes: 30,
      nativeLanguages: [],
      frenchExperience: "",
      skillConfidence: { listening: 0.1, speaking: 0.1, reading: 0.1, writing: 0.1 },
      startingLevel: "none",
    },
  );
  const [languages, setLanguages] = useState((initial?.nativeLanguages ?? []).join(", "));
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof ProfileInput>(k: K, v: ProfileInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  const chooseLevel = (lv: NonNullable<ProfileInput["startingLevel"]>) =>
    setForm((f) => {
      const c = CONFIDENCE[lv];
      // Only a new profile takes its starting confidence from the level; an edit keeps the learner's estimates.
      return { ...f, startingLevel: lv, ...(editing ? {} : { skillConfidence: { listening: c - 0.05 > 0 ? c - 0.05 : c, speaking: c - 0.05 > 0 ? c - 0.05 : c, reading: c, writing: c } }) };
    });
  const chooseDaily = (m: 15 | 30 | 45) => setForm((f) => ({ ...f, preferredSessionMinutes: m, weeklyHours: Math.max(1, Math.round((m * 6) / 60)) }));

  async function save() {
    setBusy(true);
    setError(null);
    const body = { ...form, nativeLanguages: languages.split(",").map((s) => s.trim()).filter(Boolean) };
    const res = await fetch("/api/profile", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (res.ok) {
      router.push("/");
      router.refresh();
      return;
    }
    const data = await res.json().catch(() => ({}));
    const fields = data.details?.fieldErrors ? Object.keys(data.details.fieldErrors).join(", ") : "";
    setError(`${data.error ?? "Could not save"}${fields ? `: check ${fields}` : ""}`);
    setBusy(false);
  }

  const levelSection = (
    <fieldset className="space-y-2.5">
      <legend className="mb-2 text-xl font-semibold">Where are you starting?</legend>
      {STARTS.map((o) => (
        <Choice key={o.value} name="startingLevel" checked={(form.startingLevel ?? "none") === o.value} onSelect={() => chooseLevel(o.value)} label={o.label} detail={o.detail} />
      ))}
      <p className="text-sm text-muted">Lessons before your starting point count as known but still come up in practice. You can change this later.</p>
    </fieldset>
  );

  const goalSection = (
    <div className="space-y-6">
      <fieldset className="space-y-2.5">
        <legend className="mb-2 text-xl font-semibold">How much time per day?</legend>
        {DAILY.map((d) => (
          <Choice key={d.minutes} name="daily" checked={form.preferredSessionMinutes === d.minutes} onSelect={() => chooseDaily(d.minutes)} label={d.label} detail={d.detail} />
        ))}
      </fieldset>
      <div>
        <label className="label" htmlFor="exam">
          TCF Canada exam date <span className="font-normal text-muted">(optional)</span>
        </label>
        <input id="exam" type="date" className="input" value={form.examDate ?? ""} onChange={(e) => set("examDate", e.target.value || null)} />
      </div>
    </div>
  );

  const aboutSection = (
    <div className="space-y-5">
      <h2 className="text-xl font-semibold">About you</h2>
      <div>
        <label className="label" htmlFor="name">
          Name
        </label>
        <input id="name" className="input" value={form.displayName} onChange={(e) => set("displayName", e.target.value)} required maxLength={60} autoComplete="given-name" />
      </div>
      <div>
        <label className="label" htmlFor="langs">
          Native and working languages
        </label>
        <input id="langs" className="input" placeholder="e.g. Mandarin, English" value={languages} onChange={(e) => setLanguages(e.target.value)} required />
        <p className="mt-1 text-sm text-muted">Comma-separated. Used to anticipate typical transfer errors.</p>
      </div>
      <details className="text-sm" open={editing}>
        <summary className="cursor-pointer font-semibold text-muted">Add details about your French (optional)</summary>
        <div className="mt-3">
          <label className="label" htmlFor="exp">
            French experience
          </label>
          <textarea
            id="exp"
            className="input"
            rows={2}
            maxLength={500}
            placeholder="e.g. One year of evening classes, some Duolingo"
            value={form.frenchExperience}
            onChange={(e) => set("frenchExperience", e.target.value)}
          />
        </div>
      </details>
    </div>
  );

  const errorLine = error && (
    <p className="text-bad" role="alert">
      {error}
    </p>
  );

  if (editing) {
    return (
      <form
        className="card space-y-8 p-6 sm:p-8"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {aboutSection}
        {levelSection}
        {goalSection}
        {errorLine}
        <button type="submit" className="btn-primary btn-lg" disabled={busy}>
          {busy ? "Saving…" : "Save profile"}
        </button>
      </form>
    );
  }

  const steps = [levelSection, goalSection, aboutSection];
  const last = step === steps.length - 1;
  const canNext = !last || (form.displayName.trim() !== "" && languages.trim() !== "");
  return (
    <form
      className="card space-y-8 p-6 sm:p-8"
      onSubmit={(e) => {
        e.preventDefault();
        if (last) void save();
        else setStep((s) => s + 1);
      }}
    >
      <div className="flex items-center gap-2" aria-label={`Step ${step + 1} of ${steps.length}`}>
        {steps.map((_, i) => (
          <span key={i} className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-accent" : "bg-surface-2"}`} />
        ))}
      </div>
      <div key={step} className="animate-rise">
        {steps[step]}
      </div>
      {errorLine}
      <div className="flex items-center gap-3">
        {step > 0 && (
          <button type="button" className="btn-ghost btn-lg" onClick={() => setStep((s) => s - 1)}>
            Back
          </button>
        )}
        <button type="submit" className="btn-primary btn-lg ml-auto" disabled={busy || !canNext}>
          {busy ? "Saving…" : last ? "Create my profile" : "Next"} {!busy && <ArrowRightIcon className="h-5 w-5" />}
        </button>
      </div>
    </form>
  );
}
