# Send to Studio: a design about its content, with a visual

Asked for on 2026-12-17, from a Christmas post that came out as text on a dark background.

**Why it happened:** the inspiration pictures never reached the Agent; the layout style was drawn at random and said "no
illustration"; the title and idea weren't in the brief; nobody asked what the visual should be.

## Now
- **Visual**, in the Send to Studio window: *AI picture* (first when an image model is set up), *Shapes*, or *Words only*.
- **Generate visuals** makes two pictures before the design starts, from the title, headline, message and idea. They follow the
  inspiration pictures and the brand (`POST /ai/scenes` with `inspo`). The one chosen is on the canvas when the Agent starts; it
  keeps it and composes around it. *Two more* asks for other subjects.
- Without a choice, the Agent makes the picture itself, with a brief about this very topic.
- The Agent gets the title, the idea and the inspiration pictures. The layout style is drawn among those that suit the visual;
  a chart only when the content has figures.

## My calls
- Pictures made and not chosen stay in the media library, like other AI images.
- On a carousel the chosen picture is for slide 1.
- An agent message may hold 8,000 characters (it was 4,000): a long carousel brief was cut.

## Elements without a background, on the brand's own (same day, after first use)
Asked for: the visual as separate elements, not a whole picture, on the brand's background.
- **Element** is the first kind of visual: an object made by AI, cut out, on one of the brand's own backgrounds (Auto or chosen).
  Up to three can be kept; each is its own layer. *Full picture* is the scene made before.
- Image models don't give transparent pictures, the free ones least of all. The object is drawn on a plain backdrop in a colour
  it doesn't have (grey; green, blue or pink for silver, white or glass), then the server takes the backdrop away
  (`ai/cutout.ts`): soft shadows, gaps and holes too, with clean edges. No new dependency, no extra service.
- If the model drew a scene anyway, a free one is asked once more; a paid one isn't. It counts as one image.
- The same option is in the editor ("No background" in the AI image prompt) and in the Agent's image tool (`cutout`).
- Not possible this way: smoke, glow, liquids and see-through objects. The scene writer is told to avoid them.

## No window any more: Design in Studio (same day)
Asked for: remove the Send to Studio step; go straight to Studio, the post designed automatically, on brand. This replaces the
window described above (its visual picker, pictures made beforehand, background strip and style note are gone).
- The button is now **Design in Studio**. One click opens a new design and the Agent designs it.
- Chosen by itself (`autoDesign`): the size (9:16 for a story or a reel, else the brand's usual one, else 4:5); the visual (an
  element without a background when an image model is set up, else drawn shapes); one page per slide that has words.
- The brand: the Agent starts with one of the brand's own backgrounds that fits the message, other than the last ones used.
- The Agent's chat shows one line; the whole brief goes to the model only.
- "Design it again?" is still asked when the content has a design, since a new one is made.
- Without an AI key nothing can design the post: the template window opens instead and says so.
- `POST /ai/scenes` keeps `element` and `inspo`, which Studio no longer calls.

## Remove background (same day)
Asked for after a tree came out on its own dark backdrop and the Agent hid it in a tilted panel. (Cause: the API that was running
had been started before `cutout` existed, so it ignored it. The studio now says so instead of placing the picture.)
- **Remove background** on any picture: the toolbar over the selection, the Design panel, and the Agent's
  `remove_image_background`. One Undo step. Not counted in the image limit.
- The object stays where it was, at its size, also when the picture is turned, mirrored or cropped by its frame. The border,
  round corners and colours over the picture go. A crop made by hand, a tile or a mask keeps its frame.
- A drop shadow on such a picture follows the object, not its box.
- The object is found by macOS's Vision on a Mac (about 1 s, nothing to download). BiRefNet lite (MIT) elsewhere: on an 8 GB M1 it took
  48 s and swapped, so it is only the second choice.
- "No background" when making a picture uses it too, when the plain-backdrop way fails: no second drawing.
- The Agent is told never to hide a backdrop in a panel.
