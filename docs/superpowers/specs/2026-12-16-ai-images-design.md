# AI images: one generator for Blog Admin and Social Media

Approved in chat on 2026-12-16.

**Why:** the team should make post images and article covers without leaving the admin, on brand, from one setup.

## What exists
Blog Admin generates one cover at a time with FLUX.1-schnell through Hugging Face. The token is AES-256-GCM encrypted
in `AiSettings.hfKey`; the browser only gets `hasKey` and `last4`.

## Design
- **Settings → AI images** in both workspaces, on the same stored settings: two providers, FLUX Schnell (default,
  Hugging Face) and OpenAI (premium, paid). Save (verified first), test, replace, remove, model. Saved tokens and the
  blog cover style carry over.
- **One generator window** (a React component) for both: prompt (prefilled), shape, provider, 1 / 2 / 4 variations,
  brand look on/off, large preview, thumbnails filled in as each finishes, regenerate all or one, download, use.
- **Blog:** opens from the article's cover; the pick becomes the cover. **Studio:** opens from Uploads; the pick is added
  as an image layer, or as the page background. Brand colours and the design's shape are the defaults.
- **Rules:** admins manage keys; admins and editors generate; viewers and links can't. FLUX is preselected whenever it
  is set up. 20 images per person per hour, each variation counts. One failed variation keeps the others. Unused images
  are not stored: they live in the browser until the person leaves the article or design.

## Approaches
1. **Extend the existing integration (picked):** one key store, one limit, one error mapping.
2. A separate image module: cleaner on paper, but two Hugging Face tokens and two settings pages.
3. Server job queue with a saved gallery: survives a reload, but needs storage, clean-up and polling nobody asked for.

## My calls
- One request = one image; the window sends N requests in parallel. Progressive results and partial failure follow.
- The OpenAI model list comes from the saved key; default `gpt-image-2.5-sunburst`. Quality is `medium`.
- Keys never travel to the browser, never appear in errors, and a provider 401 is never forwarded as 401.
- Downloads are PNG, which every network and editor opens.

## Added later the same day: Google Gemini
A third provider on the same setup (`ai/gemini-image.ts`). It uses Google's Interactions API with `store: false`, because
Google otherwise keeps prompts and images. Default model `gemini-nano-banana-3`, 1K size, nearest supported shape, then
cropped. The key is checked by listing models; its format is not checked, since Google has several.

## Added later: a free provider
Cloudflare Workers AI, FLUX.1-schnell (`ai/cloudflare-image.ts`): 10,000 neurons a day free, no watermark, prompts not
kept. Passed over: Pollinations (logo, one image per 45 s, public images), Hugging Face (no free credits any more). It
makes 1024 px squares, cropped to the shape. It needs an Account ID next to the token; both are checked together.

## Added later: covers that look like ours and speak about the article
- The cover style is learned from the published covers the first time the generator opens (`POST /ai/cover-style/ensure`);
  a failure is shown with a retry. The answer limit was 700 tokens, which recent Claude models always exceeded.
- The cover prompt picks one concrete object from the article's own world; the style guide decides the look only.
- The look and colour names open the final prompt (fast models weigh the beginning). Cloudflare: 8 steps, wide-shot hint.
- Gemini also receives up to three published covers as visual references (`ai/cover-refs.ts`).

## Added later: cover ideas, and text drawn in our style
- `POST /ai/cover-ideas`: three ideas from the whole article (hero object, why, prompt, words, layout). One is picked, then edited.
- The text is drawn on a canvas, never asked of the image model (`frontend/lib/cover-design.ts`): always sharp and spelled
  right, editable without a new image. Layouts from the published covers: left, top, both sides, statement; a huge dark-red
  word behind the subject; icons optional, off by default. "Image only" leaves the picture alone.
- Cloudflare's square is widened by continuing its dark background (`widen` in `ai/hf.ts`): nothing is cut, 1600 × 900.

## Added later: real brand logos, and a stage drawn by the app
- The ideas first decide what kind of article it is; when brands are the subject, their logos are. The AI names ids from a fixed
  list (`COVER_LOGOS`, 58 brands, files in `frontend/public/cover-logos`); it never draws a logo. Others are uploaded by hand.
- Two styles: large 3D logos (hero) or glass badges. Dragged on the preview, or moved with the arrow keys. Four at most.
- `lib/cover-stage.ts` draws the logos' stage on a canvas in three variants: no image model, no quota. Shown at once for logo ideas.
- Cloudflare back to 4 steps: 8 halved the daily allowance for little gain. Its daily-limit answer is recognised by its text too.

## Changed later: one click for article covers
The generator window had become a settings panel. For articles it is gone: **Generate cover** under "Cover prompt (AI)" makes three
finished covers (`components/CoverMaker.tsx`), one per idea, each with its own title and logos; one is chosen. Left to change,
on the result only: text on or off, the title's words, dragging a logo. A prompt written by hand is used instead of the ideas.
Never a paid model by itself when a free one is set up. With no free image left, covers get a background drawn by the app.
The window (`ImageGen.tsx`) stays for the Studio.

## Changed later: "Generate prompt", then "Generate image"
The prompt is the whole cover in words, under headings: VISUAL, BACKGROUND AND LIGHT, COMPOSITION, TEXT, LOGOS, FORMAT. The AI writes
it (`POST /ai/cover-prompt`, `formatCover`), the person edits it, the app reads it back (`frontend/lib/cover-prompt.ts`): words and
logos change at once, the picture with the next image. "Generate another prompt" sends the earlier ones, so the idea changes.
Two images per click; when large 3D logos are the subject, one of them is the stage drawn by the app.

The prompt is saved in the article at each generation (only that field; other edits wait for Save). A new article keeps it until its first save.

## Changed later: images on the canvas of the Studio, as in Figma, and for the Agent
- The generator window is gone. A prompt beside the selection (`studio/ai-image.js`): *Make image* fills a shape or the page's background,
  *Edit image* changes a picture (Gemini and OpenAI only). x1 / x2 / x4, model picker, brand style on by default, one Undo per image.
- Brand style: `brandLook` turns the design system's imagery and summary into directions (no fonts, logos, footers), `brandColors` its colours.
- Agent: `generate_image` (layer, background or new; edit). Free model by default; a paid one only when the user asks. Four per request.
