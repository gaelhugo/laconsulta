# La Consulta — laconsulta.ch

Site de réservation bilingue (FR/DE) pour le cabinet La Consulta (Fribourg).
Site statique servi par GitHub Pages, API Cloudflare Worker, base D1 (SQLite, UE).

## Architecture

```
Navigateur ──► GitHub Pages (laconsulta.ch)   sert index.html + assets (dist/)
     │
     └──► Cloudflare Worker (laconsulta-api)  uniquement /api/*, en fetch cross-origin
                │
                └──► D1 laconsulta-eu          rendez-vous, avis, prestations, réglages
                └──► SMTP Infomaniak           e-mails transactionnels (port 465, TLS)
```

- **`index.html` + `main.js` + `booking.js` + `agenda.js`** : interface publique (catalogue, réservation, avis, connexion privée/admin).
- **`admin.js` + `admin-panels.js` + `planner-entry.js`** : interface d'administration (agenda, prestations, avis, réglages).
- **`worker.js`** : API REST unique. Routage par chemin `/api/<action>`.
- **`server/`** : code partagé du Worker (`common.js`, `mail.js`, `preview.js`).
- **`migrations/`** : migrations D1 numérotées, appliquées par `wrangler d1 migrations apply`.
- **`tests/`** : tests `node:test` + `node:sqlite` en mémoire, sans contact externe.

## Fonctionnalités

- **Catalogue dynamique** : les prestations (titres et descriptions FR/DE, durées, prix, ordre, activation) sont stockées en D1 et éditables dans l'admin. Les photos sont réservées à la présentation du cabinet.
- **News** : ajouter une actualité dans l’onglet News, renseigner la date affichée, le titre et le texte en français, puis éventuellement leur traduction allemande. Enregistrer sans cocher « Publier sur le site » conserve un brouillon. La date sert au tri, pas à la programmation. Sans publication, la section et son lien sont masqués.
- **Réservation** : choix du soin → créneau → coordonnées → e-mail de confirmation (lien à usage unique, validité 15 min) → rendez-vous confirmé.
- **Rappels** : un e-mail de rappel 24 h avant le rendez-vous (file `outbox`, cron toutes les 5 min).
- **Gestion client** : liens `#manage=` pour reprogrammer ou annuler.
- **Rendez-vous manuel** : dans l’agenda, créer une plage de type « Rendez-vous manuel ». Les horaires sont libres. Avec un e-mail, le client reçoit une confirmation en FR ou DE et, si la séance est à plus de 24 h, un rappel. Un changement d’horaire ou une annulation est signalé par e-mail. Pour modifier le rendez-vous, le client répond au cabinet. Sans adresse, aucun message n’est envoyé.
- **Avis** : après une séance marquée « effectuée », invitation par e-mail → formulaire → modération admin (publier/répondre/supprimer). Les avis importés passent par la même modération. Affichage public : étoiles, pagination 12/page.
- **Don** : lien « Un don pour le secret » affiché si un IBAN est renseigné dans les réglages admin.
- **Admin** : accès via `/#admin`, connexion par lien e-mail à usage unique (session Bearer 8 h). Onglets : agenda, prestations, avis, réglages (horaires, IBAN, texte du don).
- **Préversion** : désactivée (`PREVIEW_REQUIRED="false"`), le site est public. Repasser à `"true"` réactive l'écran de connexion pour les assets et l'API (`/api/preview`).

## API (Worker)

| Route | Rôle |
|---|---|
| `GET /api/catalog` | Données publiques : prestations, avis publiés, réglages |
| `GET /api/availability` | Créneaux disponibles |
| `POST /api/preview` | Connexion préversion (utilisateur + mot de passe) |
| `POST /api/login` | Demande de lien de connexion admin |
| `POST /api/session` | Échange du lien e-mail → jeton de session |
| `POST /api/admin` | Opérations d'administration (Bearer admin requis) |
| `POST /api/book` | Création d'une demande de rendez-vous |
| `POST /api/confirm` | Confirmation du rendez-vous via le lien e-mail |
| `POST /api/manage` | Reprogrammation / annulation via le lien de gestion |

Les jetons de session sont stockés en `localStorage` côté client (`consulta-preview`, `consulta-admin`).

## Développement local

Prérequis : Node 24.

```bash
npm ci
npm run db:local      # applique les migrations sur la D1 locale
npm run api:local     # Worker de développement sur 127.0.0.1:8788
npm run dev           # dans un second terminal, interface Vite
npm test              # tests node:test (8 tests, base en mémoire)
npm run build         # build production dans dist/
```

Ouvrir `http://localhost:5173/#admin` pour accéder directement à la D1 locale. Le serveur de développement `server/local.js` désactive la préversion et les envois d’e-mails. Aucun identifiant n’est nécessaire. Ne pas exposer ces serveurs sur le réseau. Le Worker déployé utilise exclusivement `worker.js`.

## Déploiement

Push sur `main` → GitHub Actions (`.github/workflows/pages.yml`) : tests → build → migrations D1 distantes → déploiement Worker → GitHub Pages.

Déploiement manuel : `npm run build`, `npx wrangler d1 migrations apply DB --remote`, `npx wrangler deploy`.

Voir `DEPLOYMENT.md` pour la liste de contrôle complète.

## Sécurité

- Aucun secret dans Git : les mots de passe et listes d'accès sont des **secrets Wrangler** (`wrangler secret put`) ou des **secrets GitHub Actions**.
- `.dev.vars`, `.env`, `node_modules/`, `dist/`, `.wrangler/` sont ignorés.
- Les identifiants et accès détaillés sont consignés dans `ACCES.md` — **fichier local ignoré par Git, ne jamais committer**.
