# AI Content Strategy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Strategy mode to Content that finds trending fintech subjects, proposes a dated plan per brand (weekly in the background and on demand), lets people approve each idea, drafts approved ideas in one click and keeps the posting rhythm visible on the calendar.

**Architecture:** One pure ESM module (`frontend/studio/strategy-model.js`) holds the slot, pillar and mapping rules and is synced byte-for-byte into the backend like `look.js`. The backend gets a `social/strategy` feature folder: signal gathering (existing news + economic calendar + occasions), prompt builders/parsers, a `StrategyService` over two new collections, a controller and an hourly `StrategyScheduler`. The studio gets `strategy-ui.js` (Strategy view, Brand kit tab) and small hooks in `content-ui.js` (calendar ghosts, open slots, Draft it).

**Tech Stack:** NestJS + Mongoose + vitest (backend), vanilla-JS studio with template-literal HTML and `ACT.*` handlers + vitest (frontend), Next.js/React for the Blog Admin bell.

**Spec:** `docs/superpowers/specs/2026-12-03-content-strategy-design.md`

## Global Constraints

- No new paid APIs or npm dependencies. Signals come only from `social/markets/markets.ts` `news()`, `social/calendar/feeds.ts` `dayEvents()` and `occasions.js`.
- AI goes through `AiService.complete()` (workspace default provider, Claude or Groq), throttled and logged with feature names `"Content strategy"` (plan, suggest, regenerate), `"Content trends"` and `"Post content"` (draft, pillars).
- Nothing reaches `S.contents` without a person's click. The server never writes `social_contents`.
- Strategy stops at content: no design creation, no scheduling, no publishing.
- Writes: `Roles("admin","editor")`. Only `admin` may change `brand.strategy.auto`. Viewers (and `persist.readOnly`) see Strategy read-only.
- Proposals per plan/run ≤ open slots + 2. Pending proposals dated before today become `expired`.
- Weekly run: once per brand per ISO week, after Monday 07:00 workspace time (default `Africa/Tunis`), plans the **following** Monday–Sunday. Skips with no AI key or no open slots, and records why.
- Trends cache: 6 hours per brand; `refresh=1` bypasses it. Without an AI key, trends = raw filtered headlines + events, unranked.
- Economic calendar markets only from `COUNTRY_CODES` (US, EU, GB, JP, CN, CA, AU, NZ, CH, DE, FR, IT, ES); default `['US','EU']`, plus `FR` when `brand.lang` is French.
- Pillars: 3–6, shares normalised to sum 100. Rhythm `perWeek` 1–14.
- Reject reason chips, exact copy: `Off-brand`, `Not timely`, `Already covered`, `Too generic`.
- Approved content: status `Idea`, id `p_<proposalId>`, carries `pillar` and `strategy: { proposalId, why, sources }`.
- Reuse existing UI classes (`btn`, `chip`, `dd`/`ddm`, `widget`, `cal-post`, `ptool`, `modal()`, `toast()`, `undoToast()`); match the Content calendar's look.

## Review Focus

1. **A brand with no strategy set up** opens Strategy or gets a weekly tick: expect the setup card and no run (scheduler skips brands without `strategy.auto`), never a crash on `brand.strategy` undefined. → Task 1 (`normalizeStrategy(undefined)`), Task 8 (setup card test).
2. **The AI returns junk** (prose, a code fence, dates outside the window, unknown pillars, more items than slots): expect only valid, in-window, capped proposals; unknown pillar → the most-behind pillar. → Task 2 (`parsePlan` tests).
3. **Two tabs approve the same proposal / approve after someone rejected it**: expect one content (`p_<id>`), a 409 with "Already decided" for the loser, no duplicate. → Task 4 (approve idempotency tests), Task 8 (409 handling).
4. **Every feed down** (news and calendar throw): expect the plan to still run on pillars and occasions, and `skipped` to name both sources. → Task 3.
5. **Timezone edges for the weekly rule**: Sunday 23:30 UTC is Monday 00:30 in Tunis but before 07:00; a server restart on Monday 09:00 must not run twice. → Task 6 (`dueWeek` tests).

---

### Task 1: Shared strategy model (pure)

**Files:**
- Create: `frontend/studio/strategy-model.js`
- Test: `frontend/studio/strategy-model.test.js`
- Modify: `backend/scripts/sync-shared.mjs` (append `['frontend/studio/strategy-model.js', 'backend/src/social/strategy/shared/strategy-model.mjs']` and `['frontend/studio/occasions.js', 'backend/src/social/strategy/shared/occasions.mjs']`)
- Modify: `.gitignore` only if the existing synced files (`backend/src/footage/shared/*.mjs`) are ignored; follow whatever they do.

**Interfaces:**
- Produces (all exported, no DOM, dates are `YYYY-MM-DD` strings):
  - `PILLAR_COLORS: string[]` (6 fixed colours).
  - `REJECT_REASONS = ['Off-brand', 'Not timely', 'Already covered', 'Too generic']`.
  - `normalizeStrategy(s?: object, brand?: object) → { pillars: {id,name,share,desc}[], rhythm: {perWeek, days: number[] /*1=Mon..7=Sun*/, formats: {single, carousel}}, auto: boolean, countries: string[] }` — defaults `perWeek 3`, `days [1,3,5]`, formats `{single:50, carousel:50}`, `auto false`, countries per Global Constraints; pillars clipped to 6, shares normalised to 100 (equal split when all 0); unknown countries dropped.
  - `isSetUp(s) → boolean` (≥3 pillars).
  - `weekStart(date) → string` (Monday), `followingWeek(date) → { from, to }`, `isoWeekKey(date) → 'YYYY-Www'`.
  - `openSlots({ from, to, today, strategy, contents, proposals }) → string[]` — per Monday–Sunday week inside the window: `need = perWeek − (contents with valid date in that week) − (pending proposals in that week)`; fill rhythm days without any item first, then other free days, ascending; never `< today`; clipped to the window.
  - `pillarDeficits(strategy, contents) → { id, name, target, actual, gap }[]` sorted by `gap` desc (actual share over contents with `pillar` in the last 60 days + future).
  - `weekProgress({ from, to, strategy, contents }) → { planned, target }`.
  - `proposalToContent(p, { by, brand }) → content` — `id 'p_' + p.id`, `status 'Idea'`, `title p.title`, `date p.date`, `brief: { idea: p.title, objective: p.objective, format: p.format, audience: brand.audience, message: '', pf: [] }` (networks are picked while writing)`, `copy` like `newContent`, `pillar: p.pillar`, `strategy: { proposalId: p.id, why: p.why, sources: p.sources }`.

- [ ] **Step 1: Write failing tests** in `strategy-model.test.js`:
  - `normalizeStrategy(undefined)` → `{ pillars: [], rhythm: { perWeek: 3, days: [1,3,5], formats: { single: 50, carousel: 50 } }, auto: false, countries: ['US','EU'] }`; with `{ lang: 'French' }` brand → countries `['US','EU','FR']`; countries `['TN','US']` → `['US']`; pillar shares `[10,10,0]` → sum 100; 8 pillars → 6.
  - `followingWeek('2026-12-07')` → `{ from: '2026-12-14', to: '2026-12-20' }`; `isoWeekKey('2026-12-07')` → `'2026-W50'`; `isoWeekKey('2027-01-01')` → `'2026-W53'`.
  - `openSlots` with perWeek 3, days [1,3,5], one content on Wed 16 Dec, one pending proposal on Sat 19 → `['2026-12-14']` for 14–20 Dec (needs 1, Mon is the first empty rhythm day); seasonal content counts; with `today '2026-12-17'` the Monday is skipped → `['2026-12-18']`.
  - `pillarDeficits` puts the pillar with share 40 and no content first.
  - `proposalToContent({ id: 'x1', ... })` has `id 'p_x1'`, `status 'Idea'`, `strategy.proposalId 'x1'`.
- [ ] **Step 2:** Run `cd frontend && npx vitest run studio/strategy-model.test.js` → FAIL (module missing).
- [ ] **Step 3:** Implement `strategy-model.js` with the signatures above; header comment in the style of `occasions.js`.
- [ ] **Step 4:** Run the same command → PASS. Run `cd backend && npm run sync:shared` → both files copied.
- [ ] **Step 5: Commit** `frontend/studio/strategy-model.js`, its test, `backend/scripts/sync-shared.mjs` (+ synced files if the repo tracks the existing ones): `feat(strategy): shared slot, pillar and proposal model`.

### Task 2: Prompts and parsers (pure)

**Files:**
- Create: `backend/src/social/strategy/prompts.ts`, `backend/src/social/strategy/prompts.test.ts`
- Modify: `backend/src/ai/social-content.ts` (+ its test), `backend/src/ai/dto/*` where `SocialContentDto`/`ContentAction` live

**Interfaces:**
- Consumes: `SignalPack` (type defined here, filled in Task 3): `{ brand: {name, industry, about, audience, voice, dos, donts, lang}, strategy, headlines: {title, source, url, date}[], events: {title, country, impact, date}[], occasions: {name, date}[], recent: {title, pillar?, date?}[], rejected: {title, reason?}[], slots: string[], deficits, skipped: string[] }`.
- Produces:
  - `type ProposalDraft = { date, format: 'single'|'carousel', pillar, title, angle, objective, why, sources: {kind:'news'|'event'|'occasion'|'pillar', label, url?, date?}[] }`
  - `buildPlanPrompt(pack: SignalPack, extra?: number) → { system, user, maxTokens }` — asks for one JSON array, at most `slots.length + extra` items, one per slot date, pillar names from the pack only, each with a concrete `why` naming its kind of reason; tells the model that later weeks rely on pillars/occasions/events (no fake trends).
  - `parsePlan(text, pack) → ProposalDraft[]` — tolerant JSON extraction (strip fences, first `[`…last `]`), drops items without title or with dates outside `[min(slots), max(slots)]`, unknown pillar → `pack.deficits[0].name`, format defaults to the rhythm mix, sources filtered to known kinds, URL kept only if it equals a pack headline URL, cap `slots.length + 2`, at most one per date unless it is a buffer item.
  - `buildTrendsPrompt(pack) / parseTrends(text, pack) → Trend[]` where `Trend = { topic, why, heat: 'Rising'|'Hot'|'Upcoming', sources: Source[] }`, 5–8 items, `Upcoming` only when it cites a dated event.
  - `rawTrends(pack) → Trend[]` (no-AI fallback: up to 8, headlines then events, `why: ''`, heat `Hot` for headlines, `Upcoming` for events).
  - `social-content.ts`: `ContentAction` gains `'draft' | 'pillars'`. `draft` → `{ draft: { brief: {audience, message}, copy: {hook, body, cta, caption}, slides: {type,title,body}[] } }` (slides only when `brief.format === 'carousel'`, 4–8). `pillars` → `{ pillars: {name, desc, share}[] }` (3–6). DTO gains optional `angle`, `why`, `sources` (clipped strings) used by `draft`.
- [ ] **Step 1: Failing tests** in `prompts.test.ts`: `parsePlan` on a fenced answer with 5 items for 3 slots keeps ≤5 and drops the one dated outside the window; unknown pillar `"Memes"` becomes the top deficit; a source URL not in the pack is removed; prose with no JSON → `[]`. `parseTrends` drops `Upcoming` without an event source. `rawTrends` with 0 headlines and 2 events → 2 `Upcoming`. In `social-content.test.ts`: `parseContentAnswer('draft', …)` returns `draft.copy.hook` clipped to 150 and no slides for a single post; `'pillars'` returns at most 6.
- [ ] **Step 2:** `cd backend && npx vitest run src/social/strategy/prompts.test.ts src/ai/social-content.test.ts` → FAIL.
- [ ] **Step 3:** Implement. Reuse the brand-voice prompt pieces from `social-content.ts` (export the shared `common` builder rather than copying it).
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5: Commit** `feat(strategy): plan, trends, draft and pillar prompts`.

### Task 3: Signal pack

**Files:**
- Create: `backend/src/social/strategy/signals.ts`, `backend/src/social/strategy/signals.test.ts`

**Interfaces:**
- Consumes: `news()` from `../markets/markets`, `dayEvents()` from `../calendar/feeds`, `occasionsIn/brandGroups/isFintech` from `./shared/occasions.mjs`, `openSlots/pillarDeficits/normalizeStrategy` from `./shared/strategy-model.mjs`.
- Produces: `gatherSignals(input: { brand, contents, proposals, rejected, from, to, today, tz }, deps = defaultDeps) → Promise<SignalPack>` where `deps = { news, dayEvents }` is injectable for tests.
  - Headlines: brand topics = `brand.newsTopics[lang]` (lang `ar` when `brand.lang` is Arabic, else `en`); if empty, no `topics` filter. Sources `cnbc`, `fxstreet`, `marketwatch`, plus `google` with `q` = topics joined; last 7 days; dedupe by lower-cased title; ≤40.
  - Events: `dayEvents(d, tz, countries)` for each day in `[from, min(to, today+14)]`, impact high/medium only.
  - Each failing source is caught and its name pushed to `skipped` (`'news:cnbc'`, `'calendar'`).
  - `recent`: contents dated within today−60…today+60; `rejected`: last 90 days.
- [ ] **Step 1: Failing tests** with fake deps: both deps throw → pack has `headlines: []`, `events: []`, `skipped` contains `'calendar'` and every news source, `slots` still computed; duplicate titles across sources appear once; events beyond today+14 are not fetched (assert call count); low-impact events dropped.
- [ ] **Step 2:** `npx vitest run src/social/strategy/signals.test.ts` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5: Commit** `feat(strategy): signal pack from news, calendar and occasions`.

### Task 4: Proposals, runs and StrategyService

**Files:**
- Create: `backend/src/social/schemas/proposal.schema.ts` (`social_proposals`, index `{brandId, status, date}`, unique `{brandId, id}`), `backend/src/social/schemas/strategy-run.schema.ts` (`social_strategy_runs`: `brandId, week, kind: 'weekly'|'manual', at, proposed, skipped: string[], error?`; unique `{brandId, week, kind:'weekly'}` partial on kind weekly)
- Create: `backend/src/social/strategy/strategy.service.ts`, `backend/src/social/strategy/strategy.service.test.ts`
- Modify: `backend/src/ai/ai.service.ts` (public wrapper)

**Interfaces:**
- Consumes: Task 2 builders/parsers, Task 3 `gatherSignals`, models `SocialBrand`, `SocialContent` (read only), new models.
- Produces on `AiService`: `strategy(kind: 'plan'|'trends', system, user, maxTokens, actor) → Promise<{ text, model }>` (throttle + `complete` with feature `"Content strategy"` / `"Content trends"`); `hasKey() → Promise<boolean>`.
- Produces `StrategyService` methods (all `brandId: string`; `actor = { id, role, name }`):
  - `list(brandId, { from?, to?, status? }) → Proposal[]` (expires past pending first).
  - `plan(brandId, { from, to }, actor, kind = 'manual') → { proposals: Proposal[], run }`.
  - `approve(brandId, id, { contentId, edits? }, actor) → Proposal` — pending → approved with `contentId`, `decidedBy`, `decidedAt`; same `contentId` again → returns it unchanged; other status → `ConflictException({ message: 'Already decided', decidedBy })`. `edits` may change `date, format, pillar, title, angle` only.
  - `reject(brandId, id, { reason? }, actor)`, `reopen(brandId, id, actor)` (approved/rejected → pending, clears `contentId`).
  - `regenerate(brandId, id, actor) → Proposal` (one-slot plan for its date; replaces in place, pending only).
  - `suggest(brandId, { date, topic? }, actor) → Proposal`.
  - `trends(brandId, refresh: boolean, actor?) → { trends: Trend[], at, ranked: boolean }` (6 h in-memory cache `Map<brandId, …>`).
  - `runs(brandId, limit = 5)`, `pending(actorRole) → { brandId, name, pending, lastRun? }[]`.
  - `expire(brandId, today)`.
- [ ] **Step 1: Failing tests** with in-memory model fakes (pattern of `workspace.contents.test.ts`) and a fake `AiService`: approve twice with the same contentId → one approved doc, second call resolves the same; approve after reject → `ConflictException` carrying `decidedBy`; reopen clears `contentId`; `plan` with a fake AI returning 6 items for 3 slots stores ≤5 and writes one `manual` run; `trends` called twice within 6 h calls AI once, `refresh` calls again; `hasKey() false` → `trends` returns `rawTrends` with `ranked:false` and `plan` throws `BadRequestException('No AI key yet…')`; `list` turns a pending proposal dated yesterday into `expired`.
- [ ] **Step 2:** `npx vitest run src/social/strategy/strategy.service.test.ts` → FAIL.
- [ ] **Step 3:** Implement. Proposal ids: `'sp' + random base36(8)`.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5: Commit** `feat(strategy): proposals, runs and strategy service`.

### Task 5: Controller and module wiring

**Files:**
- Create: `backend/src/social/strategy/strategy.controller.ts`, `backend/src/social/strategy/strategy.controller.test.ts`
- Modify: `backend/src/social/social.module.ts` (schemas, controller, service), `backend/src/ai/ai.controller.ts` only if the DTO change needs it

**Interfaces:**
- Routes under `@Controller("social/strategy")`, exactly the spec's section 9: `GET pending`, `GET :brandId/proposals`, `POST :brandId/plan`, `POST :brandId/proposals/:id/{approve,reject,reopen,regenerate}`, `POST :brandId/suggest`, `GET :brandId/trends?refresh=1`, `GET :brandId/runs`. Writes `@Roles("admin","editor")`, `@HttpCode(200)` on POSTs. Dates validated `^\d{4}-\d{2}-\d{2}$`, plan window ≤ 62 days, else 400.
- [ ] **Step 1: Failing test:** plan with `to` 90 days after `from` → `BadRequestException`; `approve` without `contentId` → 400; route roles metadata on `plan` is `['admin','editor']` (read via `Reflector`).
- [ ] **Step 2:** run → FAIL. **Step 3:** implement + register in `social.module.ts`. **Step 4:** `npx vitest run src/social/strategy` → PASS, and `npm run build` succeeds.
- [ ] **Step 5: Commit** `feat(strategy): strategy API`.

### Task 6: Weekly scheduler

**Files:**
- Create: `backend/src/social/strategy/strategy.scheduler.ts`, `backend/src/social/strategy/schedule.ts` (pure), `backend/src/social/strategy/schedule.test.ts`
- Modify: `backend/src/social/social.module.ts`

**Interfaces:**
- `dueWeek(now: Date, tz: string, lastWeek?: string) → string | null` — returns the ISO week key of `now` in `tz` when it is Monday ≥ 07:00 or later in that week **and** `lastWeek` differs; else `null`.
- `StrategyScheduler implements OnModuleInit, OnModuleDestroy`: `TICK_MS = 3600_000`, first tick after 60 s, off when `NODE_ENV === 'test'`, `busy` flag. For each brand with `normalizeStrategy(brand.strategy).auto`: `week = dueWeek(now, tz, lastWeeklyRun?.week)`; if set → `expire`, `trends(refresh)`, `plan(followingWeek(today), system actor, 'weekly')`; no key or no slots → a run record with `error`/`proposed: 0` so it is not retried that week. Workspace tz from the workspace settings if present, else `Africa/Tunis`.
- [ ] **Step 1: Failing tests** for `dueWeek`: Sunday 2026-12-06T23:30Z in Africa/Tunis → `null` (Mon 00:30, before 07:00); 2026-12-07T06:30Z (07:30 Tunis) → `'2026-W50'`; same with `lastWeek '2026-W50'` → `null`; Wednesday of W50 with `lastWeek '2026-W49'` → `'2026-W50'` (catches up after downtime).
- [ ] **Step 2:** run → FAIL. **Step 3:** implement both files, register. **Step 4:** → PASS.
- [ ] **Step 5: Commit** `feat(strategy): weekly background run`.

### Task 7: Brand kit Strategy tab

**Files:**
- Create: `frontend/studio/strategy-ui.js` (exports `installStrategy(ctx)`, installed from `engine.js` next to `installContent`)
- Modify: `frontend/studio/engine.js` (`BKTABS` gains `['strategy', 'Strategy', 'trend']` before `set`; brand kit view dispatch; pass `ctx` as for content), `frontend/styles/studio.css` (`.st-*` classes)
- Test: `frontend/studio/strategy-model.test.js` (no new DOM tests; settings logic is `normalizeStrategy`)

**Interfaces:**
- Consumes: `normalizeStrategy`, `PILLAR_COLORS`; `api('/ai/social-content', { method:'POST', body: aiRequest('pillars', {}, brand) })`.
- Produces: `brand.strategy` saved with the existing brand save path (same as other brand-kit fields), always passed through `normalizeStrategy` before saving.
- UI: pillars list (name, one-line description, share % input, colour dot, delete, drag handle, "+ Add pillar" up to 6), **✦ Suggest pillars** → suggestions shown as cards with **Use all** / per-pillar **Add** (never overwrite silently); rhythm (posts per week stepper 1–14, weekday toggles Mon–Sun, single/carousel split slider); markets chips from `COUNTRY_CODES` with the Tunisia line from the spec; weekly toggle "Propose next week's posts every Monday" + hint "Uses the workspace AI key. Each run is logged in AI usage.", disabled with tooltip "Only Owners can change this" for non-admins.
- [ ] **Step 1:** Add the tab and render; open Brand kit → Strategy in the browser preview, fill 3 pillars, reload, values persist (`read_page`).
- [ ] **Step 2:** Suggest pillars with the AI key configured → suggestion cards appear; Use all fills the list; shares sum to 100 after save.
- [ ] **Step 3:** As an editor (or by setting `user.role` in the dev seed), the weekly toggle is disabled.
- [ ] **Step 4:** `cd frontend && npx vitest run && npm run check:css` → PASS.
- [ ] **Step 5: Commit** `feat(strategy): brand pillars, rhythm and weekly toggle`.

### Task 8: Strategy view (inbox, trends, planning)

**Files:**
- Modify: `frontend/studio/strategy-ui.js`, `frontend/studio/content-ui.js` (toolbar switch, `view(arg)` routes `arg === 'strategy'` to the strategy view, sidebar count), `frontend/studio/engine.js` (`NAV` badge for content from a `S.stPending` number), `frontend/styles/studio.css`
- Create: `frontend/studio/strategy-view.js` (pure render helpers + grouping) and `frontend/studio/strategy-view.test.js`

**Interfaces:**
- Consumes: Task 5 API, `proposalToContent`, `weekProgress`, `pillarDeficits`, `isSetUp`, ctx `saveContent`, `undoToast`, `S.active`.
- Produces: `groupByWeek(proposals) → { week, from, to, items }[]` (pending + approved, sorted by date; expired counted separately), `whyChips(p) → {kind,label,url?}[]`, and the `ACT.st*` handlers: `stPlan` (`data-range` = `next-week|this-month|next-month`), `stApprove`, `stApproveAll`, `stEdit`, `stSaveEdit`, `stReject` (popover with the 4 reason chips + free text), `stAnother`, `stMove`, `stTrendPlan`, `stRefreshTrends`.
- Approve flow exactly as the spec's "Approve, step by step": `saveContent(proposalToContent(p))` → `POST approve { contentId }` → on 409 toast `Already decided by <name>` and reload the list; on network failure retry once, then keep the content (a content with `strategy.proposalId` shows the card as approved). Approve all → one `undoToast("<n> ideas added to the calendar")` whose undo deletes those contents (`S.contents` splice + `saveAll`) and calls `reopen` for each.
- Layout: Content toolbar gets `Calendar | Strategy` (`.pviews` style) left of the views; Strategy header line: "This week a/b planned · Next week c/d · Pillars: <most behind> x% (target y%)"; **Plan ▾** dropdown; ⚙ opens Brand kit → Strategy; last run line ("Weekly run: Mon 7 Dec, 6 proposed" / its error / "Weekly planning is off"). Main column: weeks with **Approve all**, cards per the spec mock; collapsed "Expired (n)". Right column (below on ≤760 px): **Trending now** with heat chip, why, source chips, **Plan a post**, **Refresh**, "Ranked by AI" vs "Latest headlines (no AI key)". Not set up → setup card ("Tell the strategist about Boğa: 3+ pillars and a posting rhythm" + **Set up** + **✦ Suggest pillars**). Viewers: no action buttons.
- [ ] **Step 1: Failing tests** in `strategy-view.test.js`: `groupByWeek` puts a Tue 15 Dec proposal in week `2026-12-14`; expired ones are excluded and counted; `whyChips` keeps a news chip's url and drops an empty label.
- [ ] **Step 2:** `npx vitest run studio/strategy-view.test.js` → FAIL. **Step 3:** implement helpers, view and handlers. **Step 4:** → PASS.
- [ ] **Step 5: Browser check:** with a set-up brand, Plan ▾ → Next week → cards appear with Why chips; Approve → the card links to the content and the calendar shows it on its day; Reject with "Not timely" → card leaves; Approve all + Undo → contents removed and cards pending again; open the same view in a second tab, approve the same card in both → second tab toasts "Already decided by …"; phone width (375) stacks trends below.
- [ ] **Step 6: Commit** `feat(strategy): strategy inbox, trends and on-demand planning`.

### Task 9: Rhythm on the calendar

**Files:**
- Modify: `frontend/studio/content-ui.js`, `frontend/styles/studio.css`
- Test: `frontend/studio/strategy-model.test.js` (slots already covered); add `calendarSlots({ from, to, today, strategy, contents, proposals }) → { date, kind: 'open' }[]` to `strategy-model.js` with a test that it equals `openSlots` minus days that hold a pending proposal.

**Interfaces:**
- Consumes: pending proposals for the visible range (`GET proposals?from&to&status=pending`, cached per range in the content UI), `calendarSlots`, `weekProgress`, `pillarDeficits`, `PILLAR_COLORS`.
- Month/Week views: pending proposals render as dashed `.cal-post.st-ghost` tiles (⋯ menu: Approve, Reject, Open in Strategy); open slots render `+ Open slot` chips (`ACT.ctSlot` menu: *Pick a pending proposal*, *Suggest for this day* → `POST suggest`, *New content* → existing `ctNew` with `data-date`). Calendar bar shows "a/b planned" and the most-behind pillar. Content tiles with `pillar` get a 3 px left stripe in the pillar colour. Filter menu gains **Show proposals** (default on) and a **Pillar** group (extends `matches()` in `content-model.js` with an optional `pillars` Set; add a test there).
- [ ] **Step 1:** Failing tests for `calendarSlots` and `matches(c, { pillars: new Set(['edu']) })`. **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** `npx vitest run` → PASS.
- [ ] **Step 5: Browser check:** month view shows ghosts and open-slot chips only on future days; Suggest for this day creates a ghost on that day; the pillar filter hides other pillars; past days show no chips.
- [ ] **Step 6: Commit** `feat(strategy): open slots, proposals and pillars on the calendar`.

### Task 10: Draft it / Draft all

**Files:**
- Modify: `frontend/studio/content-ai.js` (+ test), `frontend/studio/content-ui.js`, `frontend/studio/strategy-ui.js`

**Interfaces:**
- Produces in `content-ai.js`: `draftRequest(content, brand) → body` (action `'draft'`, adds `angle`/`why`/`sources` from `content.strategy` clipped to DTO limits), `applyDraft(content, draft) → content` — fills only empty `brief.audience`, `brief.message`, `copy.*`, and `slides` only when the content has none; sets `status 'Writing'` only if it was `Idea`.
- UI: **✦ Draft it** button in the content page header when status is `Idea` (and on the calendar ⋯ menu and inbox approved cards); shows the AI rail busy state; result saved with `saveContent`, toast "Drafted. Check it and make it yours." **Draft all approved** in each inbox week header: sequential, progress in the button ("Drafting 2/5…"), summary toast "5 drafted, 1 failed" with a **Retry** action for the failed ones.
- [ ] **Step 1: Failing tests:** `applyDraft` keeps a typed hook, fills an empty caption, adds slides only when none exist, leaves status `Writing` untouched; `draftRequest` includes `why` from `content.strategy`.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** → PASS.
- [ ] **Step 5: Browser check:** approve a carousel idea → Draft it → brief, copy and slides filled, status Writing, and the Draft it button is gone (it only shows on Idea).
- [ ] **Step 6: Commit** `feat(strategy): draft approved ideas into full content`.

### Task 11: Alerts (bell, sidebar, profile toggle)

**Files:**
- Modify: `backend/src/auth/user.schema.ts` (`Notifications.strategy: boolean = true`), `backend/src/auth/dto/auth.dto.ts` (accept `strategy`), `frontend/components/NotificationBell.tsx`, `frontend/app/(blog)/(admin)/profile/page.tsx` (row `["strategy", "Content strategy", "Post ideas waiting for approval in the Social Media workspace."]`), `frontend/studio/engine.js` (studio profile notification row + `prPatch` payload includes `strategy`; `NAV` content badge)
- Test: extend the existing auth DTO test if one exists; else a small vitest on the bell's alert builder if it is a pure function (extract `strategyAlerts(pending, prefs) → N[]` into `frontend/lib/strategy-alerts.ts` with `frontend/lib/strategy-alerts.test.ts`).

**Interfaces:**
- Consumes: `GET /social/strategy/pending`.
- Produces: `strategyAlerts(pending: {brandId,name,pending,lastRun?}[], prefs) → N[]` — one alert per brand with `pending > 0`: "6 post ideas waiting for Boğa", link `/social-media#/content/strategy`; one alert per brand whose last run has `error` other than "no open slots"; none when `prefs.strategy === false` or the user role is `viewer`/`link`.
- Note: the studio itself has no bell; there the signal is the Content sidebar badge (pending count for the active brand) refreshed on route change and after Strategy actions.
- [ ] **Step 1: Failing test** for `strategyAlerts` (pref off → `[]`; 0 pending → no alert; error → alert). **Step 2:** FAIL. **Step 3:** implement all files. **Step 4:** `cd frontend && npx vitest run` and `cd backend && npx vitest run` → PASS.
- [ ] **Step 5: Commit** `feat(strategy): pending ideas in the bell and sidebar`.

### Task 12: End-to-end verification

- [ ] **Step 1:** `cd backend && npm test && npm run build`; `cd frontend && npm test && npm run check:css && npx tsc --noEmit` → all pass.
- [ ] **Step 2:** In the browser preview: set up a fintech brand → Trending now shows ranked topics → Plan next month → approve 3 → Draft all → calendar shows them with pillar stripes, open slots fill the rest of the rhythm → a second brand keeps its own inbox.
- [ ] **Step 3:** Trigger the scheduler's tick manually (temporary test hook or calling `StrategyScheduler.tick()` from a vitest with fakes) to confirm a weekly run creates proposals for the following week and a run record; a second tick the same week does nothing.
- [ ] **Step 4:** Screenshots of the Strategy view (desktop + 375 px) and the calendar with ghosts/slots for the user.
