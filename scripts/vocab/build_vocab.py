"""
Build the core vocabulary (Layer 2, curated language knowledge) from open datasets.

Usage (stdlib only; -I so nothing is imported from the data folder, -X utf8 for output):
    python -I -X utf8 scripts/vocab/build_vocab.py <data-dir> <out-dir>

<data-dir> must contain the downloads listed in docs/vocabulary.md:
    flelex/FleLex_TT.csv                      FLELex, CEFR-graded lexicon (CC BY-NC-SA 4.0)
    lexique/Lexique383/Lexique383.tsv         Lexique 3.83 (CC BY-SA 4.0)
    wikdict/fr-en.sqlite3                     WikDict fr-en, from Wiktionary (CC BY-SA 4.0)
    tatoeba/fra_sentences_detailed.tsv, eng_sentences.tsv, fra-eng_links.tsv, user_languages.csv
                                              Tatoeba sentences (CC BY 2.0 FR)
    linguallibre/titles.txt                   Lingua Libre French recording titles (CC BY-SA 4.0)

Writes three files to <out-dir>, one per licence, so each dataset keeps its own terms:
    words.json     lemma, part of speech, gender, display form, glosses, audio  (CC BY-SA 4.0)
    levels.json    CEFR level and rank of each word                               (CC BY-NC-SA 4.0)
    examples.json  example sentences with their Tatoeba id and author             (CC BY 2.0 FR)
"""

import collections
import csv
import json
import math
import re
import sqlite3
import sys

csv.field_size_limit(10**9)

LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"]
PATH_LEVELS = ["A1", "A2", "B1", "B2"]
# A word belongs to the first CEFR level whose textbooks use it more than this often (per million words).
LEVEL_THRESHOLD = 10.0
# Words FLELex places at C1/C2 but that are frequent in general French are still useful before B2.
PROMOTE_TO_B2_FREQ = 30.0
# Ignore words that are rare in general French (per million, films and books).
MIN_GENERAL_FREQ = 1.0

POS = {"NOM": "noun", "VER": "verb", "ADJ": "adjective", "ADV": "adverb", "INT": "interjection"}
LEXIQUE_POS = {"NOM": {"NOM"}, "VER": {"VER"}, "ADJ": {"ADJ"}, "ADV": {"ADV"}, "INT": {"ONO", "ADV", "NOM"}}

# Example sentences must suit adult learners in a study app.
BLOCKLIST = {
    "merde", "putain", "con", "conne", "connard", "connasse", "salope", "salaud", "pute", "bite", "cul", "baiser",
    "sexe", "sexuel", "violer", "viol", "suicide", "suicider", "nazi", "drogue", "cocaïne", "flingue", "foutre",
    "chier", "enculé", "nègre", "pédé", "tuer", "meurtre", "assassiner", "cadavre", "torturer", "bordel", "gueule",
}

# Grammar words are taught in lessons, not as flashcards.
GRAMMAR_WORDS = {"ne", "pas", "plus", "si", "non", "oui", "y", "en", "là", "ici", "alors", "très", "aussi", "bien", "ou", "où",
                 "comme", "que", "quand", "comment", "pourquoi", "combien", "moins", "trop", "peu", "beaucoup", "tout",
                 "encore", "déjà", "jamais", "toujours", "rien", "personne", "ça", "voici", "voilà", "même", "ainsi",
                 "depuis", "pendant", "avant", "après", "contre", "sans", "sous", "sur", "dans", "chez", "vers", "parmi",
                 "malgré", "selon", "puis", "donc", "car", "ensuite", "enfin", "dessus", "dessous", "dedans", "dehors"}
# Vulgar or offensive words never become cards (film subtitles are full of them), and glosses drop vulgar English.
WORD_BLOCKLIST = BLOCKLIST | {"gueule", "connerie", "flic", "fric", "emmerder", "chiant", "foutu", "bordel", "baiser", "branler", "nichon"}
VULGAR_EN = re.compile(r"\b(fuck|shit|cunt|dick|cock|pussy|bitch|whore|bastard|asshole|slut|nigg|fag)", re.I)

WORD_RE = re.compile(r"[a-zàâäçéèêëîïôöûùüÿœæ]+(?:-[a-zàâäçéèêëîïôöûùüÿœæ]+)*")


def norm(s: str) -> str:
    return s.replace("’", "'").strip()


def load_lexique(path):
    """lemma+pos -> {gender, freq}; form -> set of (lemma, cgram)."""
    lemmas = {}
    forms = collections.defaultdict(set)
    gender_of = collections.defaultdict(set)
    with open(path, encoding="utf-8") as f:
        for r in csv.DictReader(f, delimiter="\t", quoting=csv.QUOTE_NONE):
            cg = r["cgram"]
            forms[r["ortho"]].add((r["lemme"], cg))
            if r["genre"] and r["ortho"] in (r["lemme"] + "s", r["lemme"] + "x"):
                # Some base rows leave gender blank (maison): fall back to the plural of the same word,
                # never to other forms (chatte is filed under chat).
                gender_of[(r["lemme"], cg)].add(r["genre"])
            if r["ortho"] == r["lemme"]:
                key = (r["lemme"], cg)
                freq = max(float(r["freqlemfilms2"] or 0), float(r["freqlemlivres"] or 0))
                books = float(r["freqlemlivres"] or 0)
                prev = lemmas.get(key)
                genders = set(prev["genders"]) if prev else set()
                if r["genre"]:
                    genders.add(r["genre"])
                lemmas[key] = {"freq": max(freq, prev["freq"] if prev else 0), "books": max(books, prev["books"] if prev else 0), "genders": genders}
    for key, v in lemmas.items():
        if not v["genders"]:
            v["genders"] = gender_of.get(key, set())
    return lemmas, forms


def load_glosses(path):
    db = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    out = {}
    for written, trans in db.execute("select written_rep, trans_list from simple_translation"):
        if written and trans:
            out.setdefault(written, trans)
    return out


def gloss_for(lemma, pos, glosses):
    raw = glosses.get(lemma)
    if not raw:
        return None
    seen, out = set(), []
    for t in raw.split("|"):
        t = t.strip()
        if not t or t.lower() in seen or len(t) > 40 or VULGAR_EN.search(t):
            continue
        seen.add(t.lower())
        if pos == "verb" and not t.startswith("to "):
            t = "to " + t
        out.append(t)
        if len(out) == 3:
            break
    return out or None


def display_for(lemma, pos, genders):
    if pos != "noun":
        return lemma, None
    g = "m/f" if genders >= {"m", "f"} else ("f" if genders == {"f"} else ("m" if genders == {"m"} else None))
    if g is None:
        return lemma, None
    # Indefinite articles avoid guessing elision before h (un hôpital, un héros).
    if g == "m/f":
        return f"un/une {lemma}", g
    return (f"un {lemma}" if g == "m" else f"une {lemma}"), g


def load_audio(path):
    """word -> (speaker, file title). File names look like 'File:LL-Q150 (fra)-Speaker-word.wav'."""
    by_word = collections.defaultdict(list)
    speakers = collections.Counter()
    pat = re.compile(r"^File:LL-Q150 \(fra\)-(.+?)-(.+)\.wav$")
    with open(path, encoding="utf-8") as f:
        for line in f:
            m = pat.match(line.strip())
            if not m:
                continue
            speaker, word = m.group(1), m.group(2)
            by_word[word].append((speaker, line.strip()[len("File:"):]))
            speakers[speaker] += 1
    # Prefer prolific speakers: their recordings are the most consistent in volume and quality.
    return {w: max(c, key=lambda sc: speakers[sc[0]]) for w, c in by_word.items()}


def main():
    data, out_dir = sys.argv[1], sys.argv[2]
    import glob
    import os
    here = os.path.dirname(os.path.abspath(__file__))
    with open(os.path.join(here, "overrides.json"), encoding="utf-8") as f:
        overrides = json.load(f)
    overrides.setdefault("pos", {})
    drop_example = collections.defaultdict(set)  # lemma -> example ids rejected for that word
    # Review passes (scripts/vocab/review/<sheet>.json) add to the hand-made overrides; keys are lemmas.
    for path in sorted(glob.glob(os.path.join(here, "review", "*.json"))):
        if path.endswith("reviewed-examples.json"):
            continue
        with open(path, encoding="utf-8") as f:
            r = json.load(f)
        for k in ("gender", "display", "gloss", "level", "pos"):
            overrides[k].update(r.get(k, {}))
        overrides["drop"] = sorted(set(overrides["drop"]) | set(r.get("drop", [])))
        for lem, ids in r.get("dropExample", {}).items():
            drop_example[lem] |= set(ids)
    # Examples reviewers saw, per word: once a word is reviewed, it only ever uses those (never a new, unreviewed one).
    reviewed_path = os.path.join(here, "review", "reviewed-examples.json")
    reviewed = {}
    if os.path.exists(reviewed_path):
        with open(reviewed_path, encoding="utf-8") as f:
            reviewed = {k: set(v) for k, v in json.load(f).items()}
    lexique, forms = load_lexique(f"{data}/lexique/Lexique383/Lexique383.tsv")
    glosses = load_glosses(f"{data}/wikdict/fr-en.sqlite3")
    audio = load_audio(f"{data}/linguallibre/titles.txt")

    # 1. Select words and assign levels. The TreeTagger version is the base; it mis-lemmatizes invariable nouns
    # ending in -s (mois -> moi, cours -> cour, fils -> fil), so lemmas missing from it come from the CRF version.
    rows = []
    with open(f"{data}/flelex/FleLex_TT.csv", encoding="utf-8") as f:
        rows += list(csv.DictReader(f, delimiter="\t"))
    tt_lemmas = {norm(r["word"]) for r in rows}
    crf_tags = {"N": "NOM", "V": "VER", "ADJ": "ADJ", "ADV": "ADV", "INT": "INT"}
    with open(f"{data}/flelex/FleLex_CRF.csv", encoding="utf-8") as f:
        for r in csv.DictReader(f, delimiter="\t"):
            w = norm(r["word"])
            # Only what the TreeTagger bug loses: nouns ending in -s/-x that are common in general French.
            if w in tt_lemmas or r["tag"] != "N" or not w.endswith(("s", "x")) or lexique.get((w, "NOM"), {}).get("freq", 0) < 10:
                continue
            rows.append({"word": r["word"], "tag": crf_tags[r["tag"]], **{f"freq_{lv}": r[f"freq_{lv.lower()}"] for lv in LEVELS}})
    chosen = []
    if rows:
        for r in rows:
            tag, lemma = r["tag"], norm(r["word"])
            if lemma in GRAMMAR_WORDS or lemma in WORD_BLOCKLIST or lemma in overrides["drop"]:
                continue
            if tag not in POS or not re.fullmatch(r"[a-zàâäçéèêëîïôöûùüÿœæ' -]+", lemma) or len(lemma) < 2:
                continue
            lex = [lexique[(lemma, cg)] for cg in LEXIQUE_POS[tag] if (lemma, cg) in lexique]
            if not lex:
                continue
            freq = max(x["freq"] for x in lex)
            books = max(x["books"] for x in lex)
            if freq < MIN_GENERAL_FREQ:
                continue
            level = next((lv for lv in LEVELS if float(r[f"freq_{lv}"]) > LEVEL_THRESHOLD), None)
            if level in ("C1", "C2") or level is None:
                # Book frequency, not subtitles: subtitles over-represent slang and insults.
                level = "B2" if books >= PROMOTE_TO_B2_FREQ else None
            if level is None:
                continue
            pos = overrides["pos"].get(lemma, POS[tag])
            gloss = gloss_for(lemma, pos, glosses)
            if not gloss:
                continue
            genders = set().union(*(x["genders"] for x in lex)) if pos == "noun" else set()
            if pos == "noun" and lemma in overrides["gender"]:
                genders = set(overrides["gender"][lemma].split("/"))
            disp, gender = display_for(lemma, pos, genders)
            disp = overrides["display"].get(lemma, disp)
            gloss = overrides["gloss"].get(lemma, gloss)
            level = overrides["level"].get(lemma, level)
            chosen.append({"lemma": lemma, "pos": pos, "level": level, "freq": freq, "gender": gender, "display": disp, "gloss": gloss})

    # 1b. Life-in-Canada supplement: words frequent in authentic public-service texts that FLELex (built from
    # textbooks) lacks. Candidates come from scripts/quality (corpus coverage); reviewers keep, level or drop them.
    have = {w["lemma"] for w in chosen}
    with open(os.path.join(here, "supplement-candidates.json"), encoding="utf-8") as f:
        supplement = json.load(f)["candidates"]
    for c in supplement:
        lemma, cg = c["lemma"], c["pos"]
        if lemma in have or lemma in overrides["drop"] or lemma in WORD_BLOCKLIST or (lemma, cg) not in lexique:
            continue
        lex = lexique[(lemma, cg)]
        pos = overrides["pos"].get(lemma, POS[cg])
        gloss = overrides["gloss"].get(lemma) or gloss_for(lemma, pos, glosses)
        if not gloss:
            continue
        genders = set(overrides["gender"][lemma].split("/")) if pos == "noun" and lemma in overrides["gender"] else lex["genders"]
        disp, gender = display_for(lemma, pos, genders if pos == "noun" else set())
        # Provisional level from general frequency; the review sets the final one.
        level = overrides["level"].get(lemma) or ("A2" if lex["freq"] >= 40 else "B1" if lex["freq"] >= 10 else "B2")
        chosen.append({"lemma": lemma, "pos": pos, "level": level, "freq": lex["freq"], "gender": gender,
                       "display": overrides["display"].get(lemma, disp), "gloss": gloss, "topic": "canada"})

    # One card per lemma: the part of speech taught earliest (then the most frequent); order within a level by frequency.
    best = {}
    for w in chosen:
        b = best.get(w["lemma"])
        if b is None or (PATH_LEVELS.index(w["level"]), -w["freq"]) < (PATH_LEVELS.index(b["level"]), -b["freq"]):
            best[w["lemma"]] = w
    uniq = {f"{w['lemma']}:{w['pos']}": w for w in best.values()}
    words = sorted(uniq.items(), key=lambda kv: (PATH_LEVELS.index(kv[1]["level"]), -kv[1]["freq"], kv[0]))
    level_of = {}
    for _, w in words:
        level_of.setdefault(w["lemma"], PATH_LEVELS.index(w["level"]) + 1)

    # 2. Example sentences: native-written, translated, short, graded.
    natives = set()
    with open(f"{data}/tatoeba/user_languages.csv", encoding="utf-8") as f:
        for row in csv.reader(f, delimiter="\t"):
            if len(row) >= 3 and row[0] == "fra" and row[1] == "5":
                natives.add(row[2])
    eng = {}
    with open(f"{data}/tatoeba/eng_sentences.tsv", encoding="utf-8") as f:
        for row in csv.reader(f, delimiter="\t", quoting=csv.QUOTE_NONE):
            eng[row[0]] = row[2]
    fr_en = {}
    with open(f"{data}/tatoeba/fra-eng_links.tsv", encoding="utf-8") as f:
        for a, b in csv.reader(f, delimiter="\t"):
            if b in eng and (a not in fr_en or int(b) < int(fr_en[a])):
                fr_en[a] = b
    function_words = {lem for lems in forms.values() for lem, cg in lems if cg.startswith(("PRO", "PRE", "ART", "CON", "AUX"))}
    candidates = collections.defaultdict(list)
    with open(f"{data}/tatoeba/fra_sentences_detailed.tsv", encoding="utf-8") as f:
        for row in csv.reader(f, delimiter="\t", quoting=csv.QUOTE_NONE):
            sid, text, owner = row[0], norm(row[2]), row[3]
            if owner not in natives or sid not in fr_en:
                continue
            n_words = len(text.split())
            if not 3 <= n_words <= 10 or not text[-1:] in ".?!":
                continue
            toks = [t for t in WORD_RE.findall(text.lower().replace("'", " "))]
            lemmas_in, clear = set(), set()
            for t in toks:
                ls = {lem for lem, _ in forms.get(t, set())}
                lemmas_in |= ls
                if len(ls) == 1:
                    clear |= ls
            if lemmas_in & BLOCKLIST or set(toks) & BLOCKLIST:
                continue
            # Difficulty of a sentence: the hardest other word in it (unknown words count as hardest).
            lv = []
            for t in toks:
                ls = {lem for lem, _ in forms.get(t, set())}
                if not ls:
                    lv.append(6)
                elif ls & function_words:
                    lv.append(0)
                else:
                    lv.append(min((level_of.get(x, 5) for x in ls), default=5))
            for lem in lemmas_in:
                if lem in level_of:
                    candidates[lem].append((sid, text, owner, lv, n_words, lem not in clear))

    examples = {}
    for key, w in words:
        own = PATH_LEVELS.index(w["level"]) + 1
        scored = []
        allowed = reviewed.get(w["lemma"])
        for sid, text, owner, lv, n, ambiguous in candidates.get(w["lemma"], []):
            if int(sid) in drop_example[w["lemma"]] or (allowed is not None and int(sid) not in allowed):
                continue
            hardest = max([x for x in lv if x != own] or [0])
            # Prefer sentences where the word cannot be another word (joue: noun or jouer?), then easy, then short.
            scored.append((ambiguous, max(0, hardest - own), n, int(sid), sid, text, owner))
        scored.sort()
        picked = []
        for _, _, _, _, sid, text, owner in scored:
            if any(p["fr"].lower() == text.lower() for p in picked):
                continue
            picked.append({"id": int(sid), "fr": text, "en": eng[fr_en[sid]], "author": owner})
            if len(picked) == 2:
                break
        if picked:
            examples[key] = picked

    # 3. Write the three files.
    words_out, levels_out = [], {}
    rank = collections.Counter()
    for key, w in words:
        rank[w["level"]] += 1
        a = audio.get(w["lemma"])
        words_out.append({
            "key": key, "lemma": w["lemma"], "pos": w["pos"], "gender": w["gender"], "display": w["display"],
            "gloss": w["gloss"], "audio": {"file": a[1], "speaker": a[0]} if a else None,
            **({"topic": w["topic"]} if w.get("topic") else {}),
        })
        levels_out[key] = {"level": w["level"], "rank": rank[w["level"]]}

    with open(f"{out_dir}/words.json", "w", encoding="utf-8") as f:
        json.dump(words_out, f, ensure_ascii=False, separators=(",", ":"))
    with open(f"{out_dir}/levels.json", "w", encoding="utf-8") as f:
        json.dump(levels_out, f, ensure_ascii=False, separators=(",", ":"))
    with open(f"{out_dir}/examples.json", "w", encoding="utf-8") as f:
        json.dump(examples, f, ensure_ascii=False, separators=(",", ":"))

    by_level = collections.Counter(v["level"] for v in levels_out.values())
    with_audio = sum(1 for w in words_out if w["audio"])
    print("words per level:", dict(by_level), "total", len(words_out))
    print(f"with native audio: {with_audio} ({with_audio * 100 // len(words_out)}%)")
    print(f"with an example: {len(examples)} ({len(examples) * 100 // len(words_out)}%)")


if __name__ == "__main__":
    main()
