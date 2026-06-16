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

## 🧩 Ajouter une activité (sans coder)

Une activité = **un fichier JSON** dans `data/activities/`. Le `type` détermine
le moteur de jeu utilisé côté client.

| `type`    | Outil                | Champs principaux                                  |
|-----------|----------------------|----------------------------------------------------|
| `quiz`    | Quiz à choix unique  | `questions[] { text, choices[], answer, explanation }` |
| `escape`  | Escape game / parcours | `intro`, `steps[] { puzzle }`, `outro`           |
| `enigma`  | Défis courts         | `challenges[] { format: truefalse \| choice \| text }` |
| `counter` | Compteur / simulateur | `inputs[] { factor }`, `tiers[]`, `tips[]`         |

Champs communs : `slug`, `type`, `theme`, `title`, `description`, `icon`,
`level`, `estimatedMinutes`. Les thèmes disponibles sont définis dans
`data/themes.json`.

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

Le fichier est pris en compte au **redémarrage** du serveur.

## 🗂️ Structure du projet

```
portail/
├── server/                 # Serveur Node natif (API + statique)
│   ├── index.js            # Routeur HTTP
│   ├── db.js               # Schéma + accès SQLite (node:sqlite)
│   └── lib/                # config, génération de codes, auth, helpers
├── data/
│   ├── themes.json         # Thématiques
│   ├── activities/*.json   # Contenu des activités
│   └── portail.db          # Base SQLite (créée au 1er lancement, non versionnée)
└── public/                 # Frontend (HTML/CSS/JS, sans build)
    ├── index.html, css/, js/, js/engines/
    └── admin/              # Tableau de bord formateur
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
