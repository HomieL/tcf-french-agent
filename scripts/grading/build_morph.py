"""Build the form table the offline grader uses (docs/grading.md, "Lexicon data").

Usage: python -I -X utf8 scripts/grading/build_morph.py <Lexique383.tsv> src/lib/content/morph/forms.json

Input: Lexique 3.83 (New, Pallier et al., http://www.lexique.org, CC BY-SA 4.0), the same file the vocabulary
build reads. Standard library only; reads data, never code.

Kept: every form of the lemmas in the app's word list (src/lib/content/vocab/words.json), of every grammar word
(articles, pronouns, determiners, prepositions, conjunctions, auxiliaries), and of every other lemma at least
MIN_FREQ times per million words in books. Output: one line per (lemma, part of speech):
    lemma <TAB> POS <TAB> form=features#pronunciation|form=features#pronunciation|...
Features are gender+number for nominal words ("fs", "mp", "s", ""), and for verbs Lexique's infover entries
joined by "," (e.g. "ind:pre:1s,ind:pre:3s"), with ":<gender><number>" added to past participles. The
pronunciation is Lexique's phonological code (et, est: "e"), used to recognise homophones.
"""

import csv
import json
import sys
from collections import defaultdict

MIN_FREQ = 1.0
GRAMMAR = {
    "ART:def", "ART:ind", "PRO:per", "PRO:dem", "PRO:ind", "PRO:int", "PRO:pos", "PRO:rel", "PRE", "CON",
    "ADJ:pos", "ADJ:dem", "ADJ:int", "ADJ:ind", "ADJ:num", "AUX",
}
SKIP = {"", "ONO", "LIA"}
SEPARATORS = ("\t", "|", "=", "#")


def features(r):
    if r["cgram"] in ("VER", "AUX"):
        parts = list(dict.fromkeys(p for p in r["infover"].split(";") if p))
        parts = [p + ":" + r["genre"] + r["nombre"] if p == "par:pas" else p for p in parts]
        return ",".join(parts)
    return r["genre"] + r["nombre"]


def main():
    lexique_path, out_path = sys.argv[1], sys.argv[2]
    words = json.load(open("src/lib/content/vocab/words.json", encoding="utf-8"))
    core = {w["lemma"] for w in words}

    rows = list(csv.DictReader(open(lexique_path, encoding="utf-8"), delimiter="\t", quoting=csv.QUOTE_NONE))
    freq = defaultdict(float)
    for r in rows:
        k = (r["lemme"], r["cgram"])
        freq[k] = max(freq[k], float(r["freqlemlivres"] or 0))

    # Lexique leaves the gender of some noun forms blank (maison); take it from the lemma's other forms
    # when they all agree (maisons: f).
    noun_genders = defaultdict(set)
    for r in rows:
        if r["cgram"] == "NOM" and r["genre"]:
            noun_genders[r["lemme"]].add(r["genre"])
    for r in rows:
        if r["cgram"] == "NOM" and not r["genre"] and len(noun_genders[r["lemme"]]) == 1:
            r["genre"] = next(iter(noun_genders[r["lemme"]]))

    entries = defaultdict(dict)
    phons = {}
    for r in rows:
        cg, lemma, form = r["cgram"], r["lemme"], r["ortho"]
        if cg in SKIP or any(s in form or s in lemma for s in SEPARATORS):
            continue
        if not (lemma in core or cg in GRAMMAR or freq[(lemma, cg)] >= MIN_FREQ):
            continue
        feats = entries[(lemma, cg)]
        f = features(r)
        prev = feats.get(form)
        feats[form] = f if prev is None or prev == f else ",".join(sorted(set(prev.split(",")) | set(f.split(","))))
        phons.setdefault((lemma, cg, form), r["phon"])

    lines = sorted(
        f"{lemma}\t{cg}\t" + "|".join(f"{form}={feats[form]}#{phons[(lemma, cg, form)]}" for form in sorted(feats))
        for (lemma, cg), feats in entries.items()
    )
    out = {
        "source": "Lexique 3.83 (New, Pallier et al.), http://www.lexique.org",
        "licence": "CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). Derived: filtered and reformatted.",
        "built_by": "scripts/grading/build_morph.py",
        "min_freq_per_million": MIN_FREQ,
        "entries": lines,
    }
    with open(out_path, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(out, fh, ensure_ascii=False, separators=(",", ":"))
        fh.write("\n")
    forms = {form for feats in entries.values() for form in feats}
    print(f"{len(lines)} lemma entries, {len(forms)} distinct forms -> {out_path}")


if __name__ == "__main__":
    main()
