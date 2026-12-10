# Vocabulary

The learning-path lessons teach about 700 words. B2, the level the NCLC 7 target calls for, needs roughly
3,500–4,000. The core vocabulary closes that gap: **3,956 words graded A1 to B2**. That includes a
365-word life-in-Canada supplement, the words of public-service texts that textbooks lack. Each word has English
glosses, a native speaker's recording (97% of words) and a reviewed example sentence by a native speaker with its
translation (92%). Learners study the words as spaced-repetition flashcards on `/words`. How well the list covers
real texts is measured in [content-quality.md](content-quality.md).

## How learners meet words

- **Lesson words.** When a lesson is first taught, its vocabulary becomes cards, due the same day.
- **Core words.** On `/words`, "Learn 10 new words" adds the next words in order: by level, and within a level
  by how common the word is in general French. A word whose head word the learner already has, for example from
  a lesson, is skipped. The limit is 20 new core words per local day.
- **Levels open as the learner progresses.**
  - A beginner only gets A1 words until their lessons reach A2.
  - Levels the learner was placed past at onboarding count as known.
  - The rules are in `src/lib/domain/vocab.ts`.
- **Reviews.** The learner listens, recalls the meaning, reveals the answer and rates it Again, Hard, Good or
  Easy. FSRS, the same scheduler as error reviews, sets the next due date. A word rated Again comes back once
  more in the same round.

## Sources

The table covers every source I evaluated. The last four rows are not used, for the reasons given.

| Need | Source | Licence | Decision |
|---|---|---|---|
| Which words, at which CEFR level | FLELex (CENTAL, UCLouvain): frequencies of 14,236 lemmas per CEFR level in French-as-a-foreign-language textbooks | CC BY-NC-SA 4.0 | **Used.** It is the only open list graded by level for FFL. Non-commercial: see below. |
| Part of speech, gender, general frequency | Lexique 3.83 | CC BY-SA 4.0 | **Used** |
| English glosses | WikDict fr-en (built from Wiktionary) | CC BY-SA 4.0 | **Used, then reviewed.** The raw glosses are noisy. |
| Example sentences | Tatoeba: sentences owned by native French speakers that have an English translation | CC BY 2.0 FR | **Used.** 290,000 usable sentences; 95–98% of words have at least one. |
| Word audio | Lingua Libre: about 440,000 French recordings on Wikimedia Commons | CC BY-SA 4.0 | **Used.** Played from Commons with the speaker credited. |
| Sentence audio | Tatoeba audio | Per speaker: mostly CC BY-NC or no licence; about 2,000 recordings are CC BY-SA | **Not used.** Too few are reusable, so sentences use the browser's voice. |
| Word lists | "5000 most common French words" Anki decks | Built from a copyrighted frequency dictionary | **Not used** |
| Word lists | Beacco's *Niveau A1/A2/B1/B2 pour le français* référentiels | Copyrighted books | **Not used** |
| Word lists | Duolingo, Memrise, Babbel | Closed | **Not used** |

**Licence note.** The derived data is split into three files, so that each keeps its source's terms:

- `src/lib/content/vocab/words.json`: CC BY-SA 4.0, from Lexique, WikDict and Lingua Libre;
- `levels.json`: CC BY-NC-SA 4.0, from FLELex;
- `examples.json`: CC BY 2.0 FR, from Tatoeba, with each sentence's id and author.

The app is free and non-commercial. If that ever changes, `levels.json` must be rebuilt from Lexique frequencies
alone, which is less accurate pedagogically, or FLELex must be licensed. Attribution is on `/credits` and on
every card.

## Build

The build script is `scripts/vocab/build_vocab.py`. It uses only the Python standard library and reads data files
passed as arguments, never code. The inputs are:

```
flelex/FleLex_TT.csv                https://cental.uclouvain.be/cefrlex/static/resources/fr/FleLex_TT.csv
lexique/Lexique383/Lexique383.tsv   http://www.lexique.org/databases/Lexique383/Lexique383.zip
wikdict/fr-en.sqlite3               https://download.wikdict.com/dictionaries/sqlite/2_2026-06/fr-en.sqlite3
tatoeba/*                           https://downloads.tatoeba.org/exports/ (per_language/fra/fra_sentences_detailed,
                                    per_language/eng/eng_sentences, per_language/fra/fra-eng_links,
                                    user_languages.tar.bz2)
linguallibre/titles.txt             French recordings of the word list, queried from the Lingua Libre SPARQL
                                    endpoint (https://lingualibre.org/bigdata/namespace/wdq/sparql)
```

Run `python -I -X utf8 scripts/vocab/build_vocab.py <data-dir> src/lib/content/vocab`. The steps are:

1. **Assign a level.** A word belongs to the first CEFR level whose textbooks use it more than 10 times per
   million words. Words FLELex places at C1/C2 move to B2 only if they are common in *books*. Film subtitles were
   not used for this step, because they over-represent slang and insults.
2. **Filter.** The script drops:
   - grammar words, which the lessons teach;
   - a block list of vulgar and offensive words, plus glosses containing vulgar English;
   - words rare in general French (less than 1 per million words).
3. **Pick one card per lemma.** It uses the part of speech taught earliest. Nouns get their gender, taken from the
   base form or, when that is blank, from the plural; other forms are never used, since *chatte* is filed under
   *chat*. Nouns are shown with *un/une* so that elision before h is never guessed.
4. **Choose examples.** Sentences must be 3–10 words long and written by native speakers. They are ranked by:
   - whether the word cannot be read as another word (*joue*: noun, or a form of *jouer*?);
   - then whether every other word in the sentence is at or below the word's level;
   - then length.
5. **Attach audio.** It uses the most prolific speaker who recorded the word, for consistent quality.

## Review

The automatic data is not trusted as is. Five review passes, one per sheet (A1 first half, A1 second half, A2,
B1, B2), checked every word and both of its examples. They wrote `scripts/vocab/review/<sheet>.json`:

| Correction | Count | Examples |
|---|---|---|
| Glosses fixed | 1,528 | Rare or wrong senses listed first (*autour* "goshawk", *accord* "chord"); false friends (*assister*, *supporter*, *actuel*, *large*); Québec senses (*dîner* = lunch, *galerie* = porch, *tantôt*) |
| Levels moved | 133 | Everyday words moved earlier (*poulet*, *jupe*, *médicament*); literary or historical words moved later |
| Displays fixed | 55 | Pronominal verbs (*se souvenir*); plural-only nouns (*les vacances*) |
| Genders fixed | 6 | |
| Words dropped | 42 | Offensive words; slang that misleads in Canada; archaic, military or nobility words; fillers |
| Examples rejected | 964 | Sentences that use a homograph, not the word itself; mistranslations; unnatural French; violent, sexual or stereotyping content |

The life-in-Canada supplement had its own two review sheets, S1 and S2. Reviewers set every word's level, fixed
218 glosses, dropped 21 words and rejected 70 examples. All reviews together: 1,746 glosses, 499 levels, 63 drops
and 1,034 rejected examples. FLELex's TreeTagger version loses invariable nouns ending in *-s* (*mois*, *cours*),
so these are filled in from its CRF version; see content-quality.md.

Corrections are applied by lemma. A rejected example is rejected only for that word.

`review/reviewed-examples.json` freezes the examples reviewers saw. A reviewed word never receives a new,
unreviewed sentence when the build is re-run, which is why example coverage dropped from 98% to 92% after review.
Hand-made decisions are in `scripts/vocab/overrides.json`, for example the gender of epicene nouns.

This is an automated review, not a teacher's. The cards say so, and a teacher review is tracked with the lessons'
review (#34).

## Listening

Every lesson also yields two listening items, built from its own reviewed examples. No new text is written for
them:

- a **dictation** of a short example;
- **listen and choose**: hear an example and pick its meaning among the lesson's other translations.

They run in the lesson block, and in a `listening` block that 30- and 45-minute sessions add for lessons already
reached. They are graded from the answer key, never by the model: an answer that differs only in accents is
reported as such, and punctuation is ignored.

The voice is the browser's synthetic voice. The app prefers a Canadian French voice, then natural or neural
voices. If the browser has no French voice, the item shows the text instead. Listening results are reported as
counts on `/progress`, not as a listening estimate.
