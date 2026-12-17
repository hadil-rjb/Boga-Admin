# Layouts: one design, many contents

Approved in chat on 2026-12-16. Extends [thumbnails from titles](2026-12-16-title-thumbnails-design.md).

**Why:** every brand repeats designs (quotes, news, market updates, events, stories, thumbnails). Only some words and one
picture change. Success: set a layout up once, paste the content, choose, save, for any brand and any size.

## What the person does
1. **Make a layout, once.** "Use as layout" on a design, a template or in the editor. Studio suggests what changes; the person
   ticks, names and corrects it. Everything not ticked stays as designed.
2. **Fill it.** Studio → Start from → **Layouts**: choose a layout, then type in a table or paste from Excel or Google Sheets.
   One row makes one design. Columns: the layout's fields, then Version when it has several.
3. **Choose and save.** As in Thumbnails: edit any field, A or B when AI makes the picture, one result otherwise. Save to
   Designs or download PNG.

## Rules
- **Fields:** text (8 at most) or picture (4 at most). A picture is *Made by AI*, *Uploaded for each design*, or *Not a field*.
  One AI picture at most per layout. A layout needs at least one field.
- **Text in a box** (a card, a frosted panel): the box grows and shrinks, and what is under the text in that box moves with it.
  **Text on its own** keeps the lines it was designed with. Both shrink to 70% at least, then say "Shorten the …".
- **An empty cell hides that text.** A row with no text at all is skipped.
- **Pictures** fill the place they had, with its corners and mask. Only one that covered the page covers it again.
- **Versions** (Hani / Milad, blue / dark, English / Arabic) are the template's versions. A field is matched by its name; setup
  says when a version lacks one. A version may have its own size.
- **Pasting:** columns go to fields in order, or by name when the first row holds the field names.
- **Sizes:** any. A layout keeps its own; nothing is converted to 1280 × 720 any more.
- **Limits:** 10 rows when AI makes the picture (20 images an hour), else 30.
- **Thumbnail layouts already made keep working:** they show as one layout, "Thumbnails", with each presenter as a version.
- A layout without an AI picture never calls an AI.

## Not included
Carousels (next), videos and live-data templates, AI writing the words, filling from the Content calendar, several sizes from
one row.

## Approaches
1. **Extend the Thumbnails engine (picked):** exact designs, no AI needed for text, most of it exists and is tested.
2. The Studio Agent adapts each design: flexible, but slower, paid per design, and layouts drift.
3. One tool per type (quotes, news…): simple each, but every new idea needs new code.

## My calls
- A layout is a brand template whose layers are marked, so it also stays usable as a normal template. No new collection.
- "Layouts" replaces the "Thumbnails" tile; the work of the two is one window.
- AI backgrounds are told the brand's industry, the picture's shape and which side must stay calm, in place of today's fixed
  "financial news, presenter on the right".

## Decided while building
- A layout needs at least one text: a row is a line of text, and AI needs words to illustrate.
- A one-line text first widens into the free room beside it, then shrinks.
- Arabic words in a layout designed in English turn right, in the brand's Arabic font.
- A version may have fields of its own; each gets a column.
- A template with edits not yet saved in the template editor can't be changed as a layout until they are saved or discarded.
- Saved designs stand alone: they carry no marks and no component links.

## Changed on 2026-12-16, after first use: select designs, no setup step
Asked for: fewer steps; select many designs, layouts detected by themselves. Also removed from "Start from": the Template and
Import from Figma cards (the Templates tab and the Import menu have them).
- **Select → Find layouts → fill the table.** Marking by hand is gone; the pencil corrects what was found.
- Designs of one size whose texts, pictures and shapes stand at the same places are one layout. What differs between them is a
  field; what never differs stays. Another look (presenter, light or dark, Arabic, colours) is a version.
- A picture that follows a name tag, or comes back with other words, is part of the look; one that changes with the words is a field.
- A design that fits a layout already there isn't added twice; a new look of it becomes a version.
- One design alone also makes a layout, with the usual suggestion. Layouts found this way can be removed.
- Filling follows real designs better: boxes made of several layers resize as one, a highlight follows the last line, and a
  subtitle and button come closer under a shorter title. Pictures and footers stay.

## Detection improved on 2026-12-17, from the brand's own designs
- What stands in front decides (texts first, then pictures and shapes). Background pictures don't: each colour has its own.
- Versions of one design, or designs of one name ("Q&A 1 · White"), stay together unless they clearly differ.
- A layout takes the name most of its designs share, a version the rest of it ("White"), else its colour or language.
- Slightly different colour codes are the same colour. Main titles are paired wherever they stand.
- A background or photo is a field only when it changes with the words in one colour. Icons, textures and small print never are.
- Fields are named by their place: Intro, Subtitle, Body, Label, Button.

## Presenters, and what doesn't count (2026-12-17)
- Designs are compared as the eye sees them: a glass box of seven layers is one block, a logo of twelve shapes too. One more
  person in the picture doesn't make another layout.
- Logos, web addresses, small print and backgrounds don't count: a brand puts them on everything. Positions must be close, and a
  shared name alone isn't enough.
- A short name tag that goes with a person's photo names the version, even when each import gave the same photo a new address.
- A wide layout is called Thumbnail or Landscape; a sentence is never used as a layout's name.

## Make layouts from the selection (2026-12-17)
- **Make layouts** is next to Make versions when designs are selected. The Layouts window only lists layouts; "Find more layouts"
  is gone, and its "Select designs" button starts a selection in Studio.
- The versions' column is named by what tells them apart: Presenter, Label, Color, Language, else Version. With presenters, the
  select changes the photo and the name tag together, so the tag is never typed.
- If the designs are in layouts Studio made before and it now finds better ones, it asks before replacing them. Versions of the
  replaced layouts are kept in the new ones. If nothing would change, it just opens the layout.

## Backgrounds that look like the brand and tell the title; copy an image (2026-12-17)
- The scene writer gets the layout's own backgrounds (one per version, three at most, 768 px), the brand's look and colours. New
  scenes belong to the same series; their style, in one line, goes into every image prompt. If the text model can't look at
  pictures, the words alone are used.
- It first names the story of each title (topic, place, what happens), then builds a scene like an editorial cover: one main
  subject, two or three supporting ones. Clichés and nameless skylines are out.
- The subject goes where nothing covers the page (`freeSpots`, in thirds), instead of only "keep one side calm".
- **Copy image** on each design, and on right click with Download PNG: the whole design at full size, in the clipboard.
