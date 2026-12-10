# Content quality: is it worth learning?

This document asks two questions of the learning content. Do the words cover the French a TCF Canada
candidate actually reads? Do the lessons progress step by step? Every number here comes from the scripts in
`scripts/quality/` and can be reproduced. The texts are fetched again from the URL lists. They are not committed,
because they are third-party content.

## The yardstick: authentic texts

Two corpora were collected with `scripts/quality/fetch_corpus.py`. Only prose lines are kept: lines of six words or
more, so menus and buttons are left out.

| Corpus | Documents | Words | Sources |
|---|---|---|---|
| **Main** (`corpus-urls.txt`) | 94 | 62,083 | quebec.ca: health, housing, work, education, family, transport (59); ontario.ca in French (25); Wikinews (6); Vikidia (4) |
| **Held-out test** (`corpus-test-urls.txt`) | 31 | 12,110 | quebec.ca topics absent from the main corpus: justice and civil status, business, culture, tourism |

The corpora lean towards public-service writing. That is the kind of text a newcomer and a TCF reader must handle:
notices, forms, eligibility rules, health information. It is not everyday conversation.

Some sources could not be used:
- canada.ca timed out from the build machine.
- Radio-Canada's news feed is marked for personal use only.
- Wikinews rate-limited the crawler after a few articles.

## Vocabulary coverage

*Coverage* is the share of the running words in the texts that a learner knows. Words not found in the
dictionary, such as names and acronyms, are left out of the count. Grammar words count as known, because the
lessons teach them. Reading research commonly cites about 95% coverage for adequate unassisted comprehension,
and 98% for comfortable reading.

Coverage once all the words up to each level are known:

| Word list | A1 | A2 | B1 | B2 |
|---|---|---|---|---|
| Before the supplement, main corpus | 78.1% | 84.6% | 90.5% | 91.5% |
| Before the supplement, held-out corpus | 75.5% | 82.2% | 88.6% | **89.8%** |
| With the life-in-Canada supplement, held-out corpus | 75.5% | 82.6% | 91.6% | **93.9%** |
| With the supplement, main corpus (in-sample, optimistic) | 78.1% | 85.4% | 94.1% | 97.1% |

Grammar words alone cover 53.1% of the main corpus.

**Is FLELex the right basis?** A list of the same size chosen by general frequency alone covers 88.0% of the main
corpus. The FLELex-based list covers 91.5%. Choosing by textbook level is the better starting point.

**What was missing.** The most frequent uncovered words were the vocabulary of public services:
- *renseignement*, *admissible*, *prestation*, *subvention*, *délai*;
- *règlement*, *dépistage*, *coordonnées*.

FLELex is built from textbooks, which rarely use them. `scripts/quality/simulate_supplement.py` estimated the
gain before any word was added: it picks missing words on one half of the main corpus and measures on the other
half.

| Words added | Coverage on the other half |
|---|---|
| 0 | 91.4% |
| 100 | 94.1% |
| 200 | 94.9% |
| 300 | 95.3% |
| 500 | 95.3% |

The gain stops at about 300 words, so about 300 were the target.

397 candidates appeared in at least two documents. 387 of them had a dictionary entry and a gloss. Reviewers
dropped 21, for example Québec-only institution names (*cégep*), narrow medical terms (*cirrhose*) and acronyms.
After review and de-duplication, **365 words** remain: 24 at A2, 176 at B1 and 165 at B2.

On the held-out corpus, the supplement raises B2 coverage from 89.8% to 93.9%. It falls short of 95% on these
specialised topics. Deeper domain vocabulary, such as legal terms, is left to reading practice.

**Words that are not worth it.** Before the supplement, 42 core words never appeared in the corpus and were also
rare in general French (fewer than 3 per million words). Most are still sensible, for example *citoyenneté*. The
corpus has no canada.ca pages, which is why it does not appear. So the list was missing words much more than it
contained useless ones.

## A bug found along the way

FLELex's TreeTagger version lemmatises some invariable nouns ending in *-s* wrongly (*mois* becomes *moi*, *cours*
becomes *cour*, *fils* becomes *fil*), so those words were missing from the list. The level-fit check below
revealed it. The build now fills them in from FLELex's CRF version. It only takes nouns ending in *-s*/*-x* that
are common in general French, which recovered *fils*, *mois*, *sens*, *cours*, *héros* and *fonds*. Their examples
were checked by hand: *Sens ça !* and *Cours vite !* are verbs, so they were rejected.

## Do the lessons progress step by step?

`scripts/quality/level_fit.py` counts, in each lesson's examples and answers, the words a learner cannot know yet:
words outside the grammar words, outside the core words up to the lesson's level, and outside the vocabulary of
this and earlier lessons.

| Level | Mean share of unknown words | Worst lesson |
|---|---|---|
| A1 | 0.9% | 7.2% (`a1_se_presenter`: country names and spelled letters) |
| A2 | 1.3% | 7.8% (`accord_adjectifs`: *spacieux*, *rénover*) |
| B1 | 1.1% | 2.8% |
| B2 | 1.5% | 3.3% |

Most of the flagged items are names (*Louis*, *Chine*, *Sophie*), which are false positives. The lessons stay
within what the learner has met, with a margin.

## Reviews

| What | How | Result |
|---|---|---|
| Lessons (63) | One writer and one separate reviewer per level, plus structural checks (`check-curriculum`) | Fixes listed in PR #36 |
| Core words, auto-built | Five review sheets, every word and both examples | 1,746 glosses, 499 levels, 62 displays, 20 genders and 5 parts of speech fixed; 63 words dropped; 1,034 examples rejected. Totals include the supplement. |
| Examples | Frozen to those reviewers saw | A rebuild never adds an unreviewed sentence |

**Final word list:** 3,956 words.

| Level | Words |
|---|---|
| A1 | 1,469 |
| A2 | 693 |
| B1 | 1,130 |
| B2 | 664 |

97.4% of the words have a native-speaker recording, and 92.4% have a reviewed example.

## Grammar checker: LanguageTool

LanguageTool 6.6 is an open-source, rule-based checker, so it gives a judgement independent of the AI reviews. It
ran on a local server, because the public API forbids automated batch use. `scripts/quality/export_french.ts`
exports every sentence the app presents as correct French, and `scripts/quality/languagetool.py` checks them:

- lesson examples;
- lesson answers (blanks filled in);
- exercise-bank answers and reading passages;
- writing prompts;
- the example sentence of every word.

The deliberately wrong sentences of "correct the error" items are left out.

| Pass | Sentences | Flags |
|---|---|---|
| First | 7,729 | 217, in 210 sentences (2.7%) |
| Final, after the fixes below | 7,698 | 195, in 189 sentences |

Every flag was triaged by hand.

**Real problems it found:**
- **A broken exercise-bank item.** *« Je te ___ (envoyer) le document »* forces *te enverrai*: the answer must
  elide, giving *t'enverrai*. The first rewrite, *« Je ___ »*, had the same flaw, which the second pass caught.
  The item now uses a subject that does not elide. A new check (`forcesWrongElision`) blocks this pattern in the
  lessons and the bank, and found no other case.
- **16 word examples.** Spoken contractions shown as models (*T'as peur ?*, *T'es mon pote*), non-standard usage
  (*j'ai été à la galerie*, *sans défenses*, *tout oreilles*), and odd or literary sentences. They are rejected in
  `scripts/vocab/review/LT.json`.
- **19 accepted answers that differed from another only in punctuation.** They added nothing, because the checker
  ignores punctuation, and they showed weaker punctuation under "Also accepted". They were removed, and
  `check-curriculum` now rejects them.
- **A note inside French text.** *J'ai pas le temps. (informal speech)* put an English note into the French, which
  the voice would read aloud. The note moved to the translation.

**Final flags, all reviewed:**

| Kind | Count | Verdict |
|---|---|---|
| Style and repetition rules (*pendant* → *durant*, *où* → *lequel*, numbers in letters, repetition across the batched sentences) | 143 | Not errors |
| Place and personal names flagged as spelling (*Moncton*, *Gagnon*) | 18 | Not errors |
| Optional commas | 12 | Not errors |
| Grammar rules | 22 | No errors left. One is deliberate: *J'ai pas le temps* is an example of informal speech, labelled as such. The other 21 are false positives, for example *si + imparfait → conditionnel* read as a future, *Il a témoigné.*, *Mieux vaut renoncer.* |

**A pipeline bug found by the same audit.** A scan for stray control characters showed that the vulgar-gloss
filter in `build_vocab.py` contained a literal backspace character instead of the regex `\b`. As a result, it had
never matched anything. The reviews had already caught every such gloss: fixing the filter changed no output, and
a unit test checks for offensive glosses.

## Not done yet

- **Teacher review** (#34). Apart from the rule-based LanguageTool pass, all review so far is automated.
- **Spoken French.** The corpora are written texts. Listening material needs its own yardstick.
