import sharp from "sharp";
import { fetchImage } from "./image";

const cache = new Map<string, string>();
/** The blog's latest covers, small, to show a model the look to follow. An unreadable one is skipped. Not the article's own. */
export async function coverRefs(rows: { img?: string; slug?: string }[], except: string | undefined, n = 3, load: typeof fetchImage = fetchImage): Promise<string[]> {
  const out: string[] = [], seen = new Set<string>();
  for (const r of rows) {
    if (out.length >= n) break;
    if (!r.img || seen.has(r.img) || (except && r.slug === except)) continue;
    seen.add(r.img);
    let b = cache.get(r.img);
    if (!b) {
      const raw = (await load(r.img))?.bytes;
      const jpg = raw && (await sharp(raw, { failOn: "none" }).resize({ width: 768, withoutEnlargement: true }).flatten({ background: "#000" }).jpeg({ quality: 80 }).toBuffer().catch(() => null));
      if (!jpg) continue;
      b = jpg.toString("base64");
      if (cache.size > 12) cache.clear();
      cache.set(r.img, b);
    }
    out.push(b);
  }
  return out;
}
