"""
Lexical coverage of authentic texts by the app's vocabulary: what share of the words in real French a learner
knows after each level (grammar words count as known: the lessons teach them). Also lists frequent words the
app lacks and app words that real texts never use.

Usage: python -I -X utf8 scripts/quality/coverage.py <corpus.json> <Lexique383.tsv> <known.json> <out.json> [--without-topic]
"""
import collections
import csv
import json
import re
import sys

csv.field_size_limit(10**9)
LEVELS = ["A1", "A2", "B1", "B2"]
TOKEN = re.compile(r"[a-zàâäçéèêëîïôöûùüÿœæ]+(?:-[a-zàâäçéèêëîïôöûùüÿœæ]+)*")
# Grammar words: pronouns, prepositions, articles, conjunctions, auxiliaries and determiners (ADJ:pos, ADJ:dem,
# ADJ:num, ADJ:ind, ADJ:int: mon, ce, deux, chaque, quel), all taught in the lessons.
FUNCTION_CG = ("PRO", "PRE", "ART", "CON", "AUX", "ADJ:")
GRAMMAR = {"ne", "pas", "plus", "si", "non", "oui", "y", "en", "là", "ici", "alors", "très", "aussi", "bien", "ou", "où",
           "comme", "que", "quand", "comment", "pourquoi", "combien", "moins", "trop", "peu", "beaucoup", "tout", "encore",
           "déjà", "jamais", "toujours", "rien", "personne", "ça", "voici", "voilà", "même", "ainsi", "depuis", "pendant",
           "avant", "après", "contre", "sans", "sous", "sur", "dans", "chez", "vers", "parmi", "malgré", "selon", "puis",
           "donc", "car", "ensuite", "enfin", "être", "avoir"}


def main():
    corpus_path, lexique_path, known_path, out_path = sys.argv[1:5]
    docs = json.load(open(corpus_path, encoding="utf-8"))
    forms = collections.defaultdict(set)
    freq = collections.Counter()
    function = set(GRAMMAR)
    for r in csv.DictReader(open(lexique_path, encoding="utf-8"), delimiter="\t", quoting=csv.QUOTE_NONE):
        forms[r["ortho"]].add(r["lemme"])
        if r["cgram"].startswith(FUNCTION_CG):
            function.add(r["lemme"])
        if r["ortho"] == r["lemme"]:
            freq[r["lemme"]] = max(freq[r["lemme"]], float(r["freqlemfilms2"] or 0), float(r["freqlemlivres"] or 0))
    known = json.load(open(known_path, encoding="utf-8"))
    if "--without-topic" in sys.argv:
        known = [w for w in known if not w.get("topic")]
    level_of = {}
    for w in known:
        # A lesson phrase ("permis de conduire", "oui / non") teaches each word in it.
        for tok in TOKEN.findall(w["text"].lower().replace("’", "'").replace("'", " ")) if w["source"] == "lesson" else [w["lemma"]]:
            for lem in (forms.get(tok) or {tok}) if w["source"] == "lesson" else {tok}:
                level_of[lem] = min(level_of.get(lem, 9), LEVELS.index(w["level"]))
    n_app = len({w["lemma"] for w in known})

    def coverage(known_set, subset=None):
        total = covered = 0
        for d in docs:
            if subset and d["source"] not in subset:
                continue
            for tok in TOKEN.findall(d["text"].lower().replace("’", "'").replace("'", " ")):
                lems = forms.get(tok)
                if not lems:
                    continue  # names, acronyms, typos: not in the dictionary, left out of the count
                total += 1
                if lems & function or lems & known_set:
                    covered += 1
        return round(100 * covered / total, 1) if total else None, total

    groups = {"government": {"www.quebec.ca", "www.ontario.ca", "www.canada.ca"}, "general": {"fr.wikinews.org", "fr.vikidia.org"}}
    report = {"documents": len(docs), "sources": dict(collections.Counter(d["source"] for d in docs)), "levels": {}}
    for i, lv in enumerate(LEVELS):
        ks = {l for l, x in level_of.items() if x <= i}
        report["levels"][lv] = {
            "words": len(ks),
            "all": coverage(ks)[0],
            **{g: coverage(ks, s)[0] for g, s in groups.items()},
        }
    report["tokens"] = coverage(set())[1]
    report["grammar_words_only"] = coverage(set())[0]

    # Baseline: the same number of words chosen by general frequency alone (Lexique films + books).
    content = [l for l, _ in freq.most_common() if l not in function and re.fullmatch(r"[a-zàâäçéèêëîïôöûùüÿœæ'-]+", l)]
    report["baseline_same_size_by_frequency"] = coverage(set(content[:n_app]))[0]

    # Gaps: content lemmas frequent in the corpus that the app never teaches.
    df, tf = collections.Counter(), collections.Counter()
    for d in docs:
        seen = set()
        for tok in TOKEN.findall(d["text"].lower().replace("’", "'").replace("'", " ")):
            lems = forms.get(tok, set())
            if not lems or lems & function or any(l in level_of for l in lems):
                continue
            lem = max(lems, key=lambda l: freq[l])
            tf[lem] += 1
            seen.add(lem)
        for lem in seen:
            df[lem] += 1
    report["missing_top"] = [{"lemma": l, "docs": df[l], "tokens": tf[l], "freq": round(freq[l], 1)} for l, _ in sorted(df.items(), key=lambda kv: (-kv[1], -tf[kv[0]]))[:400]]

    # Unused: app words never seen in the corpus and rare in general French.
    in_corpus = set()
    for d in docs:
        for tok in TOKEN.findall(d["text"].lower().replace("'", " ")):
            in_corpus |= forms.get(tok, set())
    core = {w["lemma"] for w in known if w["source"] == "core"}
    report["unused_rare"] = sorted([l for l in core if l not in in_corpus and freq[l] < 3], key=lambda l: freq[l])
    json.dump(report, open(out_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps({k: v for k, v in report.items() if k not in ("missing_top", "unused_rare")}, ensure_ascii=False, indent=1))
    print("missing (top 60 by documents):", ", ".join(f"{m['lemma']}({m['docs']})" for m in report["missing_top"][:60]))
    print("unused & rare:", len(report["unused_rare"]), report["unused_rare"][:60])


if __name__ == "__main__":
    main()
