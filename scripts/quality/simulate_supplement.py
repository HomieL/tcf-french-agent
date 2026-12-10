"""
How much would adding frequently missing words raise coverage on texts they were NOT chosen from?
Splits the corpus in two (alternate documents within each source), picks missing words on one half, measures
coverage on the other, and the reverse; reports the average.

Usage: python -I -X utf8 scripts/quality/simulate_supplement.py <corpus.json> <Lexique383.tsv> <known.json>
"""
import collections, csv, json, re, sys

sys.path.insert(0, __import__("os").path.dirname(__file__))
from coverage import FUNCTION_CG, GRAMMAR, LEVELS, TOKEN  # noqa: E402

csv.field_size_limit(10**9)


def main():
    docs = json.load(open(sys.argv[1], encoding="utf-8"))
    forms, freq, function = collections.defaultdict(set), collections.Counter(), set(GRAMMAR)
    for r in csv.DictReader(open(sys.argv[2], encoding="utf-8"), delimiter="\t", quoting=csv.QUOTE_NONE):
        forms[r["ortho"]].add(r["lemme"])
        if r["cgram"].startswith(FUNCTION_CG):
            function.add(r["lemme"])
        if r["ortho"] == r["lemme"]:
            freq[r["lemme"]] = max(freq[r["lemme"]], float(r["freqlemfilms2"] or 0), float(r["freqlemlivres"] or 0))
    known = set()
    for w in json.load(open(sys.argv[3], encoding="utf-8")):
        for tok in TOKEN.findall(w["text"].lower().replace("'", " ")) if w["source"] == "lesson" else [w["lemma"]]:
            known |= (forms.get(tok) or {tok}) if w["source"] == "lesson" else {tok}
    by_source = collections.defaultdict(list)
    for d in docs:
        by_source[d["source"]].append(d)
    halves = ([], [])
    for ds in by_source.values():
        for i, d in enumerate(ds):
            halves[i % 2].append(d)

    def toks(ds):
        for d in ds:
            for t in TOKEN.findall(d["text"].lower().replace("’", "'").replace("'", " ")):
                lems = forms.get(t)
                if lems:
                    yield lems

    def cov(ds, ks):
        tot = cov_ = 0
        for lems in toks(ds):
            tot += 1
            cov_ += bool(lems & function or lems & ks)
        return 100 * cov_ / tot

    def missing(ds):
        df = collections.Counter()
        for d in ds:
            seen = set()
            for lems in toks([d]):
                if lems & function or lems & known:
                    continue
                seen.add(max(lems, key=lambda l: freq[l]))
            df.update(seen)
        # Words in at least 2 documents, ranked by documents then general frequency.
        return [l for l, n in sorted(df.items(), key=lambda kv: (-kv[1], -freq[kv[0]])) if n >= 2]

    for k in (0, 100, 200, 300, 500):
        scores = []
        for a, b in ((0, 1), (1, 0)):
            add = set(missing(halves[a])[:k])
            scores.append(cov(halves[b], known | add))
        print(f"add {k:3d} words -> held-out coverage {sum(scores) / 2:.1f}%")


if __name__ == "__main__":
    main()
