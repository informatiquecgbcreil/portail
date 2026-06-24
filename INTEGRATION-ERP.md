# 🔌 API d'intégration (ERP) — statistiques du portail

Cette API permet à un **système externe (ERP)** de **créer des codes apprenants**
rattachés à ses propres identifiants, puis de **récupérer les statistiques**
(activités réalisées, scores, durées) pour les rapprocher de ses dossiers.

## 🔒 Modèle de confidentialité

Le portail ne stocke **aucune donnée personnelle** (ni nom, ni e-mail). Pour
relier un apprenant anonyme à une personne de l'ERP, on attache au code une
**référence externe opaque** (`externalId`) : l'identifiant **interne** de l'ERP
(ex. un numéro de stagiaire). La correspondance « identifiant ↔ personne » reste
**dans l'ERP**.

> ⚠️ N'utilisez pas un nom ou un e-mail comme `externalId` : mettez un **ID
> technique** (numérique ou opaque), afin de préserver le principe « zéro donnée
> personnelle » du portail.

## 🔑 Authentification

L'API est **désactivée par défaut**. Pour l'activer, définissez la variable
d'environnement **`INTEGRATION_TOKEN`** (une longue valeur aléatoire et secrète,
**différente** du mot de passe admin). Sur o2switch : *Setup Node.js App →
Environment variables*.

Chaque requête doit présenter le jeton, au choix :

```
x-api-token: VOTRE_JETON
# ou
Authorization: Bearer VOTRE_JETON
```

Réponses d'erreur : `503` si l'API est désactivée (jeton serveur non défini),
`401` si le jeton fourni est invalide.

Base des URL (exemple) : `https://portail.tondomaine.fr`

---

## 📒 Endpoints

### `GET /api/integration/ping`
Vérifie le jeton et la disponibilité.
```json
{ "ok": true, "service": "portail", "time": "2026-06-24T10:00:00.000Z" }
```

### `POST /api/integration/learners`
Crée (ou retrouve) un code anonyme pour une référence externe.
**Idempotent** : le même `externalId` renvoie toujours le **même code**.

Corps :
```json
{ "externalId": "STAGIAIRE-42", "theme": "cyber-malveillance" }
```
*(`theme` est optionnel.)* Réponse (`201` si créé, `200` si déjà existant) :
```json
{ "created": true, "code": "Renard-Bleu-742", "externalId": "STAGIAIRE-42",
  "theme": "cyber-malveillance", "createdAt": "2026-06-24T10:00:00.000Z" }
```

> Distribuez le `code` à l'apprenant. Pour un accès « scan & go », générez un QR
> vers `https://portail.tondomaine.fr/?code=Renard-Bleu-742` : il ouvre le portail
> déjà connecté avec ce code.

### `GET /api/integration/learners/:externalId`
Détail d'un apprenant (résumé + toutes ses tentatives).
```json
{
  "externalId": "STAGIAIRE-42", "code": "Renard-Bleu-742",
  "theme": "cyber-malveillance",
  "createdAt": "2026-06-24T10:00:00.000Z", "lastSeen": "2026-06-24T11:30:00.000Z",
  "summary": { "attempts": 3, "activitiesDone": 2, "averagePct": 71 },
  "attempts": [
    { "id": 12, "activity": "quiz-cybersecurite", "activityType": "quiz",
      "theme": "cyber-malveillance", "score": 5, "maxScore": 8, "pct": 63,
      "durationMs": 120000, "finishedAt": "2026-06-24T11:00:00.000Z" }
  ]
}
```
Renvoie `404` si la référence est inconnue.

### `GET /api/integration/learners`
Liste de tous les apprenants (résumé) — utile pour un inventaire.
```json
{ "learners": [ { "externalId": "STAGIAIRE-42", "code": "Renard-Bleu-742",
  "attempts": 3, "activitiesDone": 2, "averagePct": 71,
  "createdAt": "…", "lastSeen": "…" } ] }
```

### `GET /api/integration/attempts?since=ISO`
**Flux des tentatives terminées** — le cœur de la synchronisation. Renvoie les
tentatives dont `finishedAt >= since` (paramètre optionnel ; sans lui, tout
l'historique).
```json
{
  "since": "2026-06-24T00:00:00.000Z", "count": 1,
  "generatedAt": "2026-06-24T12:00:00.000Z",
  "attempts": [
    { "id": 12, "externalId": "STAGIAIRE-42", "code": "Renard-Bleu-742",
      "activity": "quiz-cybersecurite", "activityType": "quiz",
      "theme": "cyber-malveillance", "score": 5, "maxScore": 8, "pct": 63,
      "durationMs": 120000, "startedAt": "…", "finishedAt": "2026-06-24T11:00:00.000Z" }
  ]
}
```
- `externalId` vaut `null` pour un apprenant créé sans référence (inscription
  libre) : l'ERP peut ignorer ces lignes.
- `id` est **stable** : utilisez-le pour **dédupliquer** (la borne `since` est
  inclusive, donc une tentative peut réapparaître).

---

## 🔁 Schéma de synchronisation recommandé

1. **À l'inscription** d'une personne dans l'ERP → `POST /api/integration/learners`
   avec `externalId` = son ID interne. Stockez le `code` retourné (à afficher /
   imprimer / encoder en QR pour l'apprenant).
2. **Périodiquement** (tâche planifiée, ex. toutes les heures) →
   `GET /api/integration/attempts?since=<dernier_sync>`. Pour chaque tentative,
   rapprochez sur `externalId` et enregistrez le résultat dans l'ERP (en
   dédupliquant par `id`). Mémorisez `generatedAt` comme nouveau `since`.

## 🧩 Exemples

**cURL**
```bash
TOKEN="VOTRE_JETON"; BASE="https://portail.tondomaine.fr"
# créer/retrouver un code
curl -s -X POST "$BASE/api/integration/learners" \
  -H "x-api-token: $TOKEN" -H "Content-Type: application/json" \
  -d '{"externalId":"STAGIAIRE-42"}'
# récupérer les tentatives depuis une date
curl -s "$BASE/api/integration/attempts?since=2026-06-24T00:00:00Z" \
  -H "x-api-token: $TOKEN"
```

**PHP** (côté ERP)
```php
<?php
$BASE = 'https://portail.tondomaine.fr';
$TOKEN = getenv('PORTAIL_TOKEN');

function portail($method, $path, $body = null) {
  global $BASE, $TOKEN;
  $ch = curl_init($BASE . $path);
  curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_CUSTOMREQUEST  => $method,
    CURLOPT_HTTPHEADER     => ['x-api-token: ' . $TOKEN, 'Content-Type: application/json'],
    CURLOPT_POSTFIELDS     => $body ? json_encode($body) : null,
  ]);
  return json_decode(curl_exec($ch), true);
}

// 1) provisionner un code pour le stagiaire #42
$res = portail('POST', '/api/integration/learners', ['externalId' => 'STAGIAIRE-42']);
$code = $res['code']; // à afficher / encoder en QR : $BASE.'/?code='.$code

// 2) synchroniser les tentatives depuis le dernier passage
$data = portail('GET', '/api/integration/attempts?since=' . urlencode($lastSync));
foreach ($data['attempts'] as $a) {
  if (!$a['externalId']) continue;            // ignorer les inscriptions libres
  // upsert dans l'ERP, clé = $a['id'], rapprochement sur $a['externalId']
}
$lastSync = $data['generatedAt'];
```

## ✅ Bonnes pratiques

- Gardez `INTEGRATION_TOKEN` **secret** et **long** (≥ 32 caractères aléatoires).
- Servez le portail **en HTTPS** (déjà le cas sur o2switch).
- Le jeton donne accès aux **statistiques anonymes** uniquement : aucune donnée
  personnelle ne transite.
