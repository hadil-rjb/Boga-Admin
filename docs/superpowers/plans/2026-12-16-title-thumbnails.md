# Thumbnails from titles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** paste video titles in Studio and get two editable, on-brand thumbnails for each.

**Architecture:** layouts are brand templates (category "Thumbnails") whose layers carry roles. A pure module builds a page
from layout + title + background URL, so any change is a rebuild. One new endpoint turns titles into scene prompts; pictures
go through the existing `POST /ai/images`. A window in the Studio engine draws the flow.

**Tech Stack:** NestJS, class-validator, plain JS Studio modules, Vitest. No new dependency.

**Spec:** docs/superpowers/specs/2026-12-16-title-thumbnails-design.md

## Global Constraints
- 10 titles at most per run; 2 options per title; at most 3 image requests at once (the API refuses a 5th).
- All option A jobs run before any option B job.
- Title: 3 lines at most, then shrink, never under 70% of the layout's size.
- Layout: ratio `1280x720`, category `Thumbnails`. Roles: `title` (text), `thumb-bg`, `thumb-box`.
- Pictures are made with `styled: false`; the default model is `modelsFor(ready, false, saved).cur` (free ones come first).
- Viewers can't open the flow (`canEdit()`); the endpoint is admin + editor.
- Titles are user text: always through `esc()`, inputs have `dir="auto"`.

## Review Focus
- Only 3 images left for 5 titles → three titles get option A, the others say why and offer Retry (Task 2, queue test).
- The window is closed or the brand switched mid-run → results stay with the brand they were made for (Task 4).
- A pasted list with bullets, numbers, blank lines and duplicates → clean titles; a leading "2026" stays (Task 2).
- A layout without a background picture or title → setup names what is missing and can't be saved (Task 3).
- A title or presenter changed while its background is being made → the picture lands on the new version (Task 2).

## Files
- Create `backend/src/ai/thumbnail-scenes.ts` + `.test.ts`: prompt and parser, pure.
- Modify `backend/src/ai/dto/ai.dto.ts`, `ai.service.ts`, `ai.controller.ts`.
- Create `frontend/studio/thumbnails.js` + `.test.js`: titles, roles, page building, fitting, queue. Pure.
- Create `frontend/studio/thumbnails-ui.js` + `.test.js`: the window.
- Modify `frontend/studio/ai-image.js` (expose `make`, `ready`), `home.js` + `home.test.js` (the tile), `engine.js`
  (install, expose `zipStore`), `frontend/styles/studio.css`, `README.md`.

---

### Task 1: Scenes from titles (API)

**Interfaces — Produces:** `POST /ai/thumbnail-scenes` `{ titles: string[], avoid?: string[] }` →
`{ scenes: [string, string][], model }`, same order as `titles`.
`buildScenesPrompt(titles: string[], avoid?: string[]): { system: string; user: string; maxTokens: number }`;
`parseScenes(text: string, n: number): [string, string][]`.

- [ ] **Step 1: Write failing tests** in `thumbnail-scenes.test.ts`:
```ts
const one = (i: number) => `[T${i}_A]A wide scene of silver bars on dark steel, number ${i}.[/T${i}_A]\n[T${i}_B]A silver mine at dusk with warm lamps, number ${i}.[/T${i}_B]`;
it("keeps the order of the titles", () => expect(parseScenes(one(2) + one(1), 2)[0][0]).toContain("number 1"));
it("refuses an answer with a missing scene", () => expect(() => parseScenes(one(1), 2)).toThrow(BadGatewayException));
it("sets the rules", () => {
  const { system, user } = buildScenesPrompt(["هل عادت الفضة؟"], ["silver bars"]);
  for (const x of ["English", "No real people", "No text", "No logos", "right side"]) expect(system).toContain(x);
  expect(user).toContain("1. هل عادت الفضة؟"); expect(user).toContain("silver bars");
});
```
- [ ] **Step 2:** `cd backend && npx vitest run src/ai/thumbnail-scenes.test.ts` → FAIL, module not found.
- [ ] **Step 3: Implement.** Blocks `[T1_A]…[/T1_A]`; its own regex, because `parseBlocks` takes no digits. Each scene is
  1 to 2 English sentences, clipped to 600 characters. The system prompt asks for: cinematic 16:9 financial-news
  background; one concrete subject from the title on the left and centre; the right side calm, because the presenter
  stands there; A and B use different subjects and light. It contains the literal rules `No real people`, `No text`, `No logos`.
- [ ] **Step 4: Wire it.** `ThumbnailScenesDto`: `titles` 1–10 strings of 3–160 characters, `avoid` optional, 20 at most of
  600. Service `thumbnailScenes(d, actor)` follows `socialContent` (throttle, `complete`, feature `"Thumbnails"`).
  Controller: `@Roles("admin", "editor") @Post("thumbnail-scenes") @HttpCode(200)`.
- [ ] **Step 5:** `npx vitest run && npx tsc --noEmit` → PASS.
- [ ] **Step 6: Commit** `Thumbnails: two background scenes for each video title`.

### Task 2: The thumbnail model (pure)

**Interfaces — Produces** (`thumbnails.js`):
- `parseTitles(text) → { titles: string[], extra: number }` (`extra`: titles past 10)
- `detectRoles(layers, [w, h]) → { title, bg, box }` (layer ids or null)
- `withRoles(layers, { title, bg, box }) → layers`; `missing(layers) → string[]`, from `'title'`, `'background picture'`
- `presenterName(layers, titleId) → string`
- `fitTitle(layers, measure, [w, h]) → { layers, ok }`, where `measure(layer)` is the text's height in px
- `buildThumb(layout, { title, url }, measure, [w, h]) → { page: { bg, layers }, ok }`; `url` null keeps the layout's picture
- `createRun({ titles, presenter, scenes, makePicture, onChange }) → run`, with
  `run.items: [{ id, title, presenter, pick: 0|1, options: [{ state: 'wait'|'busy'|'done'|'error', url, error }] }]`,
  `run.start()`, `run.retry(id, i)`, `run.setPicture(id, i, url)`, `run.set(id, { title?, presenter?, pick? })`.
  `scenes(titles, avoid)` and `makePicture(prompt)` (→ `{ url }`) are async.

- [ ] **Step 1: Write failing tests** for titles, roles and fitting:
```js
expect(parseTitles('1. هل عادت الفضة؟\n\n• Gold\nGold\n2026 outlook').titles).toEqual(['هل عادت الفضة؟', 'Gold', '2026 outlook']);
expect(parseTitles(Array.from({ length: 12 }, (_, i) => 'Title ' + i).join('\n'))).toMatchObject({ extra: 2 });
// L: picture 1280×720 'bg', glass 'box' (y 120, h 300, bbl 12), text 'tag' "Hani Abuagla", text 't' (y 220, h 120, size 40, lh 1.5), photo 'man'
expect(detectRoles(L, [1280, 720])).toEqual({ title: 't', bg: 'bg', box: 'box' });
expect(presenterName(L, 't')).toBe('Hani Abuagla');
expect(missing(L.filter((l) => l.id !== 'bg'))).toEqual(['background picture']);
// 3 lines of 60 px: the text is 60 taller, so is the box
expect(fitTitle(R, () => 180, [1280, 720])).toMatchObject({ ok: true });      // box h 360, size 40
expect(fitTitle(R, (l) => (l.size > 32 ? 240 : 144), [1280, 720]).ok).toBe(true); // size shrinks to 32 or less, never under 28
expect(fitTitle(R, () => 400, [1280, 720]).ok).toBe(false);                    // size 28
```
  Also assert: `buildThumb` never changes the layout passed in; only `bg`, `box` and `t` differ from it; the background is
  `url(<url>) center/cover no-repeat` at 0, 0, 1280 × 720.
- [ ] **Step 2: Write failing tests** for the run, with fake async functions:
  - 5 titles → the first 5 `makePicture` calls are all option A; never more than 3 at once.
  - the 4th call onward rejects with `'You reached the limit'` → 3 items have a done option A; the others have state
    `error` with that message; after `retry`, only that option changes.
  - `set(id, { title })` while busy → the picture still lands on that item.
  - `scenes` rejects → every option is `error`; `retry` asks for that title's scenes again.
  - `retry` on a done option passes its old scene in `avoid`.
  - `pick` moves to B only when A failed and B finished first, and never after the person picked.
- [ ] **Step 3:** `cd frontend && npx vitest run studio/thumbnails.test.js` → FAIL.
- [ ] **Step 4: Implement.** Choices the tests leave open:
  - list markers removed: `•`, `-`, `*`, and 1–2 digits followed by `.` or `)` and a space; duplicates dropped.
  - background: the lowest layer holding a picture (`pictureOf`) that covers 90% of the page. Title: the text layer with the
    most characters. Box: the smallest layer around the title with `bbl` or a visible fill that doesn't cover the page.
  - `fitTitle` uses line height = size × lh. The title's top stays. When the title sits in an auto layout frame (`al`), the
    box is left alone, because the engine's `syncTree` sizes it. `ok` is false too when the box would pass the page's edge.
- [ ] **Step 5:** the same command → PASS. **Step 6: Commit** `Thumbnails: titles, layouts, text fitting and the queue`.

### Task 3: The tile and the one-time setup

**Interfaces — Consumes:** Task 2. **Produces:** `installThumbnails(ctx)` in `thumbnails-ui.js`; `ACT.thumbs`;
`layoutsOf(brand) → templates` (category `Thumbnails`, ratio `1280x720`); `setupHTML(state, h)`, `titlesHTML(state, h)`.

- [ ] **Step 1: Failing tests.** `home.test.js`: the starts are `['thumbs', 'crTemplates', 'crUpload', 'ftNew', 'figma']`.
  `thumbnails-ui.test.js`: `layoutsOf` ignores other categories and sizes; `setupHTML` shows "No background picture found"
  and a disabled Save for a layout without one; an empty list shows `data-act="figma"`; `titlesHTML` escapes
  `<img onerror>` in a title; both contain one labelled control per choice.
- [ ] **Step 2:** `npx vitest run studio/home.test.js studio/thumbnails-ui.test.js` → FAIL.
- [ ] **Step 3: Implement the tile:** `['thumbs', 'Thumbnails', 'From your video titles', 'image', 'Paste titles, get two thumbnails for each']`.
- [ ] **Step 4: Implement setup.** It lists designs and templates of size `1280x720` with their preview. Choosing one fills the
  presenter name and shows three selects (Title, Background, Text box) set by `detectRoles`. Save calls `persist.flush()`,
  then `tplApi(b, '', { method: 'POST', body: { id, name, category: 'Thumbnails', ratio, bg, layers } })` with
  `withRoles` layers through `reIdPage`, and adds the result to `b.templates`, as "Save as template" does (`engine.js:2357`).
  A link "Layouts" in the titles step reopens setup.
- [ ] **Step 5: Implement the titles step.** One textarea; under it one row per title with a presenter segment. The last presenter
  chosen is the default for new rows. The button reads "Create 2 thumbnails" or "Create 8 thumbnails", with the images left
  this hour and the model select next to it. Over 10 titles: "Only the first 10 are used."
- [ ] **Step 6: Install in `engine.js`** after `RT.aiImage`; change `installAiImage`'s return to `{ agent, make, ready }`.
  Styles in `studio.css`, prefix `th-`, existing tokens only.
- [ ] **Step 7:** `npx vitest run && npm run check:css` → PASS. **Step 8: Commit** `Thumbnails: the Studio tile, layouts and titles`.

### Task 4: Choose, change, save, download

**Interfaces — Consumes:** `createRun`, `buildThumb`, `RT.aiImage.make`, `RT.renderPage`, `RT.toBlob`, `createDesign`.
**Produces:** `resultsHTML(run, h)`; `saveName(title) → string`; `fileNames(titles) → string[]`.

- [ ] **Step 1: Failing tests:** an option that failed shows its error and Retry; a title that doesn't fit shows "Shorten the
  title"; Save counts only titles whose picked option is done; `fileNames(['A/B', 'A:B'])` → `['A B.png', 'A B 2.png']`;
  Arabic letters stay in file names.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3: Implement results.** One row per title: editable title, presenter segment, options A and B as large previews
  (`thumb()`) in a radio group, and for each option New background and Upload. The waiting option shows the layout with a
  shimmer. Pages are built by `buildThumb` with the engine's `textHeight`, then `syncTree`. Upload: `readImage(file, 2400)`,
  then `POST /media/assets`.
- [ ] **Step 4: Implement the state per brand:** `runs = new Map(brandId → run)`, so closing keeps the work and another
  brand has its own. **Start over** asks first when something isn't saved.
- [ ] **Step 5: Implement Save:** `createDesign({ name, ratio: '1280x720', source: 'Template', mutate })`, which sets the built page
  and `fromTpl`; `save()` once; toast "3 thumbnails saved to Designs". Saving again updates nothing and adds only new or changed ones.
- [ ] **Step 6: Implement Download:** PNG at scale 1 (1280 × 720); several in one ZIP. Expose `zipStore` and `download` on `RT`.
- [ ] **Step 7:** `npx vitest run && npx tsc --noEmit` → PASS. **Step 8: Commit** `Thumbnails: choose, change, save and download`.

### Task 5: Check it in the browser

- [ ] **Step 1:** start `api-content` and `web-content` (`.claude/launch.json`, a separate test database) and a local stub image provider.
  No paid or real image call.
- [ ] **Step 2:** make three 1280 × 720 layouts with a glass box, tag, title and photo. Run 4 Arabic titles, one of them 3 lines.
- [ ] **Step 3:** check: the box follows the title, a presenter change keeps the background, one failed image retries, Save opens as an
  editable design, the PNG matches the preview (blur included), keyboard only, 375 px wide, light and dark.
- [ ] **Step 4:** add a Thumbnails row to `README.md`; run both test suites. **Step 5: Commit** `Thumbnails: README`.
- [ ] **Step 6:** with the person: import the real XTB frames (Hani, Milad, Both) and make one real title.
