"""
Does each lesson only use words the learner can know by then? Known = grammar words, core words up to the lesson's
level, and the vocabulary of this and earlier lessons. Reports the share of other words per lesson and lists them.

Usage: python -I -X utf8 scripts/quality/level_fit.py <lessons.json> <known.json> <Lexique383.tsv> <out.json>
"""
import collections, csv, json, re, sys, os

sys.path.insert(0, os.path.dirname(__file__))
from coverage import FUNCTION_CG, GRAMMAR, LEVELS, TOKEN  # noqa: E402

csv.field_size_limit(10**9)


def main():
    lessons = json.load(open(sys.argv[1], encoding="utf-8"))
    known_words = json.load(open(sys.argv[2], encoding="utf-8"))
    forms, function = collections.defaultdict(set), set(GRAMMAR)
    for r in csv.DictReader(open(sys.argv[3], encoding="utf-8"), delimiter="\t", quoting=csv.QUOTE_NONE):
        forms[r["ortho"]].add(r["lemme"])
        if r["cgram"].startswith(FUNCTION_CG):
            function.add(r["lemme"])
    core_level = {}
    for w in known_words:
        if w["source"] == "core":
            core_level[w["lemma"]] = min(core_level.get(w["lemma"], 9), LEVELS.index(w["level"]))
    lemmas = lambda text: [forms.get(t) or {t} for t in TOKEN.findall(text.lower().replace("’", "'").replace("'", " "))]
    taught = set()
    rows = []
    for l in sorted(lessons, key=lambda x: x["order"]):
        for v in l["vocabulary"]:
            for ls in lemmas(v):
                taught |= ls
        li = LEVELS.index(l["level"])
        total, unknown = 0, collections.Counter()
        for text in l["french"]:
            for ls in lemmas(text):
                total += 1
                if ls & function or ls & taught or any(core_level.get(x, 9) <= li for x in ls):
                    continue
                if all(x not in forms for x in ls) and not any(x in core_level for x in ls):
                    continue  # names (Louis, Montréal) and numbers
                unknown[min(ls)] += 1
        rows.append({"key": l["key"], "level": l["level"], "tokens": total, "unknown_pct": round(100 * sum(unknown.values()) / max(total, 1), 1), "unknown": unknown.most_common(12)})
    json.dump(rows, open(sys.argv[4], "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    by = collections.defaultdict(list)
    for r in rows:
        by[r["level"]].append(r["unknown_pct"])
    for lv in LEVELS:
        print(lv, "mean unknown %", round(sum(by[lv]) / len(by[lv]), 1), "max", max(by[lv]))
    for r in sorted(rows, key=lambda r: -r["unknown_pct"])[:15]:
        print(f"{r['key']:28s} {r['level']} {r['unknown_pct']:5.1f}%  {', '.join(w for w, _ in r['unknown'])}")


if __name__ == "__main__":
    main()
