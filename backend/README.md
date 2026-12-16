# UX Boğa — API (NestJS + MongoDB)
```bash
cp .env.example .env   # puis éditez JWT_SECRET et ADMIN_PASSWORD
npm install
npm run seed           # importe les articles existants
npm run seed:brands    # crée les marques Social Media de data/brands (ex. Neomarkets) si elles n'existent pas
npm run dev            # http://localhost:4000/api
```
Auth : `POST /api/auth/login` → `{ token, user }`, puis `Authorization: Bearer <token>`.

| Méthode | Route | Rôle |
|---|---|---|
| POST | /auth/login | connexion (public) |
| GET/PATCH | /auth/me | profil, avatar, notifications |
| POST | /auth/password | changer le mot de passe |
| GET | /articles?q=&status=&cat=&full=1 | liste (`full=1` inclut le contenu HTML) |
| GET | /articles/summary | stats dashboard + alertes SEO |
| GET | /articles/categories | catégories distinctes |
| GET | /articles/calendar/2026-10 | articles du mois |
| GET/POST/PATCH/DELETE | /articles/:slug | CRUD |

## Compte admin automatique
Au démarrage, l'API crée l'admin défini par `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME` s'il n'existe pas.
Le mot de passe d'un compte existant n'est jamais écrasé, sauf avec `ADMIN_FORCE_PASSWORD_SYNC=true` (récupération d'accès).
`JWT_SECRET` (16+ car.) est obligatoire ; 5 échecs de connexion bloquent l'IP/email 15 min.

## Google Search Console
1. Google Cloud Console → activer **Google Search Console API**.
2. *APIs & Services → Credentials → OAuth client ID* (type **Web application**) ; URI de redirection autorisée : `http://localhost:4000/api/gsc/callback` (+ votre URL de prod).
3. Écran de consentement : ajoutez votre compte Google comme *test user* tant que l'app n'est pas publiée.
4. Renseignez `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GSC_SITE` (`sc-domain:uxboga.com` ou `https://www.uxboga.com/`).
5. Dans l'admin → **Search Console → Connect**. Le compte Google choisi doit avoir accès à la propriété.

Routes : `GET /gsc/sites`, `PUT /gsc/site`, `GET /gsc/inspect?url=`, `GET /gsc/status`, `GET /gsc/auth-url`, `GET /gsc/callback` (public, protégé par `state`), `GET /gsc/performance?days=7|28|90|365`, `DELETE /gsc`.
Le refresh token est chiffré (AES-256-GCM, clé dérivée de `JWT_SECRET`) avant stockage ; scope en lecture seule.

### Partage / historique (`/api/share`)
| Méthode | Route | Rôle |
|---|---|---|
| GET | /share | membres, présence, lien (token visible par le propriétaire seulement) |
| POST | /share/members | owner — invite `{name,email,role}` → mot de passe temporaire (une fois) |
| PATCH / DELETE | /share/members/:id | owner — change le rôle / retire l'accès |
| PUT | /share/link | owner — `{enabled}` ou `{regenerate:true}` |
| POST | /share/ping | heartbeat de présence (aussi pour le lien, header `x-share-token`) |
| GET | /share/activity?kind=all\|article\|share\|open&before=&limit= | journal paginé |
| POST | /share/activity/:id/restore | owner / editor — restaure une version |

Les écritures sur `/articles` exigent `admin` ou `editor` ; connexion/déconnexion Search Console : `admin`.

### IA (`/api/ai`)
| Méthode | Route | Rôle |
|---|---|---|
| GET | /ai/settings | tous — fournisseur, modèles, clé masquée (`••••abcd`), brief |
| PUT | /ai/settings | owner — clés (vérifiées puis chiffrées), modèle, brief, langue |
| GET | /ai/models?provider=anthropic\|groq | owner — modèles réels du fournisseur |
| GET | /ai/ideas | tous — idées en attente |
| POST | /ai/ideas/generate | owner / editor — `{count?, focus?}` |
| POST | /ai/ideas/:id/article | owner / editor — `{date?}` → brouillon complet |
| DELETE | /ai/ideas/:id | owner / editor — écarter une idée |
| POST | /ai/cover-style/analyze | owner — analyse visuelle des dernières couvertures → guide de style |
| POST | /ai/cover-style/ensure | owner / editor — apprend le style des couvertures publiées si ce n'est pas déjà fait |
| POST | /ai/cover-prompt | owner / editor — `{title, cat?, meta?, sub?, t?, heads?, text?, avoid?}` → `{coverPrompt, alt}` : la couverture complète en mots (visuel, fond, composition, texte, logos, format) |
| GET | /ai/image-models?provider=flux\|cloudflare\|gemini\|openai | owner — modèles text-to-image disponibles via Inference Providers |
| GET | /ai/images/options | owner / editor — fournisseurs prêts, style du blog, images restantes cette heure (jamais de clé) |
| POST | /ai/images | owner / editor — `{prompt, provider?: flux\|cloudflare\|gemini\|openai, ratio?, use?: blog\|social, style?, palette?}` → une image `{image (data URL WebP), width, height, bytes, model, ratio, match, left}` |
| POST | /ai/images/test | owner — `{provider}` → vérifie la clé enregistrée sans générer d'image |
| POST | /media/cover | owner / editor — `{dataUrl}` → ré-encode en WebP, stocke, renvoie `{url}` |
| GET | /media/:id.webp | public — sert la couverture (cache 1 an) |

### Social Media (`/api/social`)
Espace Social Media (studio de designs, planner, brand kits) — collections `social_brands`, `social_designs`, `social_posts`, `social_workspaces`.
Lecture : tout utilisateur connecté · écriture : `admin` / `editor` · réinitialisation : `admin`. Pas d'accès par lien de partage.

| Méthode | Route | Rôle |
|---|---|---|
| GET | /social/workspace | espace complet `{ brands, data, active, set }` (ou `null`) |
| PATCH | /social/workspace | synchro incrémentale envoyée par le studio |
| PUT | /social/workspace | remplace tout (restauration d'une sauvegarde JSON) |
| DELETE | /social/workspace | admin — réinitialise (le studio recrée la démo) |
| GET / PATCH | /social/settings | marque active + réglages Social Media |
| GET / POST | /social/brands | liste (avec compteurs) / création `{ name, color? }` |
| GET / PATCH / DELETE | /social/brands/:brandId | |
| GET / POST | /social/brands/:brandId/designs | `?q=` · création `{ name, tpl?, ratio? }` |
| GET / PATCH / DELETE | /social/brands/:brandId/designs/:id | |
| GET / POST | /social/brands/:brandId/posts | `?from=YYYY-MM-DD&to=&status=` · création `{ d, date, time, pf }` |
| PATCH / DELETE | /social/brands/:brandId/posts/:id | |

`BODY_LIMIT` (défaut `50mb`) : taille max. des requêtes JSON (images en data URL dans les articles et les designs).

#### Posts « calendrier live » rendus par le serveur
Un design dont une page est un template live (`pages[].live.map`) est re-rendu par l'API juste avant la publication
d'un post planifié, avec les événements du jour du post (TradingView / Forex Factory), même sans onglet studio ouvert.

- Le `PublishScheduler` appelle `LiveRenderService.refresh()` avant `publish()`. Le moteur du studio lui-même tourne dans
  Chromium headless (`FRONTEND_URL/social-media/render`) : même mapping des données, même rendu que l'export du studio.
  Les images remplacent les médias du post (`media.live` indique la date, la source et les événements affichés) ; en cas
  d'échec, les dernières images envoyées par le studio sont publiées.
- `POST /social/brands/:brandId/posts/:id/live-refresh` (admin / editor) : même rendu, à la demande (vérification).
- Réglage : Settings → Export & publishing → *Refresh live calendar posts on the server* (`set.liveServer`, activé par défaut).
- Logs : `[LiveRender] Post <id> (<brand>) slide 1: 2026-10-21 · tradingview · 3/35 events: 07:00 GBP UK Inflation Rate (YoY) | …`

Variables :

| Variable | Rôle |
|---|---|
| `FRONTEND_URL` | studio chargé par Chromium (`/social-media/render` doit être déployé) |
| `STUDIO_RENDER_URL` | optionnel, remplace `FRONTEND_URL` pour le rendu uniquement |
| `SOCIAL_LIVE_RENDER=off` | désactive le rendu serveur sur cette instance |
| `SOCIAL_LIVE_RENDER_TIMEOUT_MS` | délai max. d'un rendu (défaut 120000) |
| `CHROME_PATH` | Chrome local à utiliser (dev macOS : détecté automatiquement) |

Render.com (runtime Node natif) : rien à installer. `@sparticuz/chromium` (≈ 67 Mo dans `node_modules`) se décompresse
dans `/tmp` au premier rendu (≈ 180 Mo disque) ; les bibliothèques NSS et une police de secours (DejaVu Sans, pour les
caractères absents des polices du design comme ★) sont mises en place automatiquement. Le navigateur est fermé après
60 s sans rendu. Mémoire : prévoir ≈ 300–400 Mo de plus pendant un rendu (instance Standard 2 Go recommandée ; sur
Starter 512 Mo, surveiller les redémarrages OOM ou désactiver avec `SOCIAL_LIVE_RENDER=off`).
