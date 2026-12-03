/** News topics that fit a brand (port of TOPIC_SETS / suggestTopics in frontend/studio/engine.js; keep the two in step) */
const TOPIC_SETS: [RegExp, { en: string[]; ar: string[] }][] = [
  [/crypto|bitcoin|blockchain|web3|token/i, { en: ["bitcoin", "ethereum", "crypto", "stablecoin", "crypto etf"], ar: ["بيتكوين", "إيثريوم", "العملات المشفرة"] }],
  [/fintech|trad|forex|\bfx\b|broker|cfd|invest|financ|bank|wealth|market|bourse|capital|asset|fund|stock/i, { en: ["gold", "silver", "oil", "forex", "dollar", "fed", "inflation", "stocks", "bitcoin"], ar: ["الذهب", "الفضة", "النفط", "الدولار", "الفيدرالي", "التضخم", "الأسهم", "بيتكوين"] }],
  [/real estate|property|propert|immobil|housing/i, { en: ["real estate", "housing", "mortgage", "interest rates"], ar: ["العقارات", "الرهن العقاري", "أسعار الفائدة"] }],
  [/tech|software|saas|\bai\b|digital|design|agency|startup/i, { en: ["ai", "software", "startups", "apple", "google"], ar: ["الذكاء الاصطناعي", "التكنولوجيا", "الشركات الناشئة"] }],
];

/** Topics suggested from what the brand does (name, industry, about, tagline): the first set that matches, else [] */
export function suggestTopics(b: any, lang: "en" | "ar"): string[] {
  const txt = [b?.name, b?.industry, b?.about, b?.tagline].filter((v) => typeof v === "string" && v).join(" ");
  const hit = TOPIC_SETS.find(([re]) => re.test(txt));
  return hit ? [...hit[1][lang === "ar" ? "ar" : "en"]] : [];
}

/** The brand's own news topics in a language, or the suggested ones when it has none */
export function topicsFor(b: any, lang: "en" | "ar"): string[] {
  const own = b?.newsTopics?.[lang];
  const list: string[] = Array.isArray(own) ? own.filter((t: unknown): t is string => typeof t === "string" && !!t.trim()) : [];
  return list.length ? list : suggestTopics(b, lang);
}
