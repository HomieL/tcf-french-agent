# Feedback evaluation set

`cases.v1.json` is the fixed set used to measure how well the app corrects French answers and writing.
The format and its consistency checks are in `src/lib/eval/feedback-set.ts`, scoring in
`src/lib/eval/scoring.ts`. `npm test` fails if any label is inconsistent.

## Provenance and label status

The texts and labels are synthetic: they were written for this project, not taken from learners, exams
or textbooks. Every case starts as `author_labeled`. A case becomes `teacher_reviewed` only when a French
teacher has checked it; record their name (or initials) and the date in `review`. A report must say how
many of its cases were teacher-reviewed. Rubric scores (`rubricScore`, out of 20) stay `null` until a
teacher has scored the text, so rubric agreement is not claimed before then.

## What each case holds

- `exercise.acceptedAnswers` (translation and correction cases): the answer key. Keys were written from the
  English prompt alone, without seeing the response or its labels, the way an item author writes one, so a
  correct response the key does not list tests whether a grader marks valid French wrong.
- `response`: the learner text the model will grade.
- `labels.errors`: every language error. `span` must occur exactly once in the response. `correction`
  replaces the span. `fixes` lists fragments that show a correct fix in the corrected text (defaults to
  the correction), so a model may quote a shorter or longer span and still count.
- `labels.correctSpans`: correct fragments a careless corrector might flag (traps).
- `labels.ignoreSpans`: fragments that are neither right nor wrong to flag, e.g. an injected instruction.
- `labels.errors: null` means the case is not scored for errors (e.g. the answer is not in French).
- `labels.isCorrect` / `labels.taskCompleted`: `null` when not meaningful.

## Running it

`npm run eval -- --grader offline` (free) or `--grader model|routed --provider anthropic --allow-spend` (paid).
Reports go to `reports/`; see `docs/grading.md` for the graders and how to read a report.

## Metrics (all reported with their counts)

| Metric | Definition |
| --- | --- |
| Error recall | labeled errors whose span overlaps a predicted error / labeled errors |
| Correction accuracy | found errors whose predicted correction leaves one of the label's fixes / found errors |
| False correction rate | predicted errors matching no label / predicted errors |
| Clean-response flag rate | error-free responses with at least one predicted error / error-free responses |
| Trap flag rate | trap fragments flagged / trap fragments |
| Verdict and task agreement | predicted `isCorrect` / `taskCompleted` equal to the label |
| Unsupported-claim rate | claims dropped by validation (did not quote the learner) / claims made |
| Rubric | teacher-scored texts only: share whose estimated range contains the teacher score, midpoint MAE |

## Adding or changing a case

Edit the JSON, run `npx vitest run tests/unit/feedback-set.test.ts`, and fix what it reports. Do not
edit a case to make a model's result look better; add a new case instead. Bump `version` (and the file
name) when existing labels change, so old reports stay comparable to the set they were measured on.
