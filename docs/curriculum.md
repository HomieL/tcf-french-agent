# Learning path: from zero to B2

The learning path lets someone with no French reach the level that TCF Canada NCLC 7 calls for. It
works through short lessons, each followed by practice, and the adaptive sessions then keep practising
and reviewing what has been learned.

## How a learner moves through it

1. **Placement.** Onboarding asks where the learner starts:
   - never studied French;
   - knows the basics (A1);
   - gets by in everyday situations (A2);
   - intermediate (B1).

   Lessons below that point count as already known. They are still drilled, so a weak concept shows up
   as low mastery and gets practised.
2. **One new lesson at a time.** A daily session can contain a *lesson block*. It shows the lesson (goal,
   explanation, table, examples, vocabulary with audio, tips), followed by that lesson's curated
   practice items.
   - A lesson counts as complete once all of its practice items are answered.
   - An unfinished lesson is taught again in the next session.
3. **Mastery gates the pace.** The next new lesson is introduced only when the latest one is mastered, or
   after enough practice that the learner should move on and let review carry the rest. The rule is in
   `src/lib/domain/curriculum.ts`.
   - "Mastered" means a mastery estimate of at least 0.6, based on at least 3 answers.
   - "Enough practice" means 14 answers. That is more than one lesson block holds, so a lesson answered
     badly always gets at least one round of drills before the next one.
4. **Everything learned is practised.** Drills, reading and writing blocks use only concepts that are
   unlocked, meaning placed, introduced or completed. Mistakes go to the error library and to spaced
   review, as before.

A complete beginner's first session is therefore: lesson 1 and its practice (an optional note to self on the summary). By
the tenth session, the lesson of the day sits next to reviews of past mistakes and drills on the
weakest earlier lessons.

## Sources for the sequence

The *order and level* of each topic come from two public references.

- **Eaquals/CIEP, *Inventaire linguistique des contenus clés des niveaux du CECRL* (2015)**,
  appendix E "Vue d'ensemble des contenus clés par niveau". It gives grammar, communicative functions,
  discourse markers and vocabulary themes for each level from A1 to C1. Copyright Eaquals.
  <https://www.eaquals.org/wp-content/uploads/Inventaire_ONLINE_full.pdf>
- **MIFI, *Programme-cadre de français pour les personnes immigrantes adultes au Québec* (2011).** It gives
  situations and linguistic elements for levels 1 to 8. The A1 and A2 units use its Canadian
  situations: registration, housing, pharmacy, transit, work.
  <https://cdn-contenu.quebec.ca/cdn-contenu/francisation/MIFI/referentiel/programme-cadre-francais-personnes-immigrantes-adultes-quebec.pdf>
- The CLB/NCLC overview of competencies (CCLB) was used to check what NCLC 1 to 8 learners are expected
  to do in each skill. <https://www.language.ca/wp-content/uploads/2019/02/CLB_NCLC_Overview-of-Competencies.pdf>

No text, example or exercise is copied from these documents or from any textbook. Every lesson was
written for this project. CEFR levels are used to order the material. **They are not an official NCLC
equivalence**: the only official score conversion the app uses is the IRCC table in
`content/official-rules.ts`.

## Data and trust

- Lessons live in `src/lib/content/curriculum/` (Layer 2, curated language knowledge). Each lesson
  teaches exactly one knowledge point (`lesson.key`), which is seeded into `knowledge_points` with the
  curriculum provenance.
- Lesson practice items are curated bank items. They are served in the lesson block, and they are the
  fallback when generated drills fail validation.
- Generated drills for the same concept are Layer 4 synthetic content. They are labelled "AI-generated"
  in the UI, as before.
- `scripts/check-curriculum.ts` and `tests/unit/curriculum.test.ts` check the lessons structurally. For
  example, a sentence to correct must not already be correct, every option index must be valid, and
  every fill-in item must have exactly one blank. The checks cannot judge the French.
- The lessons are author-written and **not yet reviewed by a teacher**. That review is the next step
  before calling them trusted.
- The listen buttons use the browser's speech synthesis on lesson text only, never on learner text.
  The voice is synthetic: it shows the sound–spelling rules, and it does not replace native audio. Lesson words that
  are also core words play a native speaker's recording instead (see `docs/vocabulary.md`).
- Each lesson block ends with two listening items derived from the lesson's examples: a dictation and a
  listen-and-choose item. Each lesson's words become flashcards on `/words`.

## Writing guidelines for lessons

- Explanations are in plain English for a beginner. Use one idea per paragraph, and give the rule before
  the exceptions. Use no linguistic jargon without a gloss.
- French is standard international French. Where Québec usage differs and a learner in Canada will meet
  it, add it as a tip. For example, *le dîner* means lunch in Québec, *fin de semaine* is used for
  weekend, and *magasiner* means to shop.
- Examples and practice use adult, Canadian-relevant situations: housing, work, health, transit, school,
  services.
- Every practice item has an explanation that says *why*.
- Answer lists for open items (fill, translate, correct) contain every reasonable correct answer, for
  example both `nous` and `on` forms, or both word orders when both are correct.
- A `correct` item contains exactly one error, of the kind the lesson teaches.
- Each lesson should only use grammar from earlier lessons, or grammar it explains itself. A1 lessons
  must not need the subjunctive.

## The path

Keys marked *existing* reuse a knowledge point that was already in `knowledge-points.ts`. Their rule
summary stays there, and the lesson adds the teaching content.

### A1: Premiers pas (first steps)

| Unit | Lesson key | Lesson | Scope |
|---|---|---|---|
| 1 Bonjour ! | `a1_sons_ecrits` | Sounds and spelling | Silent endings, letter groups, nasal vowels, accents |
| | `a1_salutations` | Greetings and goodbyes | Bonjour/bonsoir/salut, tu vs vous, merci, s'il vous plaît, pardon |
| | `a1_se_presenter` | Introducing yourself | Je m'appelle, j'habite à + city, je viens de + country (memorized), Comment vous appelez-vous ?, spelling your name (alphabet) |
| | `a1_etre` | The verb être and subject pronouns | je/tu/il/elle/on/nous/vous/ils/elles; être; nationality and job without article (je suis infirmière); masculine/feminine nationalities |
| 2 Les gens et les choses | `a1_genre_articles` | Gender, number and articles | Every noun has a gender; un/une/des, le/la/l'/les; regular plural -s; when to use which article |
| | `a1_avoir` | The verb avoir | Present of avoir; j'ai 30 ans; avoir + noun (j'ai deux enfants); il y a |
| | `a1_nombres` | Numbers 0–100 | Numbers, age, prices in dollars (12,50 $), phone numbers in Canada; soixante-dix, quatre-vingts; liaison in deux enfants |
| | `a1_cest_il_est` | C'est or il est | Qu'est-ce que c'est ? Qui est-ce ? C'est + det + noun, il/elle est + adjective or bare job; ce sont |
| 3 Ma vie quotidienne | `a1_verbes_er` | Present tense of -er verbs | Endings -e/-es/-e/-ons/-ez/-ent (silent ones), parler, habiter, travailler, aimer; elision j'habite |
| | `a1_negation` | Saying no: ne... pas | ne/n'... pas around the verb; un/une/des → de/d' after negation (je n'ai pas d'enfants); spoken drop of ne noted as informal |
| | `a1_questions` | Asking questions | Intonation, est-ce que, question words (où, quand, comment, combien, pourquoi, qui, que/qu'est-ce que), quel/quelle, inversion with vous |
| | `a1_heure_dates` | Time, days and dates | Quelle heure est-il ? il est 8 h 30, à 9 h, 24-hour clock in writing; days, months, le 3 mai, en 2026 |
| 4 Ma famille | `a1_possessifs` | Possessive adjectives | mon/ma/mes … leur/leurs, agreement with the thing owned, mon amie before vowel; family vocabulary |
| | `a1_adjectifs` | Describing people | Adjective agreement (-e, -s), most after the noun; grand/petit/jeune before; être + adjective; physical description and character |
| | `a1_gouts` | Likes and dislikes | aimer/adorer/détester/préférer + le/la/les + noun or + infinitive; j'aime bien, je n'aime pas du tout; leisure vocabulary |

### A1: Premiers pas, units 5 to 8

| Unit | Lesson key | Lesson | Scope |
|---|---|---|---|
| 5 En ville | `a1_aller_venir` | Aller and venir | Present of aller and venir; à + le = au, à + les = aux, de + le = du; places in town |
| | `prepositions_lieux` *(existing)* | Cities and countries | à + city, en/au/aux + country; je viens de/du/des |
| | `a1_ou_est` | Saying where things are | sur, sous, dans, devant, derrière, à côté de, près de, loin de, en face de, entre; ici/là; il y a |
| | `a1_imperatif` | Instructions and directions | Imperative tu/vous/nous of regular verbs and aller/prendre; tournez à gauche, continuez tout droit; negative imperative |
| 6 Au magasin et au café | `a1_vouloir_pouvoir` | Want, can, must | vouloir, pouvoir, devoir + infinitive; il faut + infinitive |
| | `a1_commander` | Ordering and paying | Je voudrais (polite memorized form), Je vais prendre…, Ça coûte combien ?, L'addition, s'il vous plaît; paying (carte, comptant); tip culture in Canada |
| | `articles_partitifs` *(existing)* | Some, any, how much | du/de la/de l'/des; pas de; quantities (un kilo de, une bouteille de, beaucoup de, un peu de) |
| | `a1_demonstratifs` | This and that | ce/cet/cette/ces; -ci/-là; clothes and shopping vocabulary |
| 7 Ma journée et mes projets | `a1_pronominaux` | Daily routine verbs | se lever, se laver, s'habiller, se coucher, s'appeler; me/te/se/nous/vous/se; m' before vowel |
| | `a1_verbes_irreguliers` | Common irregular verbs | faire, prendre (apprendre, comprendre), mettre, finir/choisir (-ir), attendre (-re); at A1, present only |
| | `a1_meteo` | Weather and seasons | il fait beau/froid/chaud, il pleut, il neige, il fait -20 °C; seasons (en hiver, au printemps); Canadian winter vocabulary |
| | `a1_futur_proche` | Near future and recent past | aller + infinitive (je vais travailler), venir de + infinitive (je viens d'arriver); time words demain, ce soir, la semaine prochaine |
| 8 Hier | `a1_passe_compose` | The past: passé composé with avoir | avoir + past participle; -er → -é, -ir → -i; fait, pris, eu, été, vu, bu, dit, écrit, lu; negative je n'ai pas mangé; hier, la semaine dernière |

### A2: Se débrouiller (getting by)

| Unit | Lesson key | Lesson | Scope |
|---|---|---|---|
| 1 Raconter | `pc_auxiliary` *(existing)* | Passé composé: avoir or être | Être verbs (movement/change of state), reflexives; agreement with être |
| | `a2_imparfait` | The imparfait | Formation (nous stem + -ais…; être → ét-), uses: description, habits, background in the past |
| | `a2_negation_plus` | More negations | ne… plus, jamais, rien, personne; position with passé composé (je n'ai rien vu / je n'ai vu personne) |
| | `a2_marqueurs_temps` | Time markers | depuis, il y a, pendant, dans, en (durations); je travaille ici depuis 2022 / il y a deux ans |
| 2 Se loger | `accord_adjectifs` *(existing)* | Describing a home | Adjective agreement and position, irregular feminines (beau/belle, nouveau/nouvelle, vieux/vieille); housing vocabulary (un 4 ½ in Québec) |
| | `comparatifs` *(existing)* | Comparing | plus/moins/aussi … que, autant de; meilleur/mieux; superlative le plus / le moins |
| 3 Santé et services | `a2_sante` | At the doctor and the pharmacy | avoir mal à + body part, j'ai de la fièvre, je tousse; at the pharmacy; RAMQ/health card, 811 (Québec info-santé) vs 911 |
| | `pronoms_cod_coi` *(existing)* | Object pronouns | le/la/les, lui/leur, me/te/nous/vous; position before the verb, before the infinitive |
| | `pronoms_y_en` *(existing)* | The pronouns y and en | y = à + place/thing; en = de + noun, partitive, quantity |
| 4 Travail et projets | `futur_simple` *(existing)* | The future tense | Formation, irregular stems, quand + futur; plans at work |
| | `a2_conseils` | Advice and obligations | il faut, devoir, tu devrais (memorized), à ta place; giving advice at work and school |
| 5 Lire et écrire des messages | `reading_main_idea` *(existing)* | Reading: the main idea | Who writes, to whom, why; notices, emails |
| | `reading_detail` *(existing)* | Reading: specific details | Dates, prices, conditions; distractors |
| | `a2_courriel` | Writing a short message | Openings and closings (Bonjour Mme X / Cordialement / Bonne journée / Salut / À bientôt), formal vs informal, structure of a short email |
| | `a2_connecteurs_simples` | Linking ideas simply | et, mais, ou, parce que, car, donc, alors, d'abord, ensuite, puis, enfin |
| | `orthographe_accents` *(existing)* | Accents and spelling | a/à, ou/où, -é vs -er, et/est, son/sont, ces/ses |

### B1: Être autonome (independent)

| Unit | Lesson key | Lesson | Scope |
|---|---|---|---|
| 1 Raconter en détail | `imparfait_vs_pc` *(existing)* | Imparfait or passé composé | Background vs events, interrupted actions |
| | `pp_agreement` *(existing)* | Past participle agreement | With être, with avoir + preceding direct object |
| | `b1_plus_que_parfait` | The plus-que-parfait | Formation, the earlier past in a story |
| 2 Souhaits et opinions | `conditionnel_present` *(existing)* | The conditional | Polite requests, wishes, advice |
| | `si_clauses` *(existing)* | Hypotheses with si | si + présent → futur, si + imparfait → conditionnel |
| | `subjonctif_present` *(existing)* | The present subjunctive | il faut que, vouloir que, emotions |
| | `b1_opinion` | Giving an opinion | à mon avis, je pense que + indicative, je ne pense pas que + subjunctive, d'un côté… de l'autre, je suis d'accord / pas d'accord |
| 3 Relier ses idées | `pronoms_relatifs` *(existing)* | Relative pronouns | qui, que, dont, où |
| | `connecteurs_logiques` *(existing)* | Logical connectors | Cause, consequence, opposition, addition |
| | `b1_discours_rapporte` | Reported speech | il dit que, il demande si, il veut savoir où; present-tense reporting, pronoun changes |
| | `b1_gerondif` | The gerund | en + -ant (simultaneity, manner, condition) |

### B2: Argumenter (arguing, the NCLC 7 target)

| Unit | Lesson key | Lesson | Scope |
|---|---|---|---|
| 1 Nuancer et argumenter | `b2_concession` | Concession and opposition | bien que + subj., même si, alors que, tandis que, malgré, pourtant, néanmoins, toutefois |
| | `b2_subjonctif_conjonctions` | Subjunctive after conjunctions | pour que, avant que, à condition que, sans que, à moins que; vs infinitive when same subject |
| | `b2_mise_en_relief` | Emphasis | ce qui / ce que / ce dont … c'est; c'est … qui / que |
| 2 Hypothèses et regrets | `b2_conditionnel_passe` | Past conditional and regrets | j'aurais dû, si + plus-que-parfait → conditionnel passé |
| | `b2_passif` | The passive voice | être + participle, par / de, avoiding the passive with on |
| 3 Style soutenu | `b2_relatifs_composes` | Compound relatives | lequel, auquel, duquel, dans lequel, avec qui |
| | `b2_doubles_pronoms` | Double object pronouns | Order me/te/se/nous/vous → le/la/les → lui/leur → y → en |
| | `b2_nominalisation` | Nominalization | Verb → noun (augmenter → l'augmentation) for formal writing and TCF task 3 |
