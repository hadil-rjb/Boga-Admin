# Thumbnails from titles

Approved in chat on 2026-12-16.

**Why:** XTB needs a YouTube thumbnail for every video title. The layout never changes; only the title, presenter and
background do. Rebuilding each one in Figma is repeated work. Success: paste titles, choose, download.

## What the person does
1. Studio → Start from → **Thumbnails**.
2. **First time only:** choose the 1280 × 720 designs that are the layouts (Hani, Milad, Both) and check the presenter's
   name. Nothing there yet: **Import from Figma**.
3. Paste titles, one per line. Choose a presenter for each. **Create 2 thumbnails** per title.
4. Choose option A or B per title. New background, upload a background, change the title or the presenter.
5. **Save** the chosen ones to Designs, or **Download PNG** (a ZIP when there are several).

## Rules
- The title is a real Arabic text layer, never drawn by AI. It keeps its size up to 3 lines, then shrinks, to 70% at
  least. The frosted box grows or shrinks with it. Still too long: the row says "Shorten the title".
- Photos, logo, name tag and blue line come from the layout, untouched.
- Backgrounds: AI turns each title into two different scenes. No real people, no text, no logos. For politicians, upload.
- Changing the title or presenter keeps the background.
- Only chosen options are saved, each named by its title and editable like any design.

## Limits
- The image limit is 20 per person per hour, so a run takes **10 titles at most**. Every title gets option A before any
  gets option B, so a low allowance still covers every title.
- A paid image model is never chosen by itself when a free one is set up.
- Work in progress lives in the browser tab: closing the window keeps it, reloading the page drops it.

## Not included
Automatic photo cut-outs, publishing the thumbnail to YouTube, filling titles from Content, other sizes.

## Approaches
1. **Layouts as brand templates, filled by the app (picked):** the brand look is exact, the text is always right, and
   templates, image models and export exist already.
2. The Studio Agent designs each thumbnail: flexible, but slower, costs more, and layouts would drift.
3. An image model draws the whole thumbnail: fastest to build, but it misspells Arabic and changes the presenters' faces.

## My calls
- A layout is a normal brand template in the category "Thumbnails", named after its presenter. No new database fields.
- The app finds the title, background and box in a layout by itself; setup shows the result and lets the person correct it.
