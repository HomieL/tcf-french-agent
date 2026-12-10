"""
Check every French sentence with a local LanguageTool server (https://languagetool.org, LGPL), run as:
    java -cp languagetool-server.jar org.languagetool.server.HTTPServer --port 8081
The public API forbids automated batch use, so this needs the local server.

Usage: python -I -X utf8 scripts/quality/languagetool.py <french.json> <out.json> [port]
"""
import collections, json, sys, time, urllib.parse, urllib.request

# Typography only (non-breaking spaces before ? ! : ;, curly apostrophes): the app normalizes these itself.
DISABLED = ["FRENCH_WHITESPACE", "FRENCH_WHITESPACE_STRICT", "APOS_TYP", "APOS_INCORRECT", "UPPERCASE_SENTENCE_START",
            "ESPACE_APRES_POINT", "WHITESPACE_RULE", "DOUBLE_PUNCTUATION", "FRENCH_WORD_REPEAT_BEGINNING_RULE", "TIRET"]


def check(text, port):
    data = urllib.parse.urlencode({"text": text, "language": "fr", "disabledRules": ",".join(DISABLED)}).encode()
    req = urllib.request.Request(f"http://localhost:{port}/v2/check", data=data)
    return json.load(urllib.request.urlopen(req, timeout=300))["matches"]


def main():
    items = json.load(open(sys.argv[1], encoding="utf-8"))
    port = sys.argv[3] if len(sys.argv) > 3 else "8081"
    for _ in range(60):
        try:
            check("Bonjour.", port); break
        except Exception:
            time.sleep(2)
    results, batch, spans, size = [], [], [], 0

    def flush():
        nonlocal batch, spans, size
        if not batch:
            return
        text = "\n\n".join(batch)
        for m in check(text, port):
            for (start, end, item) in spans:
                if start <= m["offset"] < end:
                    results.append({
                        "id": item["id"], "where": item["where"], "text": item["text"],
                        "rule": m["rule"]["id"], "category": m["rule"]["category"]["id"], "message": m["message"],
                        "found": item["text"][m["offset"] - start: m["offset"] - start + m["length"]],
                        "suggestions": [r["value"] for r in m.get("replacements", [])[:3]],
                    })
                    break
        batch, spans, size = [], [], 0

    for it in items:
        start = size + (2 if batch else 0)
        batch.append(it["text"])
        spans.append((start, start + len(it["text"]), it))
        size = start + len(it["text"])
        if size > 15000:
            flush()
    flush()
    json.dump(results, open(sys.argv[2], "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    flagged = {r["id"] for r in results}
    print(f"checked {len(items)} sentences; {len(results)} issues in {len(flagged)} sentences")
    by_where = collections.Counter(r["where"] for r in results)
    print("by place:", dict(by_where))
    print("by rule:", collections.Counter(r["rule"] for r in results).most_common(25))


if __name__ == "__main__":
    main()
