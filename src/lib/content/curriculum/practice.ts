import type { ExerciseContent } from "@/lib/domain/exercise";
import type { PracticeItem } from "./types";

export function practiceToContent(p: PracticeItem): ExerciseContent {
  switch (p.kind) {
    case "choice":
      return {
        type: "multiple_choice",
        instructions: p.instructions ?? "Choisissez la bonne réponse.",
        prompt: p.prompt,
        options: p.options,
        correctOption: p.answer,
        hint: null,
        explanation: p.explanation,
      };
    case "fill":
      return { type: "fill_blank", instructions: "Complétez la phrase.", prompt: p.prompt, acceptedAnswers: p.answers, hint: p.hint ?? null, explanation: p.explanation };
    case "translate":
      return { type: "translation", instructions: "Traduisez en français.", prompt: p.prompt, acceptedAnswers: p.answers, hint: p.hint ?? null, explanation: p.explanation };
    case "correct":
      return { type: "sentence_correction", instructions: "Corrigez la phrase.", prompt: p.prompt, acceptedAnswers: p.answers, hint: p.hint ?? null, explanation: p.explanation };
  }
}

const words = (s: string) => s.trim().split(/\s+/).length;

/**
 * Listening items derived from a lesson's curated examples (no new text is written): a dictation of the
 * shortest example, and "what does it mean?" for another example, with the lesson's other translations as
 * distractors. Deterministic: the same lesson always yields the same items.
 */
export function listeningItems(examples: { fr: string; en: string }[], level: string, seed: number): ExerciseContent[] {
  const out: ExerciseContent[] = [];
  const maxWords = level === "A1" || level === "A2" ? 8 : 12;
  const byLength = [...examples].sort((a, b) => words(a.fr) - words(b.fr) || a.fr.localeCompare(b.fr));
  const dictated = byLength.find((e) => words(e.fr) <= maxWords);
  if (dictated) {
    out.push({
      type: "dictation",
      instructions: "Écoutez et écrivez.",
      prompt: "Write the sentence you hear.",
      audioText: dictated.fr,
      acceptedAnswers: [dictated.fr],
      hint: null,
      explanation: `You heard: « ${dictated.fr} » (${dictated.en})`,
    });
  }
  const pool = examples.filter((e) => e !== dictated);
  const distinct = pool.filter((e, i) => pool.findIndex((x) => x.en.toLowerCase() === e.en.toLowerCase()) === i);
  if (distinct.length >= 3) {
    const target = distinct[seed % distinct.length];
    const others = distinct.filter((e) => e !== target).slice(0, 3);
    const options = [target, ...others];
    // Rotate so the right answer is not always first.
    const shift = seed % options.length;
    const rotated = [...options.slice(shift), ...options.slice(0, shift)];
    out.push({
      type: "listen_choice",
      instructions: "Écoutez et choisissez.",
      prompt: "What does the sentence mean?",
      audioText: target.fr,
      options: rotated.map((e) => e.en),
      correctOption: rotated.indexOf(target),
      hint: null,
      explanation: `You heard: « ${target.fr} »`,
    });
  }
  return out;
}
