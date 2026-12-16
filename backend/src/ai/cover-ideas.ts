const clip = (s: unknown, n: number) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

export function parseBlocks(t: string) {
  const o: Record<string, string> = {};
  for (const m of t.matchAll(/\[([A-Z_]+)\]([\s\S]*?)\[\/\1\]/g)) o[m[1]] = m[2].trim();
  return o;
}

export type CoverArticle = { title: string; cat?: string; meta?: string; sub?: string; t?: string[]; heads?: string[]; text?: string };
/** Icons the cover design can draw (the same names as frontend/lib/cover-icons.ts) */
export const COVER_ICONS = ["shield", "lock", "chart", "trend-up", "trend-down", "users", "user", "card", "wallet", "coins", "bank", "globe", "building", "phone", "laptop", "search", "target", "rocket", "bulb", "brain", "bot", "sparkles", "pen", "palette", "layers", "layout", "code", "megaphone", "message", "share", "video", "calendar", "clock", "check", "alert", "scale", "file", "star", "handshake", "link"];
/** Brand logos the cover design can draw: id → name (the same as frontend/lib/cover-logos.ts) */
export const COVER_LOGOS: Record<string, string> = { gpt: "GPT (OpenAI)", claude: "Claude", gemini: "Gemini", anthropic: "Anthropic", copilot: "Copilot", grok: "Grok", mistral: "Mistral", deepseek: "DeepSeek", perplexity: "Perplexity", meta: "Meta", midjourney: "Midjourney", google: "Google", microsoft: "Microsoft", adobe: "Adobe", figma: "Figma", nvidia: "NVIDIA", visa: "Visa", mastercard: "Mastercard", americanexpress: "American Express", stripe: "Stripe", paypal: "PayPal", apple: "Apple", applepay: "Apple Pay", googlepay: "Google Pay", wise: "Wise", revolut: "Revolut", klarna: "Klarna", square: "Square", coinbase: "Coinbase", binance: "Binance", bitcoin: "Bitcoin", ethereum: "Ethereum", solana: "Solana", tether: "Tether", ripple: "Ripple", tradingview: "TradingView", instagram: "Instagram", tiktok: "TikTok", facebook: "Facebook", youtube: "YouTube", x: "X", telegram: "Telegram", whatsapp: "WhatsApp", framer: "Framer", notion: "Notion", shopify: "Shopify", android: "Android", appstore: "App Store", github: "GitHub", hubspot: "HubSpot", samsung: "Samsung", wordpress: "WordPress", webflow: "Webflow", googleads: "Google Ads", googleanalytics: "Google Analytics", rockstargames: "Rockstar Games", playstation: "PlayStation", accenture: "Accenture" };
export const MAX_LOGOS = 4;
export type CoverLayout = "left" | "top" | "split" | "statement";
export type CoverSpec = { visual: string; setting: string; composition: string; ratio: string; alt: string; headline: string; sub: string; big: string; layout: CoverLayout; logos: string[]; logoStyle: "hero" | "badge"; icons: string[] };

/** The answer of coverPrompt, checked: an unknown logo or icon is dropped, a layout that can't work is corrected. Null: no usable picture */
export function parseCover(text: string, ratio: string): CoverSpec | null {
  const b = parseBlocks(text), visual = clip(b.VISUAL, 900); if (visual.length < 30) return null;
  const list = (v?: string) => [...new Set((v ?? "").toLowerCase().split(/[,\s]+/).filter(Boolean))];
  const headline = clip(b.HEADLINE, 40).replace(/[.\s]+$/, ""), sub = clip(b.SUB, 60), big = clip(b.BIG, 8), layout = (b.LAYOUT ?? "").toLowerCase().trim(), logos = list(b.LOGOS).filter(i => Object.hasOwn(COVER_LOGOS, i)).slice(0, MAX_LOGOS);
  return {
    visual, setting: clip(b.SETTING, 600), composition: clip(b.COMPOSITION, 600), ratio, alt: clip(b.ALT, 140), headline, sub,
    big: ` ${headline} ${sub} `.toLowerCase().split(/[^\p{L}\p{N}]+/u).includes(big.toLowerCase()) ? "" : big, // the same word twice on a cover looks like a mistake
    layout: logos.length > 1 ? "top" : layout === "split" && headline.split(" ").length !== 2 ? "left" : (["left", "top", "split", "statement"].includes(layout) ? layout : "left") as CoverLayout,
    logos, logoStyle: /badge/i.test(b.LOGO_STYLE ?? "") ? "badge" : "hero", icons: list(b.ICONS).filter(i => COVER_ICONS.includes(i)).slice(0, 3),
  };
}

export const LAYOUT_WORDS: Record<CoverLayout, string> = { left: "left side (the app moves the picture to the right)", top: "top, centred above the subject", split: "both sides, one word left and one word right of the subject", statement: "lower left, the small line above the title" };
/** Words for the places of 1 to 4 logos in a row */
export const PLACES = [[], ["centre"], ["left", "right"], ["left", "centre", "right"], ["far left", "left", "right", "far right"]];
/**
 * The whole cover in words: what the person reads and edits, and what the app follows (frontend/lib/cover-prompt.ts reads
 * it back). The picture is drawn from the first three parts; the words and logos are drawn by the app.
 */
export function formatCover(c: CoverSpec) {
  const part = (h: string, t: string) => `${h}\n${t}`;
  return [
    part("VISUAL", c.visual), part("BACKGROUND AND LIGHT", c.setting || "Near-black background, red light."), part("COMPOSITION", c.composition || "The subject is central and whole, with dark empty space around it."),
    part("TEXT", c.headline || c.sub || c.big ? [`Title: ${c.headline || "none"}`, `Small line: ${c.sub || "none"}`, `Big word behind: ${c.big || "none"}`, `Position: ${LAYOUT_WORDS[c.layout]}`].join("\n") : "none"),
    part("LOGOS", c.logos.length ? [...c.logos.map((id, i) => `${COVER_LOGOS[id]}: ${PLACES[c.logos.length][i]}`), `Style: ${c.logoStyle === "badge" ? "small glass badges" : "large 3D"}`, `Height: ${c.logoStyle === "badge" ? "bottom" : "middle, on the podium"}`, "Size: medium", "Colors: brand colors"].join("\n") : "none"),
    ...(c.icons.length ? [part("ICONS", c.icons.join(", "))] : []), part("FORMAT", c.ratio),
  ].join("\n\n");
}
