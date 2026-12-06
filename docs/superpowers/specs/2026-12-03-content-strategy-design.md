# Social Media Workspace: AI content strategy

Date: 2026-12-03
Status: draft for review

## Intent

Today the Content section helps once someone already has an idea: the AI rail writes hooks, captions and slides for one post at a time, and "Seasonal" plans greetings for known occasions. Nobody is helped with the harder part: **what should we post, when, and why**. The team fills the calendar by hand, posting is uneven, and the fintech brands miss timely subjects (a Fed decision, a CPI print, a big market story) that the workspace already knows about through its news and economic-calendar feeds.

The new **Strategy** mode turns Content into a strategist that proposes, while people decide:

1. It finds what is happening: fintech and market headlines, upcoming economic events, seasonal occasions.
2. It reads each brand: identity, audience, voice, and new **content pillars** and **posting rhythm**.
3. It proposes a dated plan (date, format, pillar, angle, and *why*), every week on its own and whenever someone asks.
4. A person approves, edits or rejects each proposal. Only approved ideas reach the calendar.
5. Approved ideas become complete drafts (brief, copy, caption, carousel slides) in one click, then follow the existing content flow (review, Send to Studio, schedule).
6. The calendar shows the rhythm: open slots, the week's progress and the pillar mix, so the schedule stays consistent.

It works per brand, for every brand in the workspace, and it uses only sources the workspace already has, plus the AI key already configured. No new paid APIs.

**Success:** on Monday morning each brand with Strategy on has next week's proposals waiting, each with a reason someone can check in seconds. Approving and drafting a week takes minutes, not an afternoon. The calendar has no unplanned gaps against the brand's rhythm.

## Goals

1. Trending topics per brand, from the existing news feeds and economic calendar, ranked for the brand.
2. Brand strategy settings: content pillars (with a target share) and posting rhythm (posts per week, preferred days, format mix).
3. On-demand planning: "Plan next week", "Plan this month" and "Plan next month" for the current brand.
4. Weekly background planning: per brand, opt-in, proposes the next week's open slots and notifies the team.
5. Human approval: proposals live in an inbox; nothing reaches the calendar, a draft or a design without a person approving it.
6. One-click drafting of approved ideas into full content (brief, hook, body, CTA, caption, slides), one at a time or in bulk.
7. Rhythm on the calendar: open slots, a weekly "planned vs target" line, the pillar mix, and "Fill this slot".

## Non-goals

- No auto-publishing and no auto-scheduling of posts. Strategy stops at content (status Idea or Writing). Designing and scheduling stay manual, as today.
- No new data providers (no paid trend APIs, no social listening, no competitor scraping).
- No cross-brand dashboard in this phase. Each brand has its own Strategy view; the notification bell carries cross-brand alerts.
- No performance-based learning (likes, reach) in this phase. Rejection reasons and past content are the only feedback.
- No change to the content page, the AI rail, content approval, Send to Studio or the Planner, beyond the entry points below.

## Anti-goals (failure even if it works)

- **The AI fills the calendar on its own.** Proposals never appear as content until a person approves them.
- **Generic posts.** A proposal without a concrete reason (a source headline, an event, an occasion, or a pillar gap) is a failure. Every proposal shows its "why" and links its sources.
- **Noise.** A weekly run that dumps 30 ideas nobody reads. Proposals are capped at the brand's open slots (plus a small buffer), and stale ones expire.
- **Surprise AI spend.** The background run is opt-in per brand, runs at most once per brand per week, skips when there is no AI key, and every call is logged on the AI usage page.
- **A heavier tool.** Strategy is a mode of Content, not a new section with its own vocabulary. Same cards, chips, dropdowns and modals as the calendar.
- **Repeats.** Proposing the same subject the brand posted last week, or one a person already rejected.

## Constraints and what exists

- Frontend: `frontend/studio/content-ui.js` (calendar, content page, AI rail, Seasonal dialog), `content-model.js` (statuses `Idea → Writing → In review → Approved → In design`, pure helpers), `content-ai.js` (request bodies, cleaning AI answers), `occasions.js` (seasonal calendar, `suggestGroups`, `isFintech`). Vanilla JS, template-literal HTML, `ACT.*` handlers, hash routes (`#/content`, `#/content/:id`). Contents sync through `persist.ts` → `workspace.service.ts` (collection `social_contents`, delta by hash).
- Brand (`social_brands`, `strict:false`): `industry, about, audience, voice, dos, donts, hashtags, cta, lang, newsTopics {en, ar}, seasons, approveContent`. No pillars, no rhythm.
- Signals already on the backend:
  - News: `social/markets/markets.ts` `news(source, q, lang, limit, topics)`: FXStreet, CNBC, MarketWatch, Google News (Arabic too), cached in memory. Brand topics from `brand.newsTopics` (the engine suggests them with `suggestTopics`).
  - Economic calendar: `social/calendar/feeds.ts` `dayEvents(date, tz, countries, source)`: TradingView / Forex Factory, with impact level.
  - Occasions: `frontend/studio/occasions.js` (pure, no DOM).
- AI: `ai.service.ts` `complete(system, user, { maxTokens, feature })` with throttling and usage logging; `social-content.ts` (prompt builder + parser, unit-tested) for `/ai/social-content`.
- Background jobs: `setInterval` tick services with a `busy` flag and `NODE_ENV === 'test'` guard (`gsc/monitor.service.ts`, `publishing/publish.scheduler.ts`). Notifications: the user notification bell (`NotificationBell.tsx`, `user.notifications`), already fed by the SEO monitor.
- Roles: `admin` (Owner), `editor`, `viewer`.

## Approaches considered

- **A. On-demand strategist.** Plans only when someone clicks. Predictable cost, simplest, but nothing waits for the team on Monday.
- **B. Weekly background run.** A server job proposes the next week for every brand. Hands-off, but spends AI without a click and can go stale.
- **C. Full autopilot.** Drafts and queues posts, approval at the end. Rejected: review comes last, when changes cost most, against the human-approval requirement.
- **Chosen by the user: hybrid of A and B.** One server-side planner used two ways: on demand from the Strategy view, and a weekly opt-in run per brand. Both write proposals into the same inbox; both need a human approval.

## The design

### 1. Where it sits

- Content gets a two-way switch in its toolbar, left of the views: **Calendar | Strategy** (`#/content` and `#/content/strategy`). Same page header, same brand switcher. The Content sidebar item shows a small count of proposals waiting for the current brand.
- Viewers see Strategy read-only (proposals and trends, no actions).

### 2. Brand strategy settings

A **Strategy** card in the Brand kit (also opened from the Strategy view's "Set up" and ⚙ button), stored as `brand.strategy`:

```
strategy: {
  pillars: [{ id, name, share, desc }],       // share in %, sums to 100 (soft: the UI normalises)
  rhythm: { perWeek: 3, days: [1,3,5], formats: { single: 50, carousel: 50 } },
  auto: false,                                 // weekly background run on/off
  countries: ['US','EU'],                      // economic calendar markets (feeds.ts COUNTRY_CODES only)
}
```

- **Pillars:** 3 to 6, each with a name, a one-line description and a target share. "✦ Suggest pillars" asks the AI from `industry, about, audience, voice` (a fintech brand gets, for example, *Education / Market moves / Product / Trust & security / Culture*). Suggestions are shown and accepted, never written silently.
- **Rhythm:** posts per week (1 to 14), preferred weekdays, format mix (single vs carousel).
- **Weekly planning:** one toggle, "Propose next week's posts every Monday", with a line saying it uses the workspace's AI key and is logged in AI usage. Only Owners can turn it on or off.
- **Markets** for the economic calendar, chosen from the markets the feeds support (`COUNTRY_CODES` in `feeds.ts`: US, EU, GB, JP, CN, CA, AU, NZ, CH, DE, FR, IT, ES), pre-filled US + EU, plus FR for a French-language brand. Tunisia is not in the feeds: the picker says so in one line ("Tunisian events come from occasions, not the economic calendar"), it is never silently dropped.
- Brands without a strategy still work: Strategy shows a short setup card instead of an empty inbox, with the AI suggestion ready.

### 3. Signals

A pure function on the backend gathers one **signal pack** for a brand and a date window:

- **Headlines:** last 7 days from the brand's news topics (`newsTopics` in the brand's language, both feeds when the brand posts in Arabic), deduplicated, at most 40, title + source + url + date.
- **Events:** economic calendar events in the window for the brand's countries, high and medium impact only, with their date.
- **Occasions:** the brand's occasion groups in the window (`occasions.js` logic, shared with the backend; see Left to the builder).
- **Brand:** identity fields, pillars, rhythm, voice, dos and don'ts.
- **Memory:** titles and pillars of the brand's content in the last 60 days and the next 60, plus rejected proposals' titles and reasons from the last 90 days, so nothing repeats.
- **Open slots:** the rhythm's days in the window that have no content and no pending proposal.

Sources that fail (a feed down, no events) are skipped and named in the run's summary; the plan still runs on what is left.

**Open slots and the weekly target:**
- Every planned content (any status, seasonal posts included) and every pending proposal counts toward the week's `perWeek`, whatever its day.
- A week's open slots = `perWeek` minus what counts, placed on the rhythm days that have nothing (then on other free days if the rhythm days run out). Never on a past day.
- So a run or a plan proposes at most the open slots, plus up to 2 extra on the busiest-news days (the buffer), for any window length.

**Thin signals for later weeks:** news feeds give current headlines, and the economic calendar is reliable for the next week or two. A plan for next month therefore leans on pillars, occasions and scheduled events, and on current news only for its first weeks. Each proposal's "Why" says which kind it is, so a pillar-gap idea never pretends to be a trend.

### 4. Trending now

A panel in the Strategy view (right column; below the inbox on phones): **5 to 8 topics** for the brand, each with:
- a short topic name ("Fed holds rates", "Stablecoin rules in the EU"),
- why it matters to this brand, one line,
- its sources (headline links, event chip with date),
- a heat label from how many sources and how recent (Rising / Hot / Upcoming for a dated event),
- **Plan a post**: creates one proposal for the next open slot (or a date the user picks) with this topic as its reason.

The topics come from the AI clustering the signal pack's headlines and events against the brand (one call, cached per brand for 6 hours; "Refresh" forces it). Without an AI key, the panel falls back to the raw headlines and events, filtered by topics, with no ranking.

### 5. Proposals and the inbox

**Planning** (on demand or weekly) sends the signal pack to Claude and gets back proposals for the open slots, respecting the rhythm, the format mix and the pillar shares (the pillar most behind its share goes first). Each proposal:

```
Proposal {
  id, brandId, date, format: 'single'|'carousel', pillar, title, angle,   // angle: 1-2 sentences, the take
  objective, why, sources: [{ kind: 'news'|'event'|'occasion'|'pillar', label, url?, date? }],
  status: 'pending'|'approved'|'rejected'|'expired', reason?,            // reason: why rejected (optional)
  run: { id, kind: 'weekly'|'manual', at }, contentId?, decidedBy?, decidedAt?
}
```

Stored server-side in a new collection `social_proposals` (not in the synced `contents`), so the background run never collides with the client's content sync.

**The inbox** (Strategy view, main column):

```
Strategy · Boğa                        [Plan ▾ Next week | This month | Next month]  ⚙
This week 2/3 planned · Next week 0/3 · Pillars: Education 20% (target 40%) ▲
── Next week · Proposed Mon 7 Dec by the weekly run (6) ────────── [Approve all]
┌─────────────────────────────────────────────────────────────────────────┐
│ Tue 15 · Carousel · Market moves                                        │
│ What the Fed's pause means for your savings                             │
│ Angle: 5 slides, plain-language, what changes for a Tunisian saver      │
│ Why: FOMC decision Dec 16 · 3 headlines (CNBC, FXStreet) · pillar behind│
│                                  [✓ Approve] [✎ Edit] [✕ Reject] [⋯]   │
└─────────────────────────────────────────────────────────────────────────┘
```

- Grouped by week, sorted by date. Each card: date, format, pillar chip (pillar colour), title, angle, "Why" with source chips (links open in a new tab).
- **Approve** creates a content item (status **Idea**, `date`, `brief.idea` = title, `brief.objective`, `brief.format`, `brief.pf` = brand default networks, `pillar`, `strategy: { proposalId, why, sources }`) and the card turns into a link to it. **Approve all** for a week, with an undo toast.
- **Edit** opens the card in place: date (only open or future days), format, pillar, title, angle. Then Approve.
- **Reject** asks an optional reason in a small popover (chips: *Off-brand*, *Not timely*, *Already covered*, *Too generic*, or free text); the reason feeds the next runs.
- **⋯**: *Another angle* (regenerates this one proposal), *Move to another day*.
- Pending proposals whose date has passed become **expired** and leave the inbox (shown in a collapsed "Expired (n)" line).
- Proposals also show on the calendar as **dashed ghost tiles** on their day (toggle in the filter: "Show proposals", on by default), with Approve / Reject in their ⋯ menu, so a person can work from either view.
- Approving or rejecting is open to Owners and Editors. This approval is about the *idea*; content approval (`approveContent`) and post review still apply later, unchanged.

### 6. From approved idea to full draft

- On an approved idea (content page, calendar ⋯ menu, inbox card link), **✦ Draft it** fills the brief (audience, key message), copy (hook, body, CTA, caption) and, for carousels, the slides, in one AI call, and moves the content to **Writing**.
- It only fills empty fields; anything a person typed stays. The result is shown as a normal content page the user then edits (the AI rail still works).
- **Draft all approved** in the inbox's week header drafts every approved Idea of that week that is still empty, one after another, with progress and a summary toast ("5 drafted, 1 failed: retry").
- The draft carries the proposal's angle, why and sources to the AI, so the post says something concrete.

### 7. Rhythm on the calendar

- On rhythm days with nothing planned (and no proposal), the Month and Week views show a light **open slot** chip: "+ Open slot". Click: a small menu: *Pick a pending proposal* (list), *Suggest for this day* (one proposal), *New content*.
- The calendar bar shows the visible week's or month's progress, "8/12 planned", and a pillar mix line with the pillar most behind its target highlighted.
- Content cards show a small pillar colour stripe when they carry a pillar. The filter gets a **Pillar** group.

### 8. Weekly background run

- A `StrategyScheduler` tick service (same pattern as `SeoMonitor`: `setInterval`, `busy` flag, off in tests) checks every hour. For each brand with `strategy.auto`, once per ISO week (key: brandId + ISO week of the run), after Monday 07:00 in the workspace timezone (Africa/Tunis default), it:
  1. expires past pending proposals,
  2. refreshes the brand's trending topics,
  3. plans the open slots of the **following** week, Monday to Sunday (a run on Mon 7 Dec plans 14–20 Dec), so the team has a week of lead time and the run never competes with posts already in progress,
  4. records the run (`social_strategy_runs`: brandId, week, at, counts, skipped sources, error).
- **Bell:** there is no stored notification list today (`NotificationBell.tsx` builds its alerts in the browser, e.g. from `/gsc/monitor`). The bell does the same here: it reads `GET /social/strategy/pending` (per brand: pending count, last run, error) and shows "6 post ideas waiting for Boğa" for Owners and Editors, with a new `strategy` toggle next to the existing `seo / editorial / gsc` notification preferences. No new notification store.
- It skips a brand with no open slots, and the whole run when the workspace has no AI key (one log line, one run record with the reason).
- **AI provider:** Strategy uses the workspace default through `ai.service.ts` `complete()` (Claude or Groq, whichever Settings → AI picks), like every other AI feature.
- The Strategy view shows the last run: "Weekly run: Mon 7 Dec, 6 proposed" or its error.

### 9. API

All under `social/strategy`, `Roles('admin','editor')` for writes, viewers can read:

- `GET  /social/strategy/:brandId/proposals?from&to&status` → proposals.
- `POST /social/strategy/:brandId/plan` `{ from, to }` → runs the planner for the window's open slots; returns new proposals.
- `POST /social/strategy/:brandId/proposals/:id/approve` `{ contentId, nonce, edits? }` → marks approved and stores `contentId` (the client then creates the content through its normal save, so the content sync stays the only writer of contents).
- `POST /social/strategy/:brandId/proposals/:id/reject` `{ reason? }`.
- `POST /social/strategy/:brandId/proposals/:id/regenerate` → replaces one pending proposal.
- `POST /social/strategy/:brandId/suggest` `{ date, topic? }` → one proposal for a day.
- `GET  /social/strategy/:brandId/trends?refresh=1` → trending topics.
- `GET  /social/strategy/:brandId/runs?limit=5`.
- `GET  /social/strategy/pending` → per brand the user can see: pending count, last run, error (for the bell and the sidebar count).
- `POST /social/strategy/:brandId/proposals/:id/reopen` → back to pending (undo of Approve / Reject).

**Approve, step by step** (server first; contents keep one writer, the client sync):
1. The client sends `approve` with `{ contentId: 'p_<proposalId>', nonce, edits? }`, `nonce` new per click (6 to 64 characters, required: 400 without it). The server moves pending to approved and stores the nonce, atomically. The same nonce again (a retry of that click) returns the same result; anything else on a decided proposal (another nonce, rejected, expired) returns 409 `{ message: 'Already decided', decidedBy }` and the client shows "Already decided by …" and reloads, saving nothing.
2. Only after the 200 does the client save the content (id `p_<proposalId>`) through the normal content save. If that save fails it calls `reopen` and shows an error.
3. A network failure or 5xx on approve is retried once with the same nonce; if it still fails the client shows an error and creates nothing. A local `p_<id>` content never turns a pending proposal into an approved one.
4. Undo (single or Approve all) calls `reopen` first and deletes only the contents whose reopen succeeded, with a toast for any that couldn't be undone. `reopen` clears the nonce.
- `POST /ai/social-content` gains action `draft` (brief + copy + slides in one JSON answer) and action `pillars` (pillar suggestions for the Brand kit).

### 10. Data

- `brand.strategy` (section 2), on the brand document.
- New collections: `social_proposals` (section 5), `social_strategy_runs` (section 8), and an in-memory trends cache per brand (6 h).
- Content gains optional `pillar` and `strategy: { proposalId, why, sources }`. No new content status.

## Decided with the user

- All three needs matter; AI strategy first: the system must find what to post, not only write it.
- Trending topics from fintech news, financial events and industry updates, using the existing news and economic-calendar integrations; no unnecessary paid APIs.
- Topics matched to each brand's identity, audience and content pillars.
- Monthly (and weekly) plans with dates, formats and ideas.
- Approved ideas become complete briefs, captions and carousel content.
- A consistent posting schedule on the calendar.
- Multi-brand, with a human approval step before anything is finalized.
- Hybrid: weekly background run plus on demand.

## Calls I made (correct any)

- Strategy is a mode of Content (Calendar | Strategy), not a new sidebar section.
- Pillars and rhythm are new brand settings in the Brand kit, with AI-suggested pillars.
- The weekly run is opt-in per brand, Monday 07:00 workspace time, only Owners toggle it.
- Proposals live in their own server collection; approved ones become normal content (status Idea), created by the client.
- Owners and Editors approve or reject proposals; existing content approval and post review stay as they are.
- Strategy stops at content: no auto-design, no auto-scheduling, no publishing.
- Proposals per run or plan are capped at open slots + 2; past pending proposals expire.
- The weekly run plans the following Monday–Sunday, for a week of lead time.
- The bell reads pending proposals the way it reads the SEO monitor; no new notification store.
- Strategy uses the workspace's default AI provider (Claude or Groq), like the rest of the app.
- Approving creates the content first (deterministic id), then marks the proposal; approve is idempotent.
- Any planned content counts toward the weekly target; open slots fill rhythm days first.
- Tunisia isn't in the economic feeds: the markets picker says so; Tunisian dates come from occasions.
- Trending topics are cached 6 hours per brand; without an AI key they fall back to raw filtered headlines and events.
- Rejection reasons and the last 60 days of content are the anti-repeat memory; no engagement data in this phase.
- One AI call drafts a whole piece (new `draft` action) and only fills empty fields.

## Left to the builder

- Prompts for planning, trends, `draft` and `pillars`, and their parsers (pure, unit-tested like `social-content.ts`).
- How the backend gets the occasions logic (share the pure `occasions.js` module or port it with the same tests).
- Exact CSS, using the calendar's existing classes and tokens; pillar colours from a fixed palette.
- How the Content sidebar count refreshes (on route and after actions is enough).
- Tests: vitest for open-slot computation, pillar balancing, proposal → content mapping and the strategy settings normaliser; backend unit tests for the signal pack, planner parsing, the scheduler's once-per-week rule and the approve/reject endpoints.
