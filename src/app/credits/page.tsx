import Link from "next/link";

const SOURCES = [
  {
    name: "FLELex (CENTAL, UCLouvain)",
    use: "CEFR level of each core word, from word frequencies in French-as-a-foreign-language textbooks.",
    licence: "CC BY-NC-SA 4.0",
    url: "https://cental.uclouvain.be/cefrlex/flelex/",
    cite: "François, Gala, Watrin & Fairon (2014), FLELex: a graded lexical resource for French foreign learners, LREC 2014.",
  },
  {
    name: "Lexique 3.83",
    use: "Part of speech, gender and general frequency of each word, and the word forms used to explain mistakes without AI.",
    licence: "CC BY-SA 4.0",
    url: "http://www.lexique.org",
    cite: "New, Pallier, Brysbaert & Ferrand (2004), Lexique 2: A new French lexical database, Behavior Research Methods 36(3).",
  },
  { name: "WikDict (from Wiktionary)", use: "English glosses, corrected by review.", licence: "CC BY-SA 4.0", url: "https://www.wikdict.com", cite: null },
  {
    name: "Tatoeba",
    use: "Example sentences written by native speakers, with English translations. Each card links to its sentence and author.",
    licence: "CC BY 2.0 FR",
    url: "https://tatoeba.org",
    cite: null,
  },
  {
    name: "Lingua Libre (Wikimedia France)",
    use: "Recordings of words by native speakers, played from Wikimedia Commons. Each card names and links its speaker.",
    licence: "CC BY-SA 4.0",
    url: "https://lingualibre.org",
    cite: null,
  },
  {
    name: "Eaquals / CIEP, Inventaire linguistique des contenus clés des niveaux du CECRL (2015)",
    use: "The order and levels of the learning-path lessons (no text reused).",
    licence: "© Eaquals",
    url: "https://www.eaquals.org/resources/inventaire-des-contenus-cles-aux-niveaux-du-cecr/",
    cite: null,
  },
  {
    name: "MIFI, Programme-cadre de français pour les personnes immigrantes adultes au Québec (2011)",
    use: "Situations used for the A1–A2 units (no text reused).",
    licence: "© Gouvernement du Québec",
    url: "https://www.quebec.ca/immigration/aide-organismes-integration-immigration/documents-pedagogiques-reference-francisation",
    cite: null,
  },
];

export default function CreditsPage() {
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Credits and sources</h1>
        <p className="text-sm text-muted">
          The lessons are original. The core vocabulary is built from the open datasets below and corrected by review; the derived data in
          the repository keeps each source&apos;s licence. See also the{" "}
          <Link href="/privacy" className="underline">
            privacy page
          </Link>
          .
        </p>
      </div>
      <ul className="space-y-3">
        {SOURCES.map((s) => (
          <li key={s.name} className="card space-y-1 text-sm">
            <a href={s.url} className="font-medium underline" target="_blank" rel="noreferrer">
              {s.name}
            </a>
            <p>{s.use}</p>
            <p className="text-muted">Licence: {s.licence}</p>
            {s.cite && <p className="text-xs text-muted">{s.cite}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
