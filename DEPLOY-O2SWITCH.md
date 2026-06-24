# 🚀 Mettre le Portail en ligne sur o2switch (sous-domaine)

Ce guide explique, **pas à pas**, comment publier le portail sur un
**sous-domaine** (ex. `portail.mondomaine.fr`) depuis un hébergement
**o2switch** (cPanel). Aucune ligne de commande n'est obligatoire.

> **Pourquoi ça marche bien ici :** o2switch propose Node.js **22 et 24**
> (nécessaires pour la base `node:sqlite`), un **système de fichiers persistant**
> (la base SQLite est conservée), le **HTTPS gratuit** (Let's Encrypt / AutoSSL),
> et exécute les apps Node via **Passenger**.

---

## ✅ Avant de commencer

- Un compte **o2switch** actif, avec accès au **cPanel**.
- Le **nom de domaine** déjà rattaché à l'hébergement (DNS chez o2switch).
- Le **code du portail** (cette archive / ce dépôt), à jour.

---

## Étape 1 — Créer le sous-domaine

1. Dans le **cPanel**, bloc **« Domaines »**, ouvrez **« Domaines »** (ou
   **« Sous-domaines »** selon la version).
2. Cliquez **« Créer un domaine »** et saisissez votre sous-domaine, par ex.
   `portail.mondomaine.fr`.
3. Laissez o2switch créer automatiquement le **dossier racine** (souvent
   `/home/VOTRE_UTILISATEUR/portail.mondomaine.fr`). Validez.

> Le **certificat HTTPS** se met en place tout seul (AutoSSL) dans les minutes
> ou heures qui suivent. On vérifiera à l'étape 6.

---

## Étape 2 — Mettre le code sur le serveur

Choisissez **une** méthode. La **A (ZIP)** est la plus simple pour débuter ;
la **B (Git)** facilite les mises à jour ensuite.

### Méthode A — Envoyer un ZIP (simple)

1. Sur **GitHub**, ouvrez le dépôt, sélectionnez la branche du portail, puis
   **« Code » → « Download ZIP »**.
2. Dans le cPanel, bloc **« Fichiers »** → **« Gestionnaire de fichiers »**.
3. Créez (ou ouvrez) un dossier pour l'application, par exemple
   `/home/VOTRE_UTILISATEUR/portail` *(de préférence **à la racine** du compte,
   pas dans le dossier public du sous-domaine)*.
4. **Téléversez** le ZIP dans ce dossier, puis **clic droit → Extraire**.
5. Vérifiez qu'au premier niveau du dossier on trouve bien `loader.cjs`,
   `package.json`, `server/`, `public/`, `data/`.

### Méthode B — Cloner depuis Git (mises à jour faciles)

1. Assurez-vous que le code à déployer est sur la branche **`main`** du dépôt
   (sinon, fusionnez votre branche dans `main` sur GitHub).
2. cPanel → bloc **« Fichiers »** → **« Git™ Version Control »** →
   **« Créer »**.
3. **Clone URL** : `https://github.com/informatiquecgbcreil/portail.git`
   (dépôt public = pas d'identifiants). **Chemin** : `portail`. Validez.
4. Pour les mises à jour : revenez ici → **« Gérer »** → **« Update from
   Remote »** (puis redémarrez l'app, étape 5).

---

## Étape 3 — Créer l'application Node.js

1. cPanel → bloc **« Logiciel »** → **« Setup Node.js App »**
   (*Configurer une application Node.js*).
2. Cliquez **« Create Application »** et remplissez :

| Champ | Valeur |
|---|---|
| **Node.js version** | **22** (ou **24**) — la plus récente proposée |
| **Application mode** | **Production** |
| **Application root** | le dossier du code, ex. `portail` |
| **Application URL** | choisissez le **sous-domaine** `portail.mondomaine.fr` (laissez le sous-répertoire vide) |
| **Application startup file** | **`loader.cjs`** |

3. Cliquez **« Create »**.

> 🔎 **Important : le fichier de démarrage est `loader.cjs`** (et non
> `server/index.js`). Passenger ne lance pas directement les modules ES ;
> `loader.cjs` sert de pont vers le serveur.

---

## Étape 4 — Variables d'environnement

Toujours dans **« Setup Node.js App »**, sur la fiche de votre application,
section **« Environment variables »**, ajoutez :

| Nom | Valeur | Rôle |
|---|---|---|
| `ADMIN_PASSWORD` | *(un mot de passe solide)* | Accès au tableau de bord `/admin` |
| `DB_PATH` | `/home/VOTRE_UTILISATEUR/portail-data/portail.db` | **Base SQLite, hors du dossier de l'app** |
| `NODE_ENV` | `production` | *(optionnel)* |
| `INTEGRATION_TOKEN` | *(jeton long et aléatoire)* | *(optionnel)* Active l'**API d'intégration ERP** ([INTEGRATION-ERP.md](INTEGRATION-ERP.md)) |

> ⚠️ **Le plus important : `DB_PATH` doit pointer HORS du dossier de
> l'application** (ici un dossier voisin `portail-data`). Ainsi, quand vous
> mettez le code à jour (ré-upload / git pull), **la base et les données des
> apprenants ne sont jamais écrasées**. Le dossier est créé automatiquement au
> premier lancement.

Enregistrez (**« Save »**).

---

## Étape 5 — Installer et démarrer

1. Sur la fiche de l'application, cliquez **« Run NPM Install »**
   *(le portail n'a aucune dépendance : l'opération est quasi instantanée et
   sans risque)*.
2. Cliquez **« Restart »** (ou **« Start »**).
3. L'application démarre. Au **premier lancement**, la base est **amorcée
   automatiquement** depuis les fichiers de `data/` (activités, leçons,
   parcours, glossaire…).

---

## Étape 6 — Vérifier le HTTPS

1. cPanel → bloc **« Sécurité »** → **« SSL/TLS Status »**.
2. Vérifiez que le sous-domaine a un certificat **valide** (cadenas vert). Si
   besoin, cliquez **« Run AutoSSL »** et patientez quelques minutes.

---

## Étape 7 — Tester 🎉

- Ouvrez **`https://portail.mondomaine.fr/`** → la page d'accueil du portail.
- Créez un **code apprenant**, lancez un quiz, ouvrez le **Glossaire** et le
  **Convertisseur**.
- Ouvrez **`https://portail.mondomaine.fr/admin`** → connectez-vous avec votre
  `ADMIN_PASSWORD`.

Si tout s'affiche : **c'est en ligne !**

---

## 🔄 Mettre l'application à jour plus tard

1. Mettez le nouveau code en place :
   - **Méthode A** : ré-extrayez le nouveau ZIP dans le dossier de l'app
     (vos données ne sont **pas** dedans, elles sont dans `DB_PATH`).
   - **Méthode B** : « Git Version Control » → **« Update from Remote »**.
2. cPanel → **« Setup Node.js App »** → votre app → **« Restart »**.

---

## 📦 Transférer le contenu créé en local vers le serveur

Si vous avez déjà enrichi le portail **sur votre ordinateur** (activités,
glossaire, parcours…), deux options pour le retrouver en ligne :

- **Le plus simple (recommandé) :** dans l'admin **local**, onglet
  **🔁 Import / Export → « Télécharger une sauvegarde »**. Puis sur le site **en
  ligne**, onglet **Import / Export → Importer** ce fichier (mode « Fusionner »).
- **Ou** copier directement le fichier `portail.db` de votre machine vers le
  serveur (dans le dossier `DB_PATH`), application arrêtée.

> Les **packs fournis** (`data/imports/numerique-complet.json`,
> `data/imports/glossaire-complement.json`) s'importent de la même façon depuis
> l'onglet **Import / Export**.

---

## 💾 Sauvegardes

- o2switch effectue ses propres sauvegardes, mais gardez la main : téléchargez
  régulièrement votre **`portail.db`** (via le Gestionnaire de fichiers) ou un
  **export JSON** depuis l'admin (Import / Export).
- L'**export JSON** sauvegarde tout le **contenu** ; le fichier **`portail.db`**
  sauvegarde **contenu + progression des apprenants**.

---

## 🛠️ Dépannage

**La page affiche une erreur 503 / « Application Error ».**
→ Ouvrez le **journal** : sur la fiche de l'app, indiquez un *Passenger log
file* (ex. `~/portail/passenger.log`), redémarrez, puis lisez ce fichier dans
le Gestionnaire de fichiers. Le message d'erreur s'y trouve.

**Erreur du type `Cannot find module 'node:sqlite'` ou
`no such built-in module`.**
→ La version de Node est trop ancienne. Sélectionnez **Node 22 ou 24** dans
« Setup Node.js App », puis redémarrez. *(En dernier recours, ajoutez la
variable d'environnement `NODE_OPTIONS` = `--experimental-sqlite`.)*

**« SQLite is an experimental feature… »** dans les logs.
→ C'est un simple **avertissement**, sans conséquence. Pour le masquer,
ajoutez la variable `NODE_NO_WARNINGS` = `1`.

**Le mot de passe admin ne fonctionne pas.**
→ Vérifiez la variable `ADMIN_PASSWORD` (Étape 4), enregistrez, puis
**Restart**.

**Après une mise à jour, le contenu / les apprenants ont disparu.**
→ Le `DB_PATH` pointait sans doute **dans** le dossier de l'app et a été
écrasé. Replacez `DB_PATH` vers un dossier **externe** (Étape 4) et restaurez
votre dernière sauvegarde.

**La page ne se met pas à jour après un changement.**
→ Pensez à **Restart** l'application (cPanel → Setup Node.js App).

---

## 📚 Sources

- [o2switch — Déployer une application Node.js (multi-version)](https://faq.o2switch.fr/cpanel/logiciels/hebergement-nodejs-multi-version/)
- [o2switch — Langages supportés (PHP, Node, Ruby, Python)](https://faq.o2switch.fr/guides/langages-supportes-php-node-ruby-python/)
- [o2switch — Guides Node.js](https://faq.o2switch.fr/guides/nodejs/)
