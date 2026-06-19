# 🎓 Le Portail des apprenants

Une web-app de **petits outils ludiques** (quiz, escape games, défis, simulateurs)
pour apprendre et expérimenter autour des grandes transitions :

- 💻 **Transition numérique**
- 🌱 **Transition écologique**
- 📰 **Éducation aux médias et à l'information (EMI)**
- 🛡️ **Cyber-malveillance / cybersécurité**
- 👨‍👩‍👧 **Parentalité numérique**
- ♻️ **Développement durable**

## ✨ Principes clés

- **Sans données personnelles.** Aucun nom, email ou mot de passe. Chaque apprenant
  reçoit un **code anonyme mémorisable** (ex. `Renard-Bleu-742`) qui sert d'unique
  identité. Compatible avec une démarche RGPD de minimisation des données.
- **Suivi détaillé par apprenant.** Chaque interaction (réponses, scores, indices,
  temps passé…) est enregistrée et consultable dans un **tableau de bord formateur**.
- **100 % pilotable depuis l'admin.** Créez, éditez, dupliquez, supprimez et
  chronométrez les activités ; rédigez des **leçons et tutos** (Markdown) ; assemblez
  des **parcours guidés** ; gérez les **thématiques** — le tout sans toucher au code.
- **Pensé pour les novices.** Interface simple, ludique, encourageante et accessible.
- **Zéro dépendance, auto-hébergeable.** Le serveur n'utilise que Node.js (module
  natif `node:sqlite` + `http`). Pas de `npm install`, pas de chaîne d'approvisionnement,
  pas de build.

## 🚀 Démarrage rapide

Prérequis : **Node.js ≥ 22.5** (pour le module SQLite natif).

```bash
# 1. Configurer (optionnel mais recommandé)
cp .env.example .env
#   puis éditer .env pour définir ADMIN_PASSWORD

# 2. Lancer
npm start
```

Puis ouvrir :

- Application apprenants : <http://localhost:3000/>
- Tableau de bord formateur : <http://localhost:3000/admin>

> En développement : `npm run dev` (redémarrage automatique).

## ⚙️ Configuration (`.env`)

| Variable         | Rôle                                             | Défaut               |
|------------------|--------------------------------------------------|----------------------|
| `PORT`           | Port d'écoute HTTP                               | `3000`               |
| `ADMIN_PASSWORD` | Mot de passe du tableau de bord `/admin`        | `change-moi` ⚠️      |
| `DB_PATH`        | Fichier de base SQLite                           | `./data/portail.db`  |

> ⚠️ **Changez `ADMIN_PASSWORD`** avant toute mise en ligne. Servez le site
> derrière HTTPS (reverse proxy) en production.

## 🚀 Mettre en ligne (production)

Le serveur peut tourner derrière n'importe quel reverse-proxy (Nginx, Caddy,
Apache…) qui gère le HTTPS et transmet le trafic au port Node. Trois points
clés en production :

- **Node ≥ 22.5** (pour `node:sqlite`).
- **`DB_PATH`** sur un emplacement **persistant** (et idéalement **hors** du
  dossier de code, pour ne pas écraser la base lors des mises à jour).
- **`ADMIN_PASSWORD`** défini sur une vraie valeur.

### Hébergement mutualisé cPanel (o2switch, Passenger)

Sur un hébergement de type **o2switch** (cPanel + Phusion Passenger), utilisez
le point d'entrée **`loader.cjs`** fourni à la racine : Passenger ne démarre pas
directement une application ESM, et ce petit pont CommonJS importe le serveur.
Dans « Setup Node.js App », réglez **Application startup file = `loader.cjs`**.

👉 Guide complet, pas à pas (sous-domaine, HTTPS, variables, mises à jour,
sauvegardes, dépannage) : **[DEPLOY-O2SWITCH.md](DEPLOY-O2SWITCH.md)**.

## 🛠️ Gérer le contenu depuis l'espace formateur

Tout le contenu vit en base SQLite et se gère depuis **`/admin`** (7 onglets) :

- **🎮 Activités** — créer/éditer/dupliquer/supprimer des **quiz**, **escape games**,
  **défis** et **simulateurs** via des formulaires dédiés. Chaque activité peut être
  mise en **brouillon** ou **publiée**, et **chronométrée** (limite de temps avec
  compte à rebours et envoi automatique). Un mode **« édition avancée (JSON) »**
  donne la main complète sur la structure.
- **📚 Leçons & tutos** — rédiger des pages de contenu en **Markdown** (avec aperçu
  en direct), catégorisées en *leçon*, *tuto* ou *ressource*.
- **🛤️ Parcours** — assembler une suite ordonnée d'activités et de leçons ;
  l'apprenant est guidé d'étape en étape avec une barre de progression.
- **📖 Glossaire** — gérer le **dictionnaire du numérique** présenté aux apprenants :
  ajouter/éditer/supprimer des termes (définition simple + comparaison imagée +
  synonymes), classés par catégories.
- **🎨 Thèmes** — gérer les thématiques (nom, icône, couleur).
- **🔁 Import / Export** — **sauvegarder** tout le contenu en un fichier JSON, et
  **importer** des packs prêts à l'emploi (voir ci-dessous). L'import ne touche
  **jamais** aux apprenants ni à leurs résultats.
- **📊 Tableau de bord** — suivi anonyme par apprenant + export CSV.

> Les modifications sont immédiates : pas besoin de redémarrer le serveur.

### 📦 Importer un pack de contenu

Des **packs** thématiques prêts à l'emploi sont fournis dans `data/imports/`.
Pour les ajouter à une instance **déjà en service** (sans repartir de zéro) :

1. Ouvrez **`/admin`** → onglet **🔁 Import / Export**.
2. Choisissez le fichier (ex. `data/imports/numerique-complet.json`) **ou** collez son JSON.
3. Mode **« Fusionner »** (ajoute / met à jour par `slug`) ou **« Remplacer »**
   (efface tout le contenu existant puis importe). Cliquez sur **Importer**.

Pack fourni :

- **`numerique-complet.json`** — *Tout le numérique* : 2 thèmes (vie privée, IA),
  8 quiz, 2 défis, 1 escape game, 8 leçons/tutos et 4 parcours couvrant
  cybersécurité, données personnelles & RGPD, réseaux sociaux, désinformation,
  intelligence artificielle, arnaques en ligne et citoyenneté numérique.

Le format d'un pack est exactement celui produit par l'**Export** :
`{ themes[], activities[], lessons[], parcours[], glossary[] }`.

## 📖 Glossaire du numérique

Une **page dédiée** (`/#/glossaire`, lien « Glossaire » dans l'en-tête) propose un
**dictionnaire pour débutants** : chaque terme est expliqué simplement et illustré
par une **comparaison imagée** du quotidien. La page offre une **recherche**
instantanée (insensible aux accents, qui cherche aussi dans les synonymes) et deux
tris : **A → Z** (avec index alphabétique) ou **par thème**. Elle est consultable
**sans code apprenant**.

Le glossaire est **amorcé automatiquement** depuis `data/glossary.json` (≈ 155
termes répartis en 8 catégories) — y compris sur une base déjà existante, puisque
chaque table s'amorce indépendamment. Il s'édite ensuite depuis l'onglet
**📖 Glossaire** de l'admin et fait partie de l'**Import / Export**.

> Pour enrichir une base **déjà amorcée** (où le glossaire ne se recharge plus),
> importez `data/imports/glossaire-complement.json` (mode « Fusionner ») : il ajoute
> les termes manquants sans toucher aux autres.

## 🧮 Convertisseur de poids de fichiers

Une autre **page dédiée** (`/#/convertisseur`, lien « Convertisseur ») aide à
comprendre la taille des fichiers : on saisit une valeur (octets, Ko, Mo, Go, To)
et **la conversion s'affiche en direct** dans toutes les unités. Un **référentiel
de couleurs** (avec légende) indique d'un coup d'œil si un fichier est *Minuscule*,
*Léger*, *Moyen*, *Lourd*, *Très lourd* ou *Énorme*, et des **repères concrets**
cliquables (SMS, photo, MP3, film, jeu…) permettent de se faire une idée. Toute la
logique est isolée et testée dans `public/js/lib/filesize.js`.

### Amorçage (contenu « usine »)

Au **premier démarrage**, chaque table vide est amorcée à partir des fichiers JSON
de `data/` (`activities/`, `lessons/`, `parcours/`, `themes.json`, `glossary.json`).
Ensuite, **la base de données fait foi** : les fichiers servent uniquement de
contenu initial / d'exemples versionnés. Pour repartir du contenu d'usine,
supprimez le fichier `data/portail.db` et relancez.

## 🧩 Format des fichiers d'amorçage

Une activité d'amorçage = **un fichier JSON** dans `data/activities/`. Le `type`
détermine le moteur de jeu utilisé côté client.

| `type`    | Outil                | Champs principaux                                  |
|-----------|----------------------|----------------------------------------------------|
| `quiz`    | Quiz à choix unique  | `questions[] { text, choices[], answer, explanation }` |
| `escape`  | Escape game / parcours | `intro`, `steps[] { puzzle }`, `outro`           |
| `enigma`  | Défis courts         | `challenges[] { format: truefalse \| choice \| text }` |
| `counter` | Compteur / simulateur | `inputs[] { factor }`, `tiers[]`, `tips[]`         |

Champs communs : `slug`, `type`, `theme`, `title`, `description`, `icon`,
`level`, `estimatedMinutes`, `timeLimitSeconds` (chrono), `status`
(`published`/`draft`). Les thèmes disponibles sont définis dans `data/themes.json`.

Les **leçons** (`data/lessons/*.json`) ont un champ `body` en Markdown et une
`category` (`lecon`/`tuto`/`ressource`). Les **parcours**
(`data/parcours/*.json`) listent des `items[] { kind: "activity"|"lesson", ref }`.

Exemple minimal (`data/activities/mon-quiz.json`) :

```json
{
  "slug": "mon-quiz",
  "type": "quiz",
  "theme": "transition-numerique",
  "title": "Mon quiz",
  "icon": "💡",
  "questions": [
    {
      "id": "q1",
      "text": "Une question ?",
      "choices": [
        { "id": "a", "text": "Réponse A" },
        { "id": "b", "text": "Réponse B" }
      ],
      "answer": "b",
      "explanation": "Parce que…"
    }
  ]
}
```

Ces fichiers ne sont lus **qu'au premier démarrage** (base vide). Ensuite,
gérez tout depuis l'espace formateur.

## 🗂️ Structure du projet

```
portail/
├── server/                 # Serveur Node natif (API + statique)
│   ├── index.js            # Routeur HTTP (public + CRUD admin)
│   ├── db.js               # Suivi : apprenants, événements, tentatives
│   ├── content.js          # Contenu : activités/leçons/parcours/thèmes/glossaire + amorçage
│   └── lib/                # config, codes anonymes, slugs, auth, helpers
├── data/
│   ├── themes.json         # Thématiques (amorçage)
│   ├── glossary.json       # Glossaire du numérique (amorçage)
│   ├── activities/*.json   # Activités (amorçage)
│   ├── lessons/*.json      # Leçons & tutos (amorçage)
│   ├── parcours/*.json     # Parcours (amorçage)
│   ├── imports/*.json      # Packs de contenu à importer depuis l'admin
│   └── portail.db          # Base SQLite (créée au 1er lancement, non versionnée)
├── public/                 # Frontend apprenant (HTML/CSS/JS, sans build)
│   ├── index.html, css/, js/
│   ├── js/engines/         # quiz, escape, enigma, counter, lesson
│   ├── js/lib/markdown.js  # Rendu Markdown
│   └── admin/              # Espace formateur (shell + éditeurs par onglet)
└── test/                   # Tests (backend + moteurs, mini-DOM headless)
```

## 🔐 Données & vie privée

Le serveur ne stocke **que des données pédagogiques anonymes** :

- `learners` : le code anonyme, sa date de création / dernière visite ;
- `attempts` : les tentatives terminées (activité, score, durée) ;
- `events` : le journal fin des interactions.

Aucune adresse IP, aucun nom, aucun identifiant personnel n'est conservé. La
correspondance éventuelle entre un code et une personne reste **hors de
l'application** (gérée par le formateur, par exemple via la distribution des codes).

## 🧪 Tests

```bash
npm test
```

## 📄 Licence

[AGPL-3.0-or-later](LICENSE).
