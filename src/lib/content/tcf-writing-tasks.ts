/**
 * Layer 4 content: original TCF-style writing prompts written for this project. They follow the
 * official task structure (see official-rules.ts) but are not taken from any exam, recalled exam
 * item, or textbook.
 */

export const WRITING_TASK_PROVENANCE = "Original practice prompt written for this project. Not an exam item.";

export interface TcfWritingTask {
  key: string;
  task: 1 | 2 | 3;
  title: string;
  instructions: string;
  prompt: string;
  /** Task 3 only: the two viewpoints to compare. */
  documents: { author: string; text: string }[];
}

export const TCF_WRITING_TASKS: TcfWritingTask[] = [
  {
    key: "t1-nouveau-voisin",
    task: 1,
    title: "Invite a new neighbour",
    instructions: "Rédigez un message.",
    prompt:
      "Vous venez d'emménager dans un nouveau quartier. Écrivez un message à votre voisin ou voisine pour vous présenter et l'inviter à prendre un café chez vous samedi. Précisez l'heure et comment trouver votre appartement.",
    documents: [],
  },
  {
    key: "t1-conseils-visite",
    task: 1,
    title: "Weekend tips for a colleague",
    instructions: "Rédigez un message.",
    prompt:
      "Un ou une collègue va passer un week-end dans votre ville et vous demande des conseils. Écrivez-lui un message pour recommander deux activités et un restaurant, en expliquant vos choix.",
    documents: [],
  },
  {
    key: "t1-absence-cours",
    task: 1,
    title: "Missing a class",
    instructions: "Rédigez un message.",
    prompt:
      "Vous ne pourrez pas assister à votre cours de français jeudi soir. Écrivez un message à votre professeur ou professeure pour vous excuser, expliquer pourquoi et demander comment rattraper la séance.",
    documents: [],
  },
  {
    key: "t2-premier-hiver",
    task: 2,
    title: "Blog post: my first winter",
    instructions: "Rédigez un article de blogue.",
    prompt:
      "Vous écrivez pour le blogue d'une association de nouveaux arrivants. Racontez votre premier hiver au Canada : ce qui vous a surpris, les difficultés que vous avez rencontrées et vos conseils pour bien s'y préparer.",
    documents: [],
  },
  {
    key: "t2-benevolat",
    task: 2,
    title: "Article: an experience that changed me",
    instructions: "Rédigez un article.",
    prompt:
      "Le journal de votre quartier ouvre une rubrique « Une expérience qui m'a changé ». Écrivez un article sur une expérience de bénévolat ou d'entraide que vous avez vécue et sur ce qu'elle vous a appris.",
    documents: [],
  },
  {
    key: "t2-reclamation",
    task: 2,
    title: "Complaint to customer service",
    instructions: "Rédigez un courriel.",
    prompt:
      "Vous avez acheté en ligne un appareil qui ne fonctionne pas. Écrivez un courriel au service à la clientèle pour décrire le problème, rappeler les démarches que vous avez déjà faites et demander une solution précise.",
    documents: [],
  },
  {
    key: "t3-teletravail",
    task: 3,
    title: "Remote work: for or against?",
    instructions: "Lisez les deux documents, puis rédigez un texte.",
    prompt:
      "Vous participez à un forum en ligne sur le travail. Présentez les deux points de vue ci-dessous, puis donnez votre opinion en l'argumentant.",
    documents: [
      {
        author: "Nadia, comptable",
        text: "Depuis que je travaille de la maison trois jours par semaine, je gagne près de deux heures par jour. Je suis plus concentrée, je mange mieux et je vois davantage mes enfants. Pour moi, revenir au bureau tous les jours serait un recul.",
      },
      {
        author: "Julien, technicien",
        text: "Le télétravail isole. Les nouveaux employés apprennent beaucoup moins vite quand ils ne voient pas leurs collègues. Et à la maison, la frontière entre le travail et la vie privée disparaît : on finit par répondre à ses courriels le soir.",
      },
    ],
  },
  {
    key: "t3-voitures-centre-ville",
    task: 3,
    title: "Cars out of downtown?",
    instructions: "Lisez les deux documents, puis rédigez un texte.",
    prompt:
      "Votre ville envisage d'interdire les voitures dans une partie du centre-ville. Le journal local publie deux réactions. Présentez ces deux points de vue, puis donnez votre opinion en l'argumentant.",
    documents: [
      {
        author: "Amélie, commerçante",
        text: "Mes clients viennent souvent de loin et en voiture. Si on leur interdit l'accès, ils iront dans les centres commerciaux de banlieue. Les petits commerces du centre risquent de fermer les uns après les autres.",
      },
      {
        author: "Karim, cycliste",
        text: "Les villes qui ont fermé leur centre aux voitures sont devenues plus calmes et plus agréables. On respire mieux, les terrasses se remplissent et les familles se promènent sans danger. C'est bon pour la santé comme pour le commerce.",
      },
    ],
  },
  {
    key: "t3-cellulaires-ecole",
    task: 3,
    title: "Phones at school",
    instructions: "Lisez les deux documents, puis rédigez un texte.",
    prompt:
      "Un magazine de parents ouvre un débat sur les téléphones cellulaires à l'école. Présentez les deux points de vue ci-dessous, puis donnez votre opinion en l'argumentant.",
    documents: [
      {
        author: "Mme Tremblay, enseignante",
        text: "Depuis que les cellulaires sont interdits en classe, mes élèves sont plus attentifs et se parlent davantage à la récréation. Les écrans les distrayaient constamment et favorisaient parfois l'intimidation en ligne.",
      },
      {
        author: "Lucas, parent",
        text: "Mon fils prend l'autobus seul et je veux pouvoir le joindre. De plus, le téléphone peut être un excellent outil pour apprendre : dictionnaires, recherches, applications éducatives. Il faut enseigner à bien l'utiliser plutôt que l'interdire.",
      },
    ],
  },
];

export function findWritingTask(key: string): TcfWritingTask | undefined {
  return TCF_WRITING_TASKS.find((t) => t.key === key);
}
