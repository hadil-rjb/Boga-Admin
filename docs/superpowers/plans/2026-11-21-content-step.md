# Content Step Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Content section in the Social Media Workspace where a post's brief, copy and carousel slides are written, reviewed and approved, then sent to Studio with the text filled into the template's layers.

**Architecture:** Pure logic in two new ES modules (`content-model.js`: statuses, permissions, ideas migration; `content-fill.js`: layer roles, per-page templates, filling, overflow), unit-tested with vitest. UI in a third module `content-ui.js` installed into the engine the same way as `installVideoStudio(ctx)`. Content items are a new per-brand list `contents`, synced like posts through `persist.ts` delta → `PATCH /social/workspace` → a new `social_contents` collection, with an Owner-only approval guard on the server. One new AI endpoint `POST /ai/social-content`.

**Tech Stack:** Vanilla JS engine (`frontend/studio/*.js`, template-literal HTML, `ACT` handlers, hash routes), Next.js shell, NestJS + Mongoose, vitest on both sides.

**Spec:** `docs/superpowers/specs/2026-11-21-content-step-design.md`

## Global Constraints

- Content is never required: Studio's "New design" tiles and every existing way into the editor keep working unchanged.
- Statuses, exact strings: `'Idea' | 'Writing' | 'In review' | 'Approved' | 'In design'`. With approval off the `Approved` column is labelled **Ready** and `In review` is hidden.
- Only Owners (`user.role === 'admin'`) approve or request changes. Editors write, submit, comment. Viewers read only and cannot comment.
- Brand flag `approveContent: boolean`, default `false`.
- AI never overwrites a field silently: every AI result is a suggestion with Use / Insert / Dismiss; Use is undoable once.
- Content → Design is one way. Design edits never write back to content.
- Text is never dropped on send: unplaced text and overflowing layers are listed in the editor notice.
- Content approval is independent of post `review.state` and Notion approval.
- Slide types: `'hook' | 'point' | 'quote' | 'stat' | 'cta'`. They don't pick layouts.
- Carousel layouts: cover (slide 1), middle (2..n-1), end (slide n). 2 slides = cover + end, 1 slide = cover.
- UI uses existing classes (`btn primary/secondary/ghost sm`, `chip`, `seg`, `tabs`, `card`, `field`, `widget`, `modal()`, `toast()`, `ic()`), native HTML5 drag and drop, no new dependencies.

## Review Focus

1. **Editor bypasses approval through the sync**: an Editor's delta that sets a content to `Approved` (or to `In design` from a non-approved status when the brand requires approval) is refused by the server, and the stored item keeps its previous status. Test in Task 3.
2. **Arabic / RTL brands**: hook and slide text in Arabic fills layers and keeps the layer's `dir`; the overflow check counts it the same way. Test in Task 2.
3. **Empty or missing fields on send**: a carousel slide with an empty body leaves the body layer's template placeholder text cleared (not "Lorem"/sample text) and is not reported as unplaced. Test in Task 2.
4. **Content whose design was deleted**: status `In design` with a `designId` that no longer exists shows "Design deleted" on the card and lets the user send again without a confirm. Test in Task 1 (`designGone`).
5. **Ideas seeded twice**: loading the workspace twice (or in two tabs) must not duplicate migrated ideas. Migration is keyed by a stable id derived from the idea text. Test in Task 1.

---

### Task 1: Content model (pure)

**Files:**
- Create: `frontend/studio/content-model.js`
- Test: `frontend/studio/content-model.test.js`

**Interfaces:**
- Produces:
  - `STATUSES = ['Idea','Writing','In review','Approved','In design']`
  - `SLIDE_TYPES = ['hook','point','quote','stat','cta']`
  - `OBJECTIVES = ['Awareness','Engagement','Traffic','Leads','Sales']`
  - `newContent({ title?, by, brand }) -> Content` (status `'Writing'`, brief.audience = brand.audience, copy.cta = brand.cta, `format: 'single'`, `slides: []`, `comments: []`, `id: 'c' + random`)
  - `columns(approveRequired: boolean) -> { status, label }[]` (approval off: `Idea, Writing, Approved→label 'Ready', In design`)
  - `canMove(c: Content, to: string, { role, approveRequired }) -> { ok: true } | { ok: false, reason: string }`
  - `readyToSend(c, approveRequired) -> { ok: true } | { ok: false, missing: string }`
  - `carouselSlides(c) -> Slide[]` (slide 1 text = hook while `slides[0].linked`, last = cta while `slides[n-1].linked`)
  - `ideaId(text: string) -> string` (stable: `'ci' + hash`)
  - `migrateIdeas(ideas: Idea[], contents: Content[]) -> Content[]` (returns only the new items to add)
  - `ideasFrom(contents) -> Idea[]` (`{ t, cat, p, tpl, cid }` for status Idea)
  - `designGone(c, designs) -> boolean`
  - `Content` shape exactly as the spec's Data section, plus `brief.tpl?` (suggested template from an idea), `slides[i].linked?: boolean`.

- [ ] **Step 1: Write the failing tests** in `content-model.test.js`:

```js
it('approval off: hides In review and labels Approved as Ready', () => {
  expect(columns(false).map((c) => c.label)).toEqual(['Idea', 'Writing', 'Ready', 'In design']);
  expect(columns(true).map((c) => c.label)).toEqual(['Idea', 'Writing', 'In review', 'Approved', 'In design']);
});
it('only Owners approve', () => {
  const c = { status: 'In review', copy: { hook: 'h' }, brief: { message: 'm' } };
  expect(canMove(c, 'Approved', { role: 'editor', approveRequired: true })).toEqual({ ok: false, reason: 'Only Owners can approve content' });
  expect(canMove(c, 'Approved', { role: 'admin', approveRequired: true }).ok).toBe(true);
});
it('viewers move nothing', () => { expect(canMove({ status: 'Idea' }, 'Writing', { role: 'viewer', approveRequired: false }).ok).toBe(false); });
it('approval off: Writing → Ready needs hook and key message', () => {
  expect(canMove({ status: 'Writing', copy: { hook: '' }, brief: { message: 'm' } }, 'Approved', { role: 'editor', approveRequired: false }))
    .toEqual({ ok: false, reason: 'Add a hook first' });
});
it('In design cannot be dragged to by hand', () => {
  expect(canMove({ status: 'Approved' }, 'In design', { role: 'admin', approveRequired: true }).reason).toBe('Use Send to Studio');
});
it('readyToSend respects approval', () => {
  const c = { status: 'Writing', copy: { hook: 'h' }, brief: { message: 'm' } };
  expect(readyToSend(c, true)).toEqual({ ok: false, missing: 'Needs approval from an Owner' });
  expect(readyToSend(c, false).ok).toBe(true);
});
it('migrates ideas once, keyed by text', () => {
  const ideas = [{ t: 'Explain CPI', cat: 'Education', p: 66, tpl: 'quote' }];
  const first = migrateIdeas(ideas, []);
  expect(first).toHaveLength(1); expect(first[0]).toMatchObject({ id: ideaId('Explain CPI'), status: 'Idea', title: 'Explain CPI', brief: { idea: 'Explain CPI', tpl: 'quote' } });
  expect(migrateIdeas(ideas, first)).toEqual([]);
});
it('ideasFrom lists only status Idea', () => {
  expect(ideasFrom([{ id: 'a', status: 'Idea', title: 'X', cat: 'Edu', brief: { tpl: 'quote' } }, { id: 'b', status: 'Writing', title: 'Y' }]))
    .toEqual([{ t: 'X', cat: 'Edu', p: 50, tpl: 'quote', cid: 'a' }]);
});
it('linked first and last slides follow hook and CTA until edited', () => {
  const c = { copy: { hook: 'H', cta: 'C' }, slides: [{ type: 'hook', title: '', linked: true }, { type: 'point', title: 'P' }, { type: 'cta', title: '', linked: true }] };
  expect(carouselSlides(c).map((s) => s.title)).toEqual(['H', 'P', 'C']);
});
it('designGone when the linked design no longer exists', () => {
  expect(designGone({ status: 'In design', designId: 'd9' }, [{ id: 'd1' }])).toBe(true);
});
```

- [ ] **Step 2: Run** `cd frontend && npx vitest run studio/content-model.test.js` — Expected: FAIL (module not found).
- [ ] **Step 3: Implement `content-model.js`.** Pure, no DOM, header comment in the style of `agent-plan.js`. `canMove` rules: viewer → `'Viewers can\'t change content'`; to `'In design'` → `'Use Send to Studio'`; to `'Approved'` with approval on and role ≠ admin → `'Only Owners can approve content'`; to `'Approved'` (either mode) without hook → `'Add a hook first'`, without key message → `'Add the key message first'`; to `'In review'` when approval is off → `'Approval is off for this brand'`. Everything else ok. `ideaId` uses a small string hash (djb2, base36). `migrateIdeas` keeps the idea's `cat` and `p` on the content (`c.cat`, `c.p`); `ideasFrom` uses `c.p ?? 50`.
- [ ] **Step 4: Run the same command** — Expected: PASS.
- [ ] **Step 5: Commit** `git add frontend/studio/content-model.* && git commit -m "Content: status, permission and ideas model"`

---

### Task 2: Filling templates (pure) and template roles

**Files:**
- Create: `frontend/studio/content-fill.js`
- Test: `frontend/studio/content-fill.test.js`
- Modify: `frontend/studio/templates.js` (`tplQuote` :160, `tplArticle` :171, `tplStat` :185, `tplLaunch` :197, `tplFeatures` :209, `tplTestimonial` :219, `tplEvent` :229): add `role` to text layers via the `Tx(..., { role })` option (Tx already spreads `o`).

**Interfaces:**
- Consumes: `carouselSlides(c)` from Task 1.
- Produces:
  - `ROLES = ['hook','title','body','cta','kicker','handle']`
  - `layerRole(layer) -> string | null`: `layer.role` if set, else by name (case-insensitive): `/^(headline|title|heading)$/ → 'title'`, `/^(body|subtitle|text|description)$/ → 'body'`, `/^(cta|button)$/ → 'cta'`, `/^kicker$/ → 'kicker'`, `/^(handle|footer)$/ → 'handle'`; non-text layers → null.
  - `pageTemplates(n: number, tpl: string | { cover, middle?, end? }) -> string[]` (length n; middle/end default to cover)
  - `fillPage(layers, texts: { hook?, title?, body?, cta? }, place: 'single'|'cover'|'middle'|'end') -> { unplaced: { field, text }[] }` — mutates layers. Order of targets per field: `hook → hook, title`; `title → title, hook`; `body → body`; `cta → cta, then body on place 'end'`. A field with empty text clears the matching layer's text to `''`. A non-empty field with no target is unplaced.
  - `fillDesign(d, content) -> { unplaced: { slide, field, text }[] }` — single: one page with `{ hook, body, cta }`; carousel: page i gets `carouselSlides(c)[i]` as `{ title, body }` (end slide also `cta`).
  - `overflows(layer, measure: (text, font) => number) -> boolean`: wraps `layer.text` into `layer.w` using `measure` and the layer's `size/weight/font/ls`; true when `lines * size * lh > layer.h + 1`.
  - `textLayers(layers) -> { id, name, text, role }[]` (for the role picker in Task 9).

- [ ] **Step 1: Write the failing tests** in `content-fill.test.js` (fake measure `(s) => s.length * 10`, like `captions.test.js`):

```js
it('role from field first, then name', () => {
  expect(layerRole({ type: 'text', name: 'Headline' })).toBe('title');
  expect(layerRole({ type: 'text', name: 'Whatever', role: 'cta' })).toBe('cta');
  expect(layerRole({ type: 'rect', name: 'Title' })).toBe(null);
});
it('page templates: cover / middle / end', () => {
  expect(pageTemplates(4, { cover: 'quote', middle: 'stat', end: 'launch' })).toEqual(['quote', 'stat', 'stat', 'launch']);
  expect(pageTemplates(2, { cover: 'quote', middle: 'stat', end: 'launch' })).toEqual(['quote', 'launch']);
  expect(pageTemplates(1, { cover: 'quote', end: 'launch' })).toEqual(['quote']);
  expect(pageTemplates(3, 'quote')).toEqual(['quote', 'quote', 'quote']);
  expect(pageTemplates(3, { cover: 'quote' })).toEqual(['quote', 'quote', 'quote']);
});
it('hook falls back to the title layer; missing body layer is reported', () => {
  const L = [{ type: 'text', name: 'Title', text: 'x' }];
  expect(fillPage(L, { hook: 'Stop guessing', body: 'Why' }, 'single').unplaced).toEqual([{ field: 'body', text: 'Why' }]);
  expect(L[0].text).toBe('Stop guessing');
});
it('empty field clears the placeholder and is not unplaced', () => {
  const L = [{ type: 'text', name: 'Title', text: 'x' }, { type: 'text', name: 'Body', text: 'Sample' }];
  expect(fillPage(L, { title: 'T', body: '' }, 'middle').unplaced).toEqual([]); expect(L[1].text).toBe('');
});
it('end slide puts the CTA into the body layer when there is no cta layer', () => {
  const L = [{ type: 'text', name: 'Title', text: '' }, { type: 'text', name: 'Body', text: '' }];
  fillPage(L, { title: 'Ready?', cta: 'Book a call' }, 'end'); expect(L[1].text).toBe('Book a call');
});
it('Arabic text fills and keeps the layer direction', () => {
  const L = [{ type: 'text', name: 'Title', text: '', dir: 'rtl' }];
  fillPage(L, { title: 'الذهب يرتفع' }, 'cover'); expect(L[0]).toMatchObject({ text: 'الذهب يرتفع', dir: 'rtl' });
});
it('overflow when wrapped lines exceed the box', () => {
  const layer = { text: 'aaaa bbbb cccc', w: 100, h: 46, size: 40, lh: 1.15, ls: 0 };
  expect(overflows(layer, (s) => s.length * 10)).toBe(true);
  expect(overflows({ ...layer, text: 'aaaa' }, (s) => s.length * 10)).toBe(false);
});
it('built-in non-live templates each have a title or hook role', () => {
  for (const [k, t] of Object.entries(TPL)) if (!t.live && k !== 'blank')
    expect(t.fn(1080, 1350).some((l) => ['hook', 'title'].includes(layerRole(l))), k).toBe(true);
});
```

- [ ] **Step 2: Run** `cd frontend && npx vitest run studio/content-fill.test.js` — Expected: FAIL.
- [ ] **Step 3: Implement `content-fill.js`**, and add `role` in `templates.js`: main headline/quote text → `'title'`, supporting line → `'body'`, button/link text → `'cta'`, small label above the headline → `'kicker'`, handle/website → `'handle'`. Do not rename layers.
- [ ] **Step 4: Run** `cd frontend && npx vitest run` — Expected: all PASS (existing tests still green).
- [ ] **Step 5: Commit** `git add frontend/studio/content-fill.* frontend/studio/templates.js && git commit -m "Content: fill template layers by role, cover/middle/end pages, overflow check"`

---

### Task 3: Server storage and the Owner-only guard

**Files:**
- Create: `backend/src/social/schemas/content.schema.ts`
- Modify: `backend/src/social/social.module.ts:51` (register the model), `backend/src/social/dto/workspace.dto.ts:46-58` (`contents?: ItemUpsert[]`, `contentOrder?: Record<string,string[]>`, `deleted.contents`), `backend/src/social/workspace.service.ts` (`get()` :41-63, `brandDoc` :66-70, `replace` :100, `applyDelta` :119-171), `backend/src/social/social.controller.ts:22-24` (pass the caller's role)
- Test: `backend/src/social/workspace.contents.test.ts` (same mocking style as `workspace.conflicts.test.ts`, plus `vi.mock("./schemas/content.schema", ...)`)

**Interfaces:**
- Produces:
  - Mongoose `SocialContent` in collection `social_contents`: `brandId (index), id, order, hash, status`, `strict:false, minimize:false, timestamps:true, versionKey:false`, unique index `{ brandId, id }`.
  - `WorkspaceService.get()` returns `data[brandId].contents: Content[]`.
  - `applyDelta(dto, actor: { role: string })` — new second parameter. Controller: `sync(@Req() r, @Body() dto) { return this.ws.applyDelta(dto, { role: r.user?.role }); }`.
  - Guard: for each incoming content, read the stored item; if `actor.role !== 'admin'` and the incoming status is `'Approved'` while stored isn't, or incoming is `'In design'` while stored isn't `'Approved'` and the brand's `approveContent` is true, keep the stored `status` and `review` (rest of the item is saved). Return `{ ok: true, refused: [{ brandId, id }] }` when anything was kept.
  - `brandDoc` strips `contents` from `content` so it never lands in `extraData`.

- [ ] **Step 1: Write the failing tests**:

```ts
it("get() returns each brand's contents in order", async () => { /* seed social_contents rows for brand b1 with order 1,0 → data.b1.contents ids in order */ });
it("delta saves contents and order, deletes removed ones", async () => { /* applyDelta({ contents:[{brandId:'b1',item:{id:'c1',status:'Writing'}}], contentOrder:{b1:['c1']} }, {role:'editor'}) then get() */ });
it("an editor can't approve through the sync", async () => {
  // stored c1 status 'In review', brand approveContent true
  const r = await svc.applyDelta({ contents: [{ brandId: "b1", item: { id: "c1", status: "Approved", copy: { hook: "new" } } }] } as any, { role: "editor" });
  expect(r.refused).toEqual([{ brandId: "b1", id: "c1" }]);
  const c = (await svc.get())!.data.b1.contents[0];
  expect(c.status).toBe("In review"); expect(c.copy.hook).toBe("new");
});
it("an owner can approve", async () => { /* same with role admin → status Approved, no refused */ });
it("contents never land in the brand's extraData", async () => { /* PUT workspace with data.b1.contents → brand doc has no extraData.contents */ });
```

- [ ] **Step 2: Run** `cd backend && npx vitest run src/social/workspace.contents.test.ts` — Expected: FAIL.
- [ ] **Step 3: Implement** schema, DTO fields, `get/replace/applyDelta` using the existing `syncItems`/`applyItems` helpers for `contents`, the guard before `applyItems`, controller change.
- [ ] **Step 4: Run** `cd backend && npm test` — Expected: all PASS, including `workspace.conflicts.test.ts`.
- [ ] **Step 5: Commit** `git commit -m "Content: social_contents collection, sync, Owner-only approval guard"`

---

### Task 4: Client sync and engine state

**Files:**
- Modify: `frontend/lib/social/persist.ts` (`toModel` :175-191 add kind `c` with key `c|brand|id` and `contentOrder`; `Delta` :270-279; `diff` kinds :285 and deleted :295-302; `saveSynced` :193-197), handle `refused` in the sync response by re-fetching those items (reuse the conflict refetch path).
- Modify: `frontend/studio/engine.js`: brand data default `{ ..., contents: [] }` (:479, :619 and any `S.data[id] = { designs: [], ... }`); `S.contents` getter beside `S.ideas`; `S.ideas` becomes `ideasFrom(S.contents)` after running `migrateIdeas` on load for every brand; writes to `S.ideas` elsewhere (seed at :284-289, :479) go through `migrateIdeas` instead.
- Test: `frontend/lib/social/persist.test.ts` (extend)

**Interfaces:**
- Consumes: Task 1 `migrateIdeas`, `ideasFrom`; Task 3 delta fields.
- Produces: `S.contents: Content[]` for the active brand, synced like posts. `saveContent(c)` in engine: sets `c.upd = Date.now()`, replaces in `S.contents`, calls the existing save trigger.

- [ ] **Step 1: Failing tests** in `persist.test.ts`: a change to one content sends only `contents:[that item]` and no brand upsert; a removed content appears in `deleted.contents`; reordering sends `contentOrder`.
- [ ] **Step 2: Run** `cd frontend && npx vitest run lib/social/persist.test.ts` — FAIL.
- [ ] **Step 3: Implement** persist and engine changes.
- [ ] **Step 4: Run** `cd frontend && npx vitest run` — PASS. Then start the app (`preview_start`), open `#/overview`, confirm the Ideas tab still lists the seeded ideas and the network tab shows `contents` in the first PATCH.
- [ ] **Step 5: Commit** `git commit -m "Content: sync contents per brand, ideas come from contents"`

---

### Task 5: AI endpoint `POST /ai/social-content`

**Files:**
- Modify: `backend/src/ai/ai.controller.ts:32` (new route beside `social-caption`, `@Roles("admin","editor")`), `backend/src/ai/ai.service.ts` (new `socialContent` after `socialCaption` :241-256)
- Create: `backend/src/ai/social-content.ts` (pure prompt + parse), `backend/src/ai/social-content.test.ts`

**Interfaces:**
- Request `SocialContentDto`: `{ action: 'hooks'|'body'|'cta'|'caption'|'slides'|'improve'|'check', brand, voice?, dos?, donts?, lang?, audience?, cta?, hashtags?, networks?: string[], brief: { idea?, objective?, audience?, message?, format? }, copy: { hook?, body?, cta?, caption? }, slides?: Slide[], field?: 'hook'|'body'|'cta'|'caption', text?: string, style?: 'improve'|'shorter'|'punchier'|'voice' }`
- Response: `{ suggestions: string[] }` for hooks/body/cta/caption/improve (hooks: 5, others: 3); `{ slides: { type, title, body }[] }` for slides (3–10, first `hook`, last `cta`); `{ issues: { field, problem, fix }[] }` for check. Plus `model`.
- `buildContentPrompt(d) -> { system, user, maxTokens }` and `parseContentAnswer(action, text) -> response` in `social-content.ts`. The model is asked for JSON only; `parseContentAnswer` strips code fences, validates shape, drops invalid slide types, clips text (hook 150, title 120, body 400, caption 2200).
- Service reuses `throttle`, `complete(..., { feature: 'Post content' })` so usage shows up on the AI usage page; same "never invent facts" line as `socialCaption`.

- [ ] **Step 1: Failing tests**: prompt contains brand voice, don'ts, key message and language; `parseContentAnswer('hooks', '```json\n["a","b"]\n```')` → `{ suggestions: ['a','b'] }`; slides parse forces first type `hook` and last `cta`, drops `type:'meme'`; non-JSON answer throws `BadGatewayException` with "The AI answer could not be read — try again".
- [ ] **Step 2: Run** `cd backend && npx vitest run src/ai/social-content.test.ts` — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `cd backend && npm test` — PASS.
- [ ] **Step 5: Commit** `git commit -m "Content: AI suggestions for hooks, copy, slides and voice check"`

---

### Task 6: Sidebar item and the board

**Files:**
- Create: `frontend/studio/content-ui.js` with `installContent(ctx)`; this task adds the board.
- Modify: `frontend/studio/engine.js` — `NAV` :673 add `['content', 'Content', 'doc']` after overview; `route()` :729 handle `#/content/:id` (pass `arg` to `PAGES.content.view(arg)`); call `installContent({ S, ACT, PAGES, ic, esc, modal, toast, user, brand, saveContent, persist, createDesign, TPL })` near the `installVideoStudio` call (:13473); Overview ideas list :1076 and Studio tray :1180 get a "Write it" button (`data-act="ctWrite" data-cid`); Studio's empty library state and Overview's "Next up" empty state get a small "Start with content" link to `#/content`; Overview in-review line :1023 adds "n pieces of content waiting for review" when `approveContent`.
- Modify: `frontend/styles/studio.css` — `.ct-board`, `.ct-col`, `.ct-card` built from existing tokens.

**Interfaces:**
- Consumes: Tasks 1, 4.
- Produces: `PAGES.content = { t: 'Content', s: 'Plan and write posts before you design them', view(arg), actions() }`; `ACT.ctNew`, `ACT.ctOpen` (`#/content/:id`), `ACT.ctWrite` (Idea → Writing, open). Drag and drop calls `canMove`; refusal snaps back with `toast(reason)`.
- Board: columns from `columns(brand().approveContent)`; card shows title, `Single` or `Carousel · n slides`, network icons, author initials, `Changes requested` badge when `review.note`, `Design deleted` when `designGone`. Search box filters by title; network filter chips. Under 768px the board renders as a list grouped by status.

- [ ] **Step 1: Implement** the board (UI, no unit test; logic already covered by Task 1).
- [ ] **Step 2: Verify in the app**: `preview_start`, open `#/content`; check columns (approval off: 4 columns, "Ready"); create content; drag Writing → Ready without a hook → toast "Add a hook first" and card snaps back; "Write it" on Overview moves an idea out of the Ideas tab; resize to 375px → list view. `read_console_messages` shows no errors.
- [ ] **Step 3: Commit** `git commit -m "Content: sidebar item and status board"`

---

### Task 7: The content page and review

**Files:**
- Modify: `frontend/studio/content-ui.js` (page view), `frontend/studio/engine.js` (Brand kit: a toggle "Approve content before design" bound to `brand().approveContent`, owner-only, beside the brand's publishing defaults), `frontend/styles/studio.css` (`.ct-page`, `.ct-sec`, `.ct-slide`, `.ct-rail`).

**Interfaces:**
- Consumes: Tasks 1, 4.
- Produces: page at `#/content/:id` with header (back link, editable title, status menu, Saved indicator, Send to Studio button — wired in Task 9), sections Brief / Copy / Slides (when `format === 'carousel'`) / Review, and an empty `.ct-rail` container with `data-ct-rail` for Task 8. Autosave: input events debounce 600 ms then `saveContent`. Caption counter shows the smallest limit of the chosen networks, reusing the limits table used by the Schedule dialog's `checks()` (move it to an exported constant if it is local).
- Slides: add / duplicate / delete / drag to reorder; switching to carousel the first time creates `[hook (linked), point, point, cta (linked)]`; editing a linked slide's title sets `linked: false`. Soft length hint per slide: title > 60 or body > 220 characters shows a muted warning.
- Review (only when `approveContent`): Editors see **Submit for review**; while `In review` fields are read-only for non-Owners; Owners see **Approve** and **Request changes** (modal with required note → status `Writing`, `review = { by, at, note }`). Editing an `Approved` item asks "This will need approval again" and sets `Writing`. Comments thread: owners and editors add `{ id, by, at, text }`; viewers see it read-only. Whole page is read-only when `persist.readOnly`.

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Verify in the app**: fill brief and copy, reload → values kept; switch to carousel → 4 slides, hook/CTA mirror until edited; reorder by drag; turn on approval in Brand kit; as Editor (use a seeded editor account from the backend seed if present, else temporarily set `user.role` in the console) submit → read-only, no Approve button; as Owner approve, then request changes → note pinned. Screenshot the page.
- [ ] **Step 3: Commit** `git commit -m "Content: brief, copy, slides and review page"`

---

### Task 8: AI rail

**Files:**
- Modify: `frontend/studio/content-ui.js` (rail + field ✦ menus), `frontend/styles/studio.css` (`.ct-sug`).

**Interfaces:**
- Consumes: Task 5 endpoint via the engine's `api()` helper; Task 7 page.
- Rail buttons: Suggest 5 hooks (`hooks`), Draft the body (`body`), Plan the slides (`slides`, carousel only), Write the caption (`caption`), Check against brand voice (`check`). Field ✦ menu: Suggest / Improve / Shorter / Punchier / Match brand voice (`improve` with `style`).
- Suggestions render as cards: **Use** (replace field; keep previous value in `undo` for a single Undo link in the toast), **Insert** (body and caption only: append on a new line), **Dismiss**. Slides result renders as a preview list with **Use all** and per-slide **Add**; Use all on a carousel that already has slides asks "Replace your 5 slides?" first. Check renders issues with a **Fix** button that applies `fix` to `field` (undoable like Use).
- Loading state per button (`spin`), errors via `toast`. Hidden for viewers.

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Verify in the app**: run each action against the dev backend (AI key configured in Settings → AI); typed text is unchanged until Use is pressed; Undo restores; Use all on existing slides asks first; `read_network_requests` shows `POST /ai/social-content` with the brief in the body.
- [ ] **Step 3: Commit** `git commit -m "Content: AI suggestions rail"`

---

### Task 9: Send to Studio

**Files:**
- Modify: `frontend/studio/engine.js` — `createDesign` :938 accepts `tpl: string | { cover, middle?, end? }`, building page i from `pageTemplates(slides, tpl)[i]`, `d.tpl` stays the cover key; editor header (`openEditor` :3386) shows a "Content" chip linking to `#/content/:contentId` when `d.contentId`; on first open with `d.fillNotice` show the notice modal and delete `fillNotice`; `openSchedule` :5175 pre-fills `cap`, `pf` and `link` from the linked content when the post has no caption yet.
- Modify: `frontend/studio/content-ui.js` — send modal.
- Modify: brand template save path so `role` set in the picker is stored on the template's layers (templates are saved through `/social/brands/:id/templates`).

**Interfaces:**
- Consumes: Tasks 1, 2, 7.
- Send modal: single post → one template picker; carousel → three pickers **Cover / Middle / End** (Middle and End start on Cover's value); ratio `seg` (brand default); preview of cover, one middle and end at small scale with text filled (render via `fillPage` on cloned layers). Built-in live templates (`TPL[k].live`) are excluded. Last pick per brand remembered in `brand().contentTpl`.
- Brand template with no `hook`/`title` role on any text layer: the modal shows "Which text is the hook / body / CTA?" listing `textLayers(...)` with a role select each; saved on the template before sending.
- On Send: if `c.designId` exists and `!designGone(c, S.designs)` confirm "Send again? This creates a new design." Then `createDesign({ name: c.title, tpl, ratio, slides: n, source: 'Content', mutate: (d) => { const r = fillDesign(d, c); d.contentId = c.id; d.fillNotice = [...r.unplaced, ...overflowList] } })`, where `overflowList` = layers for which `overflows(layer, measure)` is true (measure with a canvas 2D context, font from the layer), each `{ slide, layerId, field }`. Set `c.designId = d.id`, `c.status = 'In design'`, `saveContent(c)`, go to `#/editor/:id`.
- Notice: "2 pieces of text had no place in this template" list with Copy buttons; overflow rows "Slide 3 title is longer than its box" with Select (selects that layer on that page).

- [ ] **Step 1: Write a failing test** in `content-fill.test.js` for the `createDesign` contract through a pure helper `buildPages(n, tpl, TPL, w, h) -> layers[][]` exported from `content-fill.js` (engine's `createDesign` calls it): `buildPages(3, { cover: 'quote', end: 'launch' }, TPL, 1080, 1350)` returns three pages whose layer names equal those of `quote, quote, launch`.
- [ ] **Step 2: Run** `cd frontend && npx vitest run studio/content-fill.test.js` — FAIL; implement `buildPages`; run — PASS.
- [ ] **Step 3: Implement** the modal, editor chip, notice and schedule pre-fill.
- [ ] **Step 4: Verify in the app**: send a 5-slide carousel with Cover = Bold quote, Middle = Big number, End = Product launch → editor opens with 5 pages in that order, texts placed, notice lists any overflow, Select highlights the layer; Content chip goes back; card now in "In design"; Schedule post on that design shows the content's caption and networks. Send a single post into a Figma-imported brand template with no roles → role picker appears; second send doesn't ask again. Existing Studio tiles and "Design it" still create designs as before. Screenshot editor + notice.
- [ ] **Step 5: Run** `cd frontend && npx vitest run && cd ../backend && npm test` — all PASS.
- [ ] **Step 6: Commit** `git commit -m "Content: send to Studio with cover/middle/end templates and fill notice"`
