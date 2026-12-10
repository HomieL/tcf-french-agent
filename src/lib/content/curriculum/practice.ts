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
