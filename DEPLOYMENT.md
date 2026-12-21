# La Consulta

## Environnements

- GitHub Pages sert l'application `dist/` sur `https://laconsulta.ch`. Le Worker `laconsulta-api` n'expose que l'API (`/api/`) ; le SPA l'appelle en `fetch` cross-origin (`API_ORIGIN`), donc l'URL visible reste toujours `laconsulta.ch`. La base liée à `DB` est `laconsulta-eu`.
- `PREVIEW_REQUIRED` vaut `"true"` pendant la préversion : `/api/*` exige une session de préversion (jeton Bearer obtenu via `/api/preview`, ou cookie sur `workers.dev`). Limite connue : le HTML/CSS/photos servis par Pages sont publics ; seules les données et opérations restent protégées. La connexion de préversion ne donne aucun droit d'administration. Les administrateurs se connectent via `/#admin` et un lien à usage unique (jeton Bearer, durée 8 h).
- Les envois utilisent `reservation@laconsulta.ch` via le serveur SMTP Infomaniak en TLS sur le port 465. Sans `SMTP_PASSWORD`, les boutons renvoient vers Salonkee et les opérations de réservation sont désactivées.

## Développement

Avec Node 24 : `npm ci`, `npm test`, `npm run build`, `npm run db:local`, puis `npm run api:local`. Pour tester la préversion locale, définir `PREVIEW_PASSWORD` dans `.dev.vars` (ignoré par Git) avec une valeur de test. Ne pas y mettre le compte de messagerie de production. `npm run dev` sert uniquement l'interface Vite, sans protection : ne pas l'exposer sur Internet.

`npm test` utilise une base SQLite en mémoire et des e-mails simulés. Le test ne contacte ni les clients ni la base distante.

## Publication

1. Configurer `PREVIEW_PASSWORD`, `SMTP_PASSWORD` et `ADMINS` (liste d'e-mails séparés par des virgules) avec `npx wrangler secret put NOM_DU_SECRET`. Utiliser l'invite masquée. Aucun secret dans Git, les variables `VITE_*` ou les journaux. En local, ces trois clés se définissent dans `.dev.vars` (ignoré par Git).
2. Dans GitHub, créer le secret Actions `CLOUDFLARE_API_TOKEN` limité au compte du projet (Workers Scripts Edit et D1 Edit, accès en lecture du compte selon les besoins de Wrangler). Sans ce secret, seul le point d'entrée GitHub Pages est actualisé.
3. Sur `main`, Actions teste, construit, vérifie le bundle et, si le jeton est présent, applique les migrations et déploie le Worker avant la page d'entrée. Pour une publication manuelle autorisée : `npm run build`, `npx wrangler d1 migrations apply DB --remote`, `npx wrangler deploy`.
4. Vérifier une connexion privée, le refus anonyme des fichiers et de l'API, puis un e-mail de connexion admin et les délais de livraison. Les rappels et les nouvelles tentatives d'envoi passent par le déclencheur toutes les cinq minutes.

## Avant l'ouverture

- Faire valider les textes, les droits de diffusion de la police et des photos, la politique de confidentialité et les durées de conservation. Ne pas inscrire de renseignements de santé dans les avis ou notes de l'agenda.
- Confirmer la réception d’un e-mail de connexion depuis le Worker avant de passer `BOOKINGS_ENABLED` à `"true"` puis redéployer. Ce réglage et la protection de la préversion sont indépendants.
- Reporter les rendez-vous futurs Salonkee. Les deux agendas ne sont pas synchronisés : chaque rendez-vous doit être bloqué immédiatement dans l'autre système.
- Ne mettre `PREVIEW_REQUIRED` à `"false"` qu'après validation explicite. Les deux comptes administrateurs restent protégés par e-mail. Les avis Salonkee historiques restent consultables à la source.
