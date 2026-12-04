# Content: Formula check, formula slides, events radar, question helper

Date: 2026-12-04 · Status: for approval

## Intent
Bring two Boga tools into the Content section: the **Content Formula** (post value + call to engage, from `content-formula.skill`) and the **Trend Radar** (market events with impact, prep dates and post status). Goal: every post has a gem and an easy question, is checked before scheduling, and big market days are never missed. Same look as the calendar and content page (existing classes, icons first, little text).

## Non-goals
No web search or auto-sourcing of facts. No new paid APIs. No change to publishing/scheduling. The Reel cut and audio from the skill are out of scope.

## 1. Formula check (score /10) — content page
- A pure checker `formula-check.js` (ported from `lint_post.py`, unit-tested) runs on the content as you type. It returns the 10 checks, each `pass | warn | fail | n/a`, with a short reason and where:
  1. Cover question present (slide 1 / hook ends with "?") and hook type not the same as the brand's last 3 covers. 2. A guess cover has options and a later slide reveals it (warn only). 3. Slide 2 has its own headline naming the subject (carousels). 4. A gem: at least one value slide (why/story/timeline/didyouknow/comparison) or a body with a number/date (warn). 5. Words per slide 15–25, 40 max; swipe cue / risk warning only checked when the brand turns them on. 6. Last slide asks a question about the story, not a trade or price. 7. Facts with numbers/dates have a source (content `sources` list, warn). 8. Banned phrases (EN/FR/AR/Darija list from the skill): buy/sell calls, trade instructions, trading-intent questions, engagement bait, guarantees/profit claims, urgency, forecasts, ticker + CTA, price-prediction questions, taking sides on sensitive news. 9. Caption line 1 repeats the cover question. 10. n/a for a single post; carousel approved before any Reel (info).
- UI: a score ring "8/10" in the content page header (green ≥9, amber 6–8, red <6); click opens a **Checks** panel (in the AI rail column): one row per check with ✅/⚠️/⛔ icon, one line, and **Fix with AI** on fixable rows (reuses `/ai/social-content` improve/rewrite with the failing reason as the style note). Calendar tiles show a small red dot when a planned post has a ⛔.
- Brand settings (Brand kit → Strategy): "Risk warning on every slide" + its text, "Swipe cue". Off by default.

## 2. Formula slide builder — content page Slides section
- Slide types become the formula's: **Hook, News, Why it matters, Story, Timeline, Did you know, Comparison, What's next, Your take** (old `point/quote/stat/cta` still load and map: point→why, stat→didyouknow, quote→story, cta→take).
- Brief gets **Content type**: News · Education · Recap · Greeting/quote · Calendar/price alert (chips). Choosing it suggests the format and slide plan ("News, big story: 8 slides — Hook, News, Why, Story ×2, Timeline, What's next, Your take") with **Use this plan** (adds the empty slides, never deletes typed ones).
- **Gem ideas**: AI action "Find gems" returns 3–5 gems tagged with the six patterns (last time it happened, number made real, link to daily life, simple why, turning point, who is behind it); Use puts one in a value slide.
- AI "Plan the slides" follows the formula (types, 15–25 words, first Hook last Your take, slide 2 standalone). Per-slide word counter turns amber >25, red >40.
- Content gets an optional `sources` list (label + URL) under Copy.

## 3. Events radar — calendar
- Per-brand `events` (synced like ideas): `{ id, title, date, end?, impact 1–5, cats[], cert: confirmed|expected|estimate, brief, angle, source, status: ''|post|maybe|skip|done, contentId? }` and `stories` (running stories: `{ id, title, brief, impact }`).
- Auto events: high/medium economic-calendar events for the brand's markets (existing feed) appear as radar events (impact 4/3) without being stored until the user changes their status.
- Calendar: an impact dot (colour by 1–5) on the day + the day cell gets a light "heat" tint for impact ≥4; event chips like occasion chips. Toolbar filter: "Events: all / big only / off".
- Click an event → modal (project style): impact, countdown ("In 3 days", "Happening now"), date certainty, **Prep from <date>** (lead days 5→7, 4→5, 3→3, 2→2, 1→1) or "Prep now", brief, angle, source; status buttons **Make a post · Maybe · Skip**; **Make a post** creates content on the prep day (or event day) prefilled: title, idea=brief, angle, content type News, sources.
- "+ Event" (toolbar ⋯ or day menu) to add/edit manual events and running stories.
- Side panel: Ideas tab gets **Up next** (events in the next 60 days, by date/size, impact dot + countdown + Prep now badge) and **Running stories** (filler ideas, "Make a post").

## 4. Question helper — Copy section
- Two fields: **Cover question** (slide 1) and **Closing question** (last slide), each with hook-type chips: Guess A/B/C · Personal experience · Pick a side (cover) and Pick a side · Personal experience (closer). Not-allowed types (trading intent, price prediction, bait) are blocked by the check.
- "✦ Suggest" gives 3 questions of the chosen type (AI), Use fills the field and the hook/take slide.
- Rotation hint: when the brand's last 3 covers used the same hook type, a small amber note suggests another type.
- Caption: "Start with the cover question" one-click button.

## Data
Content: `formula: { type, coverQ, coverType, closeQ, closeType }`, `sources: [{label,url}]`, slide `type` in the new set. Brand: `events[]`, `stories[]` (per-brand data, synced), `strategy.riskWarning`, `strategy.swipeCue`.

## Calls I made
Checks run client-side (instant, free); only fixes/suggestions use AI. Risk warning/swipe checks off by default (only broker brands need them). Auto economic events aren't stored until acted on. Old slide types map to new ones on load. Events sync like ideas (no new collection).
