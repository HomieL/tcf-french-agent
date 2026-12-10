"""
Collect a reference corpus of authentic French texts that a TCF Canada candidate needs to read: settlement pages
from canada.ca, services pages from quebec.ca, and Radio-Canada news. The texts are used only to compute
coverage statistics (scripts/quality/coverage.py); they are not committed. The URL list is written next to them.

Usage: python -I -X utf8 scripts/quality/fetch_corpus.py <out-dir>
       python -I -X utf8 scripts/quality/fetch_corpus.py <test-dir> --test <first-corpus-dir>   (held-out pages)
"""
import html.parser
import json
import re
import sys
import time
import urllib.parse
import urllib.request

UA = {"User-Agent": "Mozilla/5.0 (compatible; tcf-coach-corpus/0.1; vocabulary coverage study, low rate)"}
SEEDS = [
    ("https://www.canada.ca/fr/immigration-refugies-citoyennete/services/nouveaux-immigrants.html", "/fr/immigration-refugies-citoyennete/services/nouveaux-immigrants", 30),
    ("https://www.canada.ca/fr/immigration-refugies-citoyennete/services/citoyennete-canadienne.html", "/fr/immigration-refugies-citoyennete/services/citoyennete-canadienne", 8),
    ("https://www.quebec.ca/sante", "/sante", 15),
    ("https://www.quebec.ca/habitation-territoire", "/habitation-territoire", 10),
    ("https://www.quebec.ca/emploi", "/emploi", 10),
    ("https://www.quebec.ca/education", "/education", 10),
    ("https://www.quebec.ca/famille-et-soutien-aux-personnes", "/famille-et-soutien-aux-personnes", 8),
    ("https://www.quebec.ca/transports", "/transports", 6),
    ("https://www.ontario.ca/fr/page/votre-sante", "/fr/page", 25),
]
# A second, disjoint set of pages for a held-out test: words added from the first corpus are judged on these.
TEST_SEEDS = [
    ("https://www.quebec.ca/justice-et-etat-civil", "/justice-et-etat-civil", 12),
    ("https://www.quebec.ca/finances", "/finances", 12),
    ("https://www.quebec.ca/entreprises-et-travailleurs-autonomes", "/entreprises-et-travailleurs-autonomes", 10),
    ("https://www.quebec.ca/culture", "/culture", 8),
    ("https://www.quebec.ca/tourisme-et-loisirs", "/tourisme-et-loisirs", 8),
    ("https://www.ontario.ca/fr/page/emploi-et-travail", "/fr/page", 20),
]
# News: French Wikinews (CC BY 2.5). Radio-Canada's feed is for personal use only, so it is not used.
WIKINEWS = "https://fr.wikinews.org/w/api.php"
SKIP = {"script", "style", "nav", "header", "footer", "noscript", "svg", "form", "button", "aside"}


class Extract(html.parser.HTMLParser):
    def __init__(self):
        super().__init__()
        self.depth_skip = 0
        self.in_main = 0
        self.main_text, self.all_text, self.links = [], [], []

    def handle_starttag(self, tag, attrs):
        if tag in SKIP:
            self.depth_skip += 1
        if tag == "main":
            self.in_main += 1
        if tag == "a":
            href = dict(attrs).get("href")
            if href:
                self.links.append(href)
        if tag in ("p", "li", "h1", "h2", "h3", "h4", "td", "br", "div"):
            (self.main_text if self.in_main else self.all_text).append("\n")

    def handle_endtag(self, tag):
        if tag in SKIP and self.depth_skip:
            self.depth_skip -= 1
        if tag == "main" and self.in_main:
            self.in_main -= 1

    def handle_data(self, data):
        if self.depth_skip:
            return
        (self.main_text if self.in_main else self.all_text).append(data)


def get(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=30) as r:
        if "html" not in r.headers.get("Content-Type", "") and "xml" not in r.headers.get("Content-Type", ""):
            return None
        return r.read().decode("utf-8", errors="replace")


def text_of(html):
    p = Extract()
    p.feed(html)
    raw = "".join(p.main_text) or "".join(p.all_text)
    lines = [re.sub(r"\s+", " ", ln).strip() for ln in raw.split("\n")]
    # Keep prose: lines of several words (drops menus, buttons, dates).
    return "\n".join(ln for ln in lines if len(ln.split()) >= 6), p.links


def main():
    out = sys.argv[1]
    test = len(sys.argv) > 2 and sys.argv[2] == "--test"
    exclude = set()
    if test:
        try:
            exclude = {d["url"] for d in json.load(open(f"{sys.argv[3]}/corpus.json", encoding="utf-8"))}
        except (IndexError, FileNotFoundError):
            pass
    docs = []
    for seed, prefix, limit in TEST_SEEDS if test else SEEDS:
        host = urllib.parse.urlparse(seed).netloc
        queue, seen, got = [seed], set(), 0
        while queue and got < limit:
            url = queue.pop(0)
            if url in seen:
                continue
            seen.add(url)
            try:
                page = get(url)
            except Exception as e:
                print("skip", url, repr(e)[:80], flush=True)
                continue
            time.sleep(1.0)
            if not page:
                continue
            text, links = text_of(page)
            for href in links:
                u = urllib.parse.urljoin(url, href).split("#")[0].split("?")[0]
                pu = urllib.parse.urlparse(u)
                if pu.netloc == host and pu.path.startswith(prefix) and u not in seen and not re.search(r"\.(pdf|jpg|png|zip)$", u):
                    queue.append(u)
            if len(text.split()) >= 150 and url not in exclude:
                docs.append({"url": url, "source": host, "text": text})
                got += 1
        print(host, prefix, got, flush=True)
    # General topics in plain French: Vikidia (CC BY-SA). News: Wikinews (CC BY 2.5).
    for api, base, source, min_words, want in [] if test else [
        (WIKINEWS, "https://fr.wikinews.org/wiki/", "fr.wikinews.org", 120, 20),
        ("https://fr.vikidia.org/w/api.php", "https://fr.vikidia.org/wiki/", "fr.vikidia.org", 200, 25),
    ]:
        n = 0
        params = {"action": "query", "generator": "random", "grnnamespace": "0", "grnlimit": "20", "prop": "extracts",
                  "explaintext": "1", "format": "json"}
        for _ in range(15):
            if n >= want:
                break
            try:
                data = json.load(urllib.request.urlopen(urllib.request.Request(api + "?" + urllib.parse.urlencode(params), headers=UA), timeout=30))
            except Exception as e:
                print(source, "skipped", repr(e)[:80])
                break
            for pg in data.get("query", {}).get("pages", {}).values():
                text = "\n".join(ln for ln in pg.get("extract", "").split("\n") if len(ln.split()) >= 6)
                if len(text.split()) >= min_words and n < want:
                    docs.append({"url": base + urllib.parse.quote(pg["title"].replace(" ", "_")), "source": source, "text": text})
                    n += 1
            time.sleep(1.0)
        print(source, n, flush=True)
    with open(f"{out}/corpus.json", "w", encoding="utf-8") as f:
        json.dump(docs, f, ensure_ascii=False)
    with open(f"{out}/urls.txt", "w", encoding="utf-8") as f:
        f.write("\n".join(d["url"] for d in docs) + "\n")
    print("documents", len(docs), "words", sum(len(d["text"].split()) for d in docs))


if __name__ == "__main__":
    main()
