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
