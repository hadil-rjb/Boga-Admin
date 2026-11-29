# Social Media Workspace: Content step before design

Date: 2026-11-21
Status: draft for review

## Intent

Separate writing a post from designing it. Today a post starts on the canvas: the user picks a format or template, lands in the editor, invents the words there, and only writes the caption at the very end in the Schedule dialog. Three problems follow: carousel text comes out messy, teams have no place to approve copy before design work starts, and people struggle to know what to say.

The new **Content** section is where a post's words are decided first: the idea, objective, audience and key message; then the hook, body, CTA and caption; then, for carousels, the text of each slide. AI helps at every step but never takes control away. When the content is ready (and approved, where the brand requires it), one button sends it to Studio and the text lands in the right layers of the chosen template.

It must feel like part of the existing workspace: same sidebar, same cards, chips, modals and buttons, same look. Not a separate tool, and not a heavier workflow.

Success: a user goes from an idea to a filled-in carousel design without retyping any text, and a reviewer can approve or send back copy without opening the editor.

## Goals

1. Capture the brief: idea, objective, audience, key message.
2. Write and structure the copy: hook, body, CTA, caption.
3. Plan carousel content slide by slide (add, remove, reorder).
4. AI suggestions and rewrites, always accept/dismiss, never silent overwrite.
5. Review and approval before design, for teams.
6. Send approved content to Studio; text fills the matching template layers automatically.

## Non-goals

- No change to how posts are scheduled or published.
- No real-time co-editing of a content draft (last write wins, like designs today).
- No new permissions system; approval uses the existing `user.role`.
- No change to the editor itself beyond receiving content and showing a link back to it.
- Automations are not touched.

## Anti-goals (failure even if it works)

- A mandatory step: users who just want to open Studio and design must still be able to. Content is the recommended path, not a gate in front of Studio.
- A wizard of many screens or a form with dozens of fields. One page, sections that collapse, only the hook and key message feel required.
- AI that rewrites what the user typed without asking.
- Approval friction for a solo user. If the brand doesn't require approval, there is no review state in the way.
- Losing the user's words: what's written in Content must arrive in the design exactly, or the user must be told where it didn't fit.

## What exists today

- `frontend/studio/engine.js` (vanilla JS, template-literal HTML, `ACT` handlers, hash routes):
  - `NAV` (about line 673): sidebar items `overview, studio, planner, brand, settings`. Router `route()` about line 729. Pages in `PAGES.*`.
  - `createDesign({ name, tpl, ratio, slides, source, mutate })` (about line 938). `mutate(d)` can write text into layers; `ACT.fromArticle` already puts an article title into the layer named `Title`.
  - Ideas: `S.ideas` = `[{ t, cat, p, tpl }]`, shown in Overview (about 1076) and the Studio tray (about 1180) with one action, "Design it" (`ACT.fromTpl`).
  - `openSchedule(d, o)` (about line 5175): the Schedule dialog with caption (shared + per network), first comment, link, networks, time.
  - Post statuses `ST_C` (about 4899) already include Draft, In Review, Approved, Rejected.
  - UI helpers: `modal()`, `toast()`, `ic()`, CSS classes `btn primary/secondary/ghost sm`, `chip`, `seg`, `tabs`, `card`, `field`, `widget` in `frontend/styles/studio.css`. Native HTML5 drag and drop (planner, brand kit).
- `frontend/studio/templates.js`: `TPL` built-in templates. Text layers are made with `Tx(...)` and named by purpose (`Headline`, `Kicker`, `Title`, `Footer`, `Body`…). Brand templates (saved designs, Figma imports) have whatever layer names they came with.
- `frontend/lib/social/persist.ts` + `backend/src/social/workspace.service.ts`: per-brand data is synced as a delta. Designs and posts live in their own collections (`social_designs`, `social_posts`, `strict:false`); other per-brand keys ride along in the brand's `extraData`.
- AI: `POST /ai/social-caption` (`backend/src/ai/ai.service.ts` about 241) already writes captions from brand voice, dos/don'ts, tone and design text. The Studio Agent has `write_caption` and `manage_slides`.
- Brand: `voice, dos, donts, hashtags, cta, lang, audience` on the brand schema, available to every AI call.

## Approaches considered

- **A. Content page per post + status board (chosen by the user).** New sidebar item, a board of cards by stage, one document page per piece of content, "Send to Studio" at the end. The only option where drafts you come back to, reviewers and approval feel natural.
- **B. Three-step pop-up before the editor.** Fastest to build, feels light, but pop-ups don't suit drafts you return to or a reviewer opening someone else's work. Fails the team-workflow goal.
- **C. Content tab inside the editor.** Keeps one screen, but puts content and design back together, which is the opposite of the goal; approval would happen inside the design tool.

## The design

### 1. Where it sits

- New sidebar item **Content** between Overview and Studio: `['content', 'Content', 'doc']`. Routes `#/content` (board) and `#/content/:id` (one piece).
- Ideas move in: `contents` becomes the single source of truth. On load, every existing `S.ideas` entry (seeds included) is migrated once into a content item with status Idea (keeping its `tpl` as the suggested template), and `S.ideas` is then derived from contents with status Idea, never written to directly. An idea that moves to Writing leaves the Overview Ideas tab and the Studio tray. "Design it" on Overview and the Studio tray stays, plus a new "Write it" that opens the idea in Content.
- Studio keeps its "New design" tiles unchanged (Content is never forced). Studio's empty state and the Overview "Next up" get a small "Start with content" link.

### 2. The board (`#/content`)

```
Content                                   [Search] [Network ▾] [+ New content]
 Ideas (6)     Writing (3)    In review (2)   Approved (1)    In design (4)
 ┌─────────┐   ┌─────────┐    ┌─────────┐     ┌─────────┐     ┌─────────┐
 │5 tips on│   │Q4 launch│    │Hiring   │     │CPI      │     │Webinar  │
 │pricing  │   │Carousel·│    │post     │     │explainer│     │recap    │
 │Education│   │6 slides │    │by Sara ●│     │✓ Admin  │     │→ design │
 └─────────┘   └─────────┘    └─────────┘     └─────────┘     └─────────┘
```

- Columns are the content statuses: **Idea → Writing → In review → Approved → In design**. "In review" and "Approved" columns are hidden when the brand doesn't require approval; a solo user sees Idea → Writing → Ready → In design (Ready = Approved without the ceremony).
- Cards show title, format (single / carousel · n slides), target networks icons, author avatar, and the last comment or "changes requested" badge.
- Drag a card between columns to change status, within the rules below (native HTML5 DnD, same as the planner). Dropping into a column you're not allowed to (e.g. Approved without the right) snaps back with a toast explaining why.
- Board on narrow screens collapses into a list grouped by status.
- "+ New content" creates a Writing card and opens it.

### 3. The content page (`#/content/:id`)

One scrolling page, three sections that collapse, plus an AI rail on the right (below the page on narrow screens).

```
← Content   Q4 launch carousel                     Writing ▾   [Send to Studio →]
┌─ Brief ─────────────────────────────────┐  ┌─ AI ───────────────────────┐
│ Idea         [one line]                 │  │ ✦ Suggest 5 hooks          │
│ Objective    (Awareness|Engagement|     │  │ ✦ Draft the body           │
│               Traffic|Leads|Sales)      │  │ ✦ Plan the slides          │
│ Audience     [brand default, editable]  │  │ ✦ Write the caption        │
│ Key message  [one sentence] *           │  │ ✦ Check against brand voice│
│ Format  (Single | Carousel)  Networks ☐ │  │ ── Suggestions ──          │
├─ Copy ──────────────────────────────────┤  │ "Stop guessing your prices"│
│ Hook *     [ ]  ✦                        │  │   [Use] [Dismiss]          │
│ Body       [ ]  ✦                        │  └────────────────────────────┘
│ CTA        [ ]  ✦   (brand CTA default)  │
│ Caption    [ ]  ✦  #  2,180 left (IG)    │
├─ Slides (carousel only) ────────────────┤
│ ⋮⋮ 1 Hook    "Stop guessing your prices"│
│ ⋮⋮ 2 Point   title [ ] body [ ]         │
│ ⋮⋮ 3 Point   …                           │
│ ⋮⋮ 6 CTA     "Book a call"               │
│ [+ Add slide]                            │
├─ Review ────────────────────────────────┤
│ Comments thread · Request changes · Approve
└─────────────────────────────────────────┘
```

- **Brief**: idea, objective (single choice chip row), audience (pre-filled from brand `audience`), key message (required), format (single / carousel), networks (from connected platforms; drives caption limits). Collapses to a one-line summary once filled.
- **Copy**: hook (required), body, CTA (pre-filled from brand `cta`), caption. Each field has a small ✦ button for AI on that field. Caption shows the tightest character limit of the chosen networks, reusing the limits the Schedule dialog already checks.
- **Slides** (only when format = carousel): an ordered list. Each slide has a type (**Hook / Point / Quote / Stat / CTA**) and short fields (title, body). Drag handle to reorder, add, delete, duplicate. Slide 1 defaults to the hook text and the last slide to the CTA, linked until the user edits them separately. Per-slide character guidance (soft warning, not a block) so text fits a 4:5 canvas.
- Saves automatically (same debounced persist as designs). "Saved" indicator in the header.

### 4. AI: suggestions, never overwrites

- Every AI action returns **suggestions** shown in the rail as cards with **Use** (replaces the field; one undo restores the previous text), **Insert** (for body/caption: appends) and **Dismiss**.
- Field ✦ menu: *Suggest*, *Improve*, *Shorter*, *Punchier*, *Match brand voice*. Works on the current text if any, else from the brief.
- **Plan the slides**: proposes a full slide list from the brief and copy; the user sees it as a preview and accepts all, or accepts slides one by one. Never replaces existing slides without that preview.
- **Check against brand voice**: lists issues (don't-words used, too long for a network, missing CTA) with a fix suggestion each.
- All calls send the brief + brand voice/dos/donts/lang/audience. Backend: one new endpoint `POST /ai/social-content` with an `action` (`hooks | body | cta | caption | slides | improve | check`) built next to `social-caption` in `ai.service.ts`, sharing its brand-voice prompt pieces. Costs count in the existing AI usage page.

### 5. Review and approval

- Brand setting (Brand kit → Publishing, or Settings): **"Approve content before design"**, off by default.
- When on: the author presses **Submit for review** (status Writing → In review). The page becomes read-only for the author except comments. Reviewers see **Approve** and **Request changes** (with a required note) at the top and in the Review section.
- Roles (existing `admin` = Owner, `editor`, `viewer`): owners and editors write, submit and comment. Viewers see Content read-only and cannot comment (they stay `persist.readOnly`; no new write path). Only **Owners** (`role === 'admin'`) can approve or request changes (decided with the user). An Owner may approve their own content, so solo Owners aren't blocked. An Editor who drags a card into Approved sees it snap back with "Only Owners can approve content".
- Request changes → status back to Writing, note pinned at the top of the page and on the card.
- Editing approved content sends it back to Writing (with a confirm: "This will need approval again").
- Overview gets a count in the existing "in review" line: "2 pieces of content waiting for review".
- Comments: a simple thread per content (`{ by, at, text }`), stored on the content item. No @mentions in this phase.

### 6. Send to Studio

- Button enabled when status is Approved (approval on) or when hook + key message are filled (approval off). Disabled state has a tooltip saying what's missing.
- Opens a small modal: **pick a template** (built-in and brand templates, filtered to ones that can hold this format; the last one used is pre-selected) and **ratio** (brand default). A live mini-preview shows the first slide with the text filled in.
- Then `createDesign({ name: title, tpl, ratio, slides: n, source: 'Content', mutate })` where `mutate` writes text into layers by **role**:
  - Each text layer can carry a `role`: `hook, title, body, cta, kicker, handle`. Built-in templates get roles added once in `templates.js`. Layers without a role are matched by name (`Headline|Title → title/hook`, `Body|Subtitle|Text → body`, `CTA|Button → cta`, `Kicker → kicker`), case-insensitive.
  - Single post: hook → hook/title layer, body → body, CTA → cta.
  - Carousel (decided with the user): **three layouts, cover / middle / end**. The send modal for a carousel shows three template pickers: **Cover** (slide 1), **Middle** (every slide between), **End** (the last slide). Middle and End default to the same template as Cover, so a user who doesn't care picks once. Page n is built from the template for its position; slide title → title/hook layer, slide body → body layer, the end slide's text → cta layer first. A carousel with 2 slides uses Cover + End; 1 slide uses Cover only. Slide types (Hook / Point / Quote / Stat / CTA) don't pick layouts; they guide the AI and the length hints.
  - This needs `createDesign` to accept a template per page (e.g. `tpl` as a string or `{ cover, middle, end }`); existing callers keep passing a string. Brand templates (single saved pages in `social_templates`) work in any of the three slots.
  - The send modal's preview shows the cover, one middle slide and the end slide, filled in.
  - Text that found no layer is not dropped: the editor opens with a one-time notice "2 pieces of text had no place in this template" listing them with Copy buttons.
  - Text that found a layer but overflows its box is flagged in the same notice ("Slide 3 title is longer than its box"), with a click that selects that layer. No automatic font shrinking in this phase.
- Content approval and post review are independent. Approved content does not skip the existing post `review.state` or Notion approval when the design is scheduled.
- The design stores `contentId`; the content stores `designId` and moves to **In design**. The content's caption, networks and CTA link pre-fill the Schedule dialog when that design is scheduled (`openSchedule` reads the linked content if `cap` is empty).
- Editor header shows a "Content" chip linking back. Changes in the design do **not** flow back into Content (one direction, so nothing is overwritten silently). Sending the same content again creates a new design after a confirm.
- Brand templates (saved designs, Figma imports) with no roles: the first time one is used from Content, a small "Which text is the hook / body / CTA?" picker appears in the send modal, listing the template's text layers; the answer is saved as roles on the template.

### 7. Data

New per-brand list `contents`, its own collection `social_contents` (like posts: `brandId, id, order, hash`, `strict:false`), synced through the same delta path in `persist.ts` and `workspace.service.ts`.

```
Content {
  id, title, status: 'Idea'|'Writing'|'In review'|'Approved'|'In design',
  brief: { idea, objective, audience, message, format: 'single'|'carousel', pf: [] },
  copy:  { hook, body, cta, caption },
  slides: [{ id, type: 'hook'|'point'|'quote'|'stat'|'cta', title, body }],
  review: { by?, at?, note? }, comments: [{ id, by, at, text }],
  designId?, by (author), at, upd
}
```

Design gets optional `contentId`. Template text layers get optional `role`. Brand gets `approveContent: boolean`.

## Decided with the user

- Approach A: a Content section with a board and one page per piece of content.
- All six capabilities above are in scope; the workflow must stay simple.
- Content is separate from design; Studio receives the text automatically.
- Carousels use three layouts: cover, middle, end.
- Only Owners approve content.

## Calls I made (correct any)

- Content is optional; Studio's direct "New design" stays.
- Approval is off by default, per brand.
- Five content statuses, separate from post statuses.
- Its own collection rather than riding in the brand document (content can be large and many).
- One-way flow Content → Design.
- `contents` is the source of truth for ideas; `S.ideas` is derived from it.
- Viewers are read-only in Content and cannot comment.
- Text that overflows its box is flagged, not auto-shrunk.
- Content approval is independent of post review.
- Slide types Hook / Point / Quote / Stat / CTA.

## Left to the builder

- Exact CSS for the board and page, using existing classes and tokens.
- Debounce timing and autosave indicator.
- Exact prompts for `/ai/social-content`.
- Where the "Approve content before design" toggle sits (Brand kit or Settings).
- Tests: vitest for the layer-matching (`role` then name) and status rules; backend unit test for the new sync collection.
