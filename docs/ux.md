# UX and visual design

TCF Coach is a study tool for adults. The interface has one job: keep the learner moving to the next useful thing
with as little friction as possible.

The design system started from the [ui-ux-pro-max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) skill.
Its `--design-system` search for "language learning education app adult focused practice" recommended the style
and palette below. Two of its suggestions were not used:

- **Typography:** the first match was a children's pairing (Baloo 2 / Comic Neue). A narrower search gave the
  readability-focused pairing used here.
- **Page pattern:** it proposed a landing-page structure, which does not fit app screens.

## Problems fixed (from a phone-width audit)

| Before | After |
|---|---|
| Today showed 7 cards of equal weight (path, words, session, reviews, errors, writing, estimates), with no clear next step | One "Today's plan" card holds the plan and a single primary button (Start / Continue). Words and the path are secondary cards, and everything else moved to Practice or Progress |
| A session was one ~6,900 px page: the full lesson, then every question stacked below | **Focus mode**: the lesson is split into short cards, and the questions come one at a time. The navigation is hidden and a progress bar sits on top |
| Lesson rules were walls of plain text with French mixed in, at a large size across a wide line | Each rule is a card with a heading, at most ~70 characters per line. French is highlighted and plays on tap, and lists of "word (meaning)" become a small glossary grid. Lesson text marks French with `{…}` and gives each rule a `# Title` (checked by `check-curriculum`: removing the markup gives the original text back) |
| Rule bodies were one long paragraph each, with every example inline | A lead line states the rule, then one bullet per example once there are three or more, then an optional note. Some titles are questions ("Is the final consonant heard?") when the card answers a real doubt or a choice; titles of form lists stay plain, and at most half of a lesson's titles are questions |
| Reopening a session after the quiz had started dropped the lesson's cards; the reflection and beginner writing tasks were French-only | The lesson's cards always stay in the session (the outline still lists them; resuming goes to the first open question). Below B1, instructions and task statements are in English: the reflection asks in English, A1–A2 writing tasks show the task in English under the French with an English checklist, and the generation prompt (generate-v3) asks for English instructions at A1–A2. French stays where it is the material itself |
| An open session kept showing content planned before a fix (the French reflection); a missed question could not be tried again | Items not yet attempted are refreshed from the current content when a session loads (answered items never change). Below B1 the French instruction next to each question is hidden. A missed closed item has "Try again": graded in the browser against the revealed answers and not recorded, so the first answer stays the evidence and still comes back in reviews. The summary offers "Try these again now" for everything missed |
| Every 30–45 minute session ended with a required "what did you learn?" reflection (French below B1 at first, then a 3-word minimum) that held the session open | No reflection step (planner-v4). The summary offers one optional line, "Anything to remember for next time?", saved to the session and shown on Today next time. Old sessions' reflections are hidden and never block completion |
| A wrong written answer showed "Expected: A / B" plus, when the model was off or over budget, the offline grader's template text under an "AI feedback" label | A word-by-word comparison with the closest accepted answer (your extra words struck through, missing ones in green; other accepted answers below). The chip names the grader honestly ("AI feedback", "No AI: compared with the answer key", "Checked with the answer key"), and on answer-key items the offline grader's template comments are hidden. A translation far from every answer gets a tip to translate the sentence, not answer it; the label reads "Translate into French" |
| A wrong answer to a closed item waited for the model, or got no explanation when the model was off | Mistakes the French dictionary can prove (auxiliary, verb person, agreement, articles, elision, missing *ne*, accents, misspellings, homophones such as *et/est*, missing hyphens) are explained at once with a plain-English rule under "No AI: answer key + French dictionary"; only other differences go to the model (`docs/grading.md`) |
| A dictation with every word right but a lowercase first letter or a comma for a full stop was "Not quite", and "Why:" repeated the sentence | Punctuation and capitals do not count in dictation (they cannot be heard); under a dictation the panel gives the meaning ("It means: …") without a "Why:" label |
| All practice came after the whole lesson | Each practice item names the rule it checks. Only a few rules (the lesson's key points and classic confusions; at most 2 per lesson, 3 with 6+ rules, marked `check: true`) offer a quick check: a compact "Check yourself" button that opens the bare question under the rule and collapses again, showing ✓/✗ once answered. The rest, plus any skipped check, form the final quiz, which always keeps at least four questions |
| Questions reused the card's own examples as options ("which word has "wa": vous / moi / beau / lait") | Questions test transfer with new words and sentences; every wrong option is a specific learner mistake (look-alike spelling, minimal pair, English transfer, wrong mood or agreement); 3–4 options; the explanation says why the tempting option is wrong |
| The session outline listed "Choose the answer" eight times | The outline shows the lesson cards by their titles and each question by its own prompt, with its type and result underneath. A segmented bar shows how many lesson cards are left, with Back and → / Enter to move |
| After answering, the learner scrolled to find the next question | A coloured feedback area (green / red) shows the verdict, the expected answer and *why*, then a focused **Continue** button |
| 7 nav links, a mode badge, the guest label, Account and Sign out filled a phone's top bar | 5 sections: Today / Path / Words / Practice / Progress. Desktop has a fixed sidebar (due badges, today's goal, account; an icon rail on tablets) with content centred in a column of at most 1,320 px; phones show a top bar and a bottom tab bar |
| Onboarding was one long form with 11 fields and 4 confidence sliders | A 3-step wizard: starting level → daily time and exam date → name and languages. The starting level sets the initial confidence |
| Every desktop page was one narrow centred column | Pages use two columns: the main task on the left, a rail of goal, words, weak spots and what's next on the right |
| Reviews, words and errors lived on separate pages | Today lists them in the plan. The Practice hub holds past mistakes, TCF writing and the error library |

## Interaction rules

- **One primary action per screen.** It is full width on phones and keeps keyboard focus, so **Enter** continues.
- **Keyboard:**
  - In exercises, **1–4** pick an option and **Enter** checks the answer.
  - On word cards, **Space** reveals the meaning and **1–4** rate it.
  - Every control has a visible focus ring.
- **Feedback is immediate and explains itself.** Every graded answer shows a verdict and an explanation. Word
  ratings show when the card comes back ("Good · 1 d").
- **Optimistic where it is safe.** A word rating moves to the next card at once, and the save happens in order
  in the background. An error shows if it fails.
- **Listening plays itself.** Dictation and listen-and-choose items play once on arrival, with **Play** and
  **Slower** buttons to replay. Without a French voice, the text is shown instead.
- **The lesson stays reachable.** On desktop a session has a side panel with two tabs: the outline (every step, with results, click to jump) and the lesson notes. On phones "Lesson notes" opens a drawer.
- **Exit is always one tap away.** In focus mode, the × saves and leaves, and "Report a problem" stays available.

## Visual system

Tokens are in `src/app/globals.css`, with light and dark values. Text contrast is at least 4.5:1.

| Token | Light | Use |
|---|---|---|
| accent | `#4F46E5` | Actions, current step |
| good | `#15803D` | Correct, progress, completed |
| bad | `#B91C1C` | Mistakes only |
| warn | `#A14A04` | Notes, streak |
| bg / surface / surface-2 | `#F5F6FB` / `#FFFFFF` / `#EEF0F7` | Page, cards, inputs and chips |

- **Type:** **Lexend** for headings (designed for reading ease) and **Source Sans 3** for body text. Both are
  self-hosted at build time by `next/font`, so the browser never contacts Google. Body text is 16 px or larger, and
  French prompts are 24 px.
- **Shape:** 16 px rounded cards with a soft shadow. Buttons and options have a 44 px minimum touch target.
- **Icons:** simple stroke SVGs drawn for the app (`components/icons.tsx`). No emoji are used as icons.
- **Motion:** short rises (220 ms) for new content. `prefers-reduced-motion` turns them off.
- **Streak:** consecutive days with at least one graded answer or word review, computed from existing records
  (`domain/streak.ts`). Nothing extra is tracked.
