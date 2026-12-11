# Grading

How the app decides whether an answer is right and explains what is wrong, and how each grader is measured.
Status of each part is in [Plan and status](#plan-and-status). Issues: milestone **Grading**.

## Why grading is its own module

Most practice items have an answer key (choice, fill-in, dictation, translation, error correction). Until now
every non-exact answer to a text item went to Claude, and when the model was unavailable (no credit, daily
spend cap) the learner got a generic message and the expected sentence. Two problems follow:

- **Cost and availability.** A model call for a one-word agreement slip is wasteful, and grading quality
  collapses whenever the provider is down or the budget is spent.
- **Feedback quality without a model.** A string comparison says *that* the answer differs, not *what* is
  wrong or *why*.

Most errors on closed items are form errors on a word the learner already chose correctly: gender or number
agreement, the wrong person of the right verb, *avoir* instead of *être*, a missing accent, *le* for *la*.
A French lexicon with morphology can name these exactly, offline, at no cost, and the same way every time.
A model is still needed where judgement is needed: free writing, and answers that may be valid paraphrases
the key does not list.

## Principles

1. **Cheapest reliable grader first.** Answer key, then the offline analyzer, then a model only when the
   offline analyzer is unsure or the item is free writing.
2. **The offline analyzer only claims what it can prove.** It explains an edit only when the lexicon shows
   the two words are forms of the same lemma (or the same word with different accents, or a known pattern
   like the auxiliary). Anything else is reported as "unsure" and handed to the model, or shown as a plain
   comparison with "your answer may still be correct; report it".
3. **Same pipeline, same validation.** Offline errors go through the attempt state machine and the same
   checks as model proposals (the quoted fragment must be in the learner's answer) before anything is written.
4. **Learner text never reaches a provider that may train on it.** Any new hosted model must have a
   contractual no-training term, and `/privacy` must be updated before it receives learner text.
5. **Numbers only from eval runs.** A grader is chosen on metrics from `npm run eval` reports committed to
   this repo, never on reputation or a vendor benchmark.

## Routing

| Item | Grader | Model call |
| --- | --- | --- |
| Choice (MCQ, reading, listening) | Answer key | Never |
| Dictation | Answer key, ignoring punctuation and capitals (they cannot be heard); the offline analyzer adds the explanations it can prove | Never |
| Closed text item, exact match | Answer key | Never |
| Closed text item, offline analyzer **confident** | Offline analyzer | Never |
| Closed text item, offline analyzer **unsure** | Model, when available | Yes |
| Same, model unavailable | Verdict "not matched", the edits the analyzer did explain, the word-by-word comparison, half-weight evidence | No |
| Short writing, TCF tasks | Word-range checks, then model | Yes |

"Confident" and "unsure" are defined in [Offline analyzer](#offline-analyzer). Mastery evidence weights stay
as they are: full weight for a key match, a confident offline result or a model result, half weight for the
unavailable-model fallback.

## Offline analyzer

Location: `src/lib/grading/` (pure, no I/O): `offline.ts` (alignment and classification), `morphology.ts` (the
form table), `index.ts` (`gradeOffline`, the entry point the attempt pipeline and the eval runner share).
Inputs: the learner's answer and the item's accepted answers (a fill-in is compared as the whole sentence,
blank filled in). Output: a proposal in the same shape as a model evaluation, plus `confident`.

### Steps

1. **Pick the closest accepted answer** and align it with the learner's answer word by word (LCS, case and
   punctuation ignored, accents kept, elided forms such as *l'* and *j'* as their own word).
2. **Group the differences into edits:** a run of the learner's words replaced by a run of the key's words,
   a missing run, or an extra run.
3. **Classify each edit** with the lexicon:

| Class | Test | Category | Example explanation |
| --- | --- | --- | --- |
| Auxiliary | A form of *avoir* where the key has *être* (or the reverse), followed by a past participle | grammar | "“aller” forms the passé composé with “être”, not “avoir”: “sommes allés”." |
| Person | Same verb and tense, another person; or the infinitive where the key conjugates | grammar | "“allons” is the form of “aller” that goes with nous (present)." |
| Participle / infinitive | Same verb; infinitive where the key has the past participle after an auxiliary, or the reverse | grammar | "After “ai”, use the past participle “mangé”, not the infinitive “manger”." |
| Agreement | Same adjective, participle or noun; only gender and/or number differ | grammar | "The adjective agrees with the noun: “grande” (feminine singular)." |
| Determiner | Same kind of determiner (definite, indefinite, possessive, demonstrative) in another gender/number, or the form before a vowel | grammar | "“maison” is feminine, so it takes “la”." / "Before a vowel sound, “ma” becomes “mon”: “mon amie”." |
| Contraction | *à le*, *à les*, *de le*, *de les* for *au*, *aux*, *du*, *des* | grammar | "“à le” always merges into “au”." |
| Elision | *je*, *le*, *de*… not shortened before a vowel, or shortened where they should not be | spelling | "Before a vowel sound, “je” becomes “j'”." |
| Negation | Missing *ne* / *n'* | grammar | "French negation has two parts: “ne … pas”." |
| Homophone | Two different words with the same pronunciation in Lexique (not forms of one word) | spelling | "“est” (is, from être) and “et” (and) sound the same. Here it is “est”." |
| Hyphen | The same words with or without hyphens | spelling | "The verb and the pronoun after it are joined with a hyphen: “allez-vous”." |
| Accent | Same letters once accents are removed | spelling | "Watch the accents: “hôpital”." (or, for *a/à*, *ou/où*: different words) |
| Misspelling | Learner word is not in the lexicon and is within 2 edits of the key word | spelling | "Check the spelling: “pourrai”." |
| Other | Different word, tense or mood, word order, missing or extra word | none | (unsure) |

When two forms of one word sound the same (*manger* / *mangé* / *mangez*), the explanation says so: in
dictation that is the whole difficulty. Meanings for homophones come from a short curated list of the grammar
words learners confuse most (`grading/homophones.ts`: *a/à*, *et/est*, *son/sont*, *ces/ses*…), then from the
English gloss in the app's word list. Forms of the same word that sound alike but differ in tense or mood
(*mangerai* / *mangerais*) stay *unsure*.

4. **Decide confidence.** The result is **confident** when every edit has a class other than *Other*, there
   are at most 3 edits, and at least 60% of the words match (hyphenated words counted by their parts). Different lemmas, a different tense, a
   different word order or a missing content word stay *unsure*, because a learner can write a correct
   translation that the key does not list (*dans le parc* for *au parc*).
5. **Write the proposal:** one error per classified edit (`original` = the learner's words, `correction` =
   the key's words; a missing word is anchored to the next word, so the fragment is always the learner's
   own), an English explanation from a template, a hint that does not give the answer, and a concept key when
   the class maps to one (`orthographe_accents`, `accord_adjectifs`, `pp_agreement`, `pc_auxiliary`). It then
   goes through `validateEvaluation` like a model proposal; any fragment that fails validation makes the
   result unsure. Stored with `source: "deterministic"`, provider `offline:v1`; the feedback chip reads
   "No AI: answer key + French dictionary".

Explanations are templates in plain English so they work for A1 learners, and name the rule rather than
the grammar term where possible.

### Lexicon data

`src/lib/content/morph/forms.json` is a form table derived from **Lexique 3.83** (New, Pallier et al.,
http://www.lexique.org, CC BY-SA 4.0): every form of the lemmas in the app's word list, of every grammar word,
and of every other lemma seen at least once per million words in books. That is 19,735 lemma entries and
82,560 forms, about 2.8 MB (570 KB gzipped). Each form has its lemma, part of speech, gender, number and verb
features and Lexique's pronunciation code (for homophones); a noun form whose gender Lexique leaves blank takes
it from the lemma's other forms. Built by
`scripts/grading/build_morph.py` from the same file the vocabulary build downloads; its licence notice is in
the folder's README, and it is credited on `/credits`. Only the server loads it, on first use.

### What it does not do

- It never judges free writing; it never says an answer is wrong because of a word the key does not use.
- It does not explain tense or mood choices (*passé composé* vs *imparfait*, indicative vs subjunctive,
  future vs conditional), prepositions, pronoun choice or word order; those go to the model.
- A misspelling is only claimed for a word that is not in the table, so a rare real word one letter away
  from the key's word would be called a misspelling. The table keeps every lemma seen at least once per
  million words to make this unlikely.
- It does not produce a score range or an NCLC estimate.

## Evaluation

`npm run eval -- --grader <grader> [--provider mock|anthropic] [--model <id>] [--allow-spend]` runs the fixed
set (`evals/feedback/cases.v1.json`, see its README) through the same code the app uses (`lib/eval/runner.ts`:
answer key, `gradeOffline`, `analyzeWithModel` with its validation and telemetry, in a throwaway in-memory
database) and writes `evals/feedback/reports/<date>-<grader>[-<model>].json` (per-case results) and `.md`
(summary). Reports are committed. The report records the commit, marked `+dirty` when the code differed.

### Graders compared

| Grader | What runs | Cost |
| --- | --- | --- |
| `offline` | Answer key + offline analyzer only: what a learner gets with no model (unsure answers keep only the edits it explained). Writing cases are not graded. | Free |
| `model` | Answer key, then the model for every other answer | Paid |
| `routed` | The production routing above: offline when confident, the model otherwise | Paid, less |

`--provider mock` runs `model` or `routed` against the local stand-in, to check the runner; its numbers say
nothing about quality and are not committed. Small hosted models will be added as providers (#47).

Paid runs need `--allow-spend`; the runner prints the case count and a cost estimate first and records the
actual tokens and cost from `model_runs`.

### Answer keys in the set

Translation cases carry `exercise.acceptedAnswers`, written **from the English prompt only**, without seeing
the learner response or the labels, the way an item author writes a key. So a correct response that the key
does not list is a real test of whether a grader marks valid French wrong.

### Reported numbers

All metrics in `evals/feedback/README.md`, each with its counts, plus:

- **Offline coverage:** share of non-exact closed answers the offline analyzer handled confidently, and its
  false-correction rate on those.
- **Latency:** p50/p95 per call. **Tokens and cost:** total and per case.
- **Label status:** how many cases are `teacher_reviewed` (0 today). Until a teacher reviews cases, every
  report says the labels are the author's, and no number is described as agreement with teachers.

### First results

[`evals/feedback/reports/2026-12-11-offline.md`](../evals/feedback/reports/2026-12-11-offline.md). The labels
are the author's (0 of 57 teacher-reviewed). Of the 36 closed answers that differ from every key, the offline
analyzer explained 11 by itself (30.6%), with every labeled error on those found, correctly fixed, and no
false correction. The other 25 go to the model in production: they are mostly tense and mood (subjunctive,
*si* clauses, conditional), pronouns, relative pronouns, prepositions and word choice, which this set
deliberately concentrates on; beginner items lean towards the form errors the analyzer covers, but no learner
data measures that yet.

Limits of the set as it stands:
- Every correct response in it matches its key exactly, so it does not yet test whether a grader marks an
  unlisted correct paraphrase wrong.
- It has no dictation cases, so homophones and hyphens are covered by unit and integration tests
  only.
- A paid run (`model`, `routed`) has not been made.

## Small models and training our own

Checked 2026-12-11. Sources are linked; re-check before relying on any of them.

- **Claude Haiku** is already the grading model: the smallest current Claude model, at $0.10 / $0.50 per
  million input/output tokens.
- **Rule-based checkers.**
  - [Grammalecte](https://grammalecte.net/) (French, GPL 3, v2.3.0 of Dec 2025, maintenance handed to a new
    team in 2026). Shipping it to browsers is distribution under GPL; running it server-side is not, but it is
    Python. A candidate for flagging errors in free writing, later.
  - [LanguageTool](https://github.com/languagetool-org/languagetool) (LGPL). It needs a Java server with
    several GB of RAM. The [public API](https://dev.languagetool.org/public-http-api) is rate-limited
    (20 requests/min) and keeps submitted text, so it is not used for learner text.
- **French correction models on Hugging Face.** The two found are weak:
  [a spelling and punctuation T5](https://huggingface.co/fdemelo/t5-base-spell-correction-fr), and
  [a Lang-8 T5](https://huggingface.co/PoloHuggingface/French_grammar_error_corrector) whose card says it
  fails beyond 10 words. Neither explains its corrections.
- **Small hosted models that do not train on inputs.** These are candidates for the `anthropic` slot in the
  eval, through an OpenAI-compatible adapter:
  - [Groq](https://console.groq.com/docs/legal/services-agreement): no training on inputs by contract.
  - [Mistral](https://docs.mistral.ai/inference/pricing): Ministral 3 3B at $0.10 / $0.10 per million tokens,
    with training opt-out to be switched off.

  Each needs an account and key, and a `/privacy` update before production use.
- **In-browser models (WebLLM).** Qwen3-0.6B needs about 1.4 GB and Ministral 3B about 2.9 GB of GPU memory.
  That is too heavy for phones and a first visit, and their accuracy on learner French is unmeasured.
- **Training our own: not now.**
  - There is no French learner corpus with error annotations under a licence we can use. TCFLE-8 has scores,
    not errors, and is for research.
  - There are no GPUs in the deployment.
  - What learners need most is an explanation, which correction-only models do not give.

  Revisit when real learners (with consent) and teacher-reviewed eval cases exist, starting with a small model
  fine-tuned on corrections the offline analyzer cannot explain.

## Plan and status

1. [x] **Offline analyzer** (`src/lib/grading/`, morph data, routing in `services/attempts.ts`,
   feedback UI shows its explanations). Issue: #46.
2. [x] **Eval runner** with `offline`, `model` and `routed` graders, blind answer keys, committed reports.
   Issue: #13. Still to do: a paid `model`/`routed` run, and cases with correct paraphrases the key omits.
3. [ ] **Small-model comparison**: OpenAI-compatible adapter, runs on Groq and Mistral, pick the cheapest
   grader whose metrics match Haiku's within the reported counts. Needs the accounts. Issue: #47.
4. [ ] **Grammalecte for free writing**, server-side, if the eval shows it adds recall without false
   corrections.
