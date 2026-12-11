import express from "express";
import Parser from "rss-parser";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

dotenv.config();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const parser = new Parser({
  timeout: 15000,
  headers: { "User-Agent": "ResanehNama/1.0 (+RSS reader)" }
});

app.use(express.json({ limit: "100kb" }));
app.use(express.static(path.join(__dirname, "public")));

const PORT = Number(process.env.PORT || 3000);
const XAI_API_KEY = process.env.XAI_API_KEY || "";
const GROK_MODEL = process.env.GROK_MODEL || "grok-3-mini";
const NEWS_TTL_MS = 30 * 60 * 1000;
const PODCAST_TTL_MS = 60 * 60 * 1000;

const NEWS_FEEDS = [
  ["BBC", "https://feeds.bbci.co.uk/news/world/rss.xml"],
  ["DW", "https://rss.dw.com/rdf/rss-en-world"],
  ["France 24", "https://www.france24.com/en/rss"],
  ["Euronews", "https://www.euronews.com/rss?level=theme&name=news"],
  ["The Guardian", "https://www.theguardian.com/world/rss"],
  ["The Independent", "https://www.independent.co.uk/news/world/rss"],
  ["VOA فارسی", "https://news.google.com/rss/search?q=site%3Avoanews.com%2Fpersian+when%3A2d&hl=fa&gl=US&ceid=US:fa"],
  ["NPR", "https://feeds.npr.org/1004/rss.xml"],
  ["Al Jazeera", "https://www.aljazeera.com/xml/rss/all.xml"],
  ["Sky News", "https://feeds.skynews.com/feeds/rss/world.xml"],
  ["New York Times", "https://rss.nytimes.com/services/xml/rss/nyt/World.xml"],
  ["NHK World", "https://www3.nhk.or.jp/rss/news/cat6.xml"],
  ["Reuters", "https://news.google.com/rss/search?q=site%3Areuters.com+when%3A2d&hl=en-US&gl=US&ceid=US:en"],
  ["Associated Press", "https://news.google.com/rss/search?q=site%3Aapnews.com+when%3A2d&hl=en-US&gl=US&ceid=US:en"],
  ["CNN", "https://news.google.com/rss/search?q=site%3Acnn.com+when%3A2d&hl=en-US&gl=US&ceid=US:en"]
];
const PODCAST_RSS = process.env.PODCAST_RSS ||
  "https://anchor.fm/s/10399ced4/podcast/rss";

let newsCache = { at: 0, data: null, pending: null };
let podcastCache = { at: 0, data: null, pending: null };

function cleanText(value = "") {
  return String(value).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}
function stripCodeFence(value = "") {
  return String(value).replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
}
function parseJsonFromModel(content) {
  const cleaned = stripCodeFence(content);
  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");
  if (start < 0 || end <= start) throw new Error("پاسخ مدل قالب JSON معتبر نداشت.");
  return JSON.parse(cleaned.slice(start, end + 1));
}
function categoryFor(item) {
  const s = `${item.title || ""} ${item.contentSnippet || ""}`.toLowerCase();
  if (/war|military|attack|iran|israel|ukraine|russia|conflict/.test(s)) return "سیاست و امنیت";
  if (/econom|market|business|trade|inflation|bank/.test(s)) return "اقتصاد";
  if (/climate|weather|energy|environment/.test(s)) return "محیط زیست";
  if (/technology|ai |artificial intelligence|science|space/.test(s)) return "علم و فناوری";
  return "جهان";
}
async function fetchFeed([source, url]) {
  try {
    const feed = await parser.parseURL(url);
    return (feed.items || []).map(item => ({
      title: cleanText(item.title),
      description: cleanText(item.contentSnippet || item.summary || item.content || ""),
      source,
      publishedAt: item.isoDate || item.pubDate || null,
      url: item.link || "",
      category: categoryFor(item)
    })).filter(x => x.title && x.url);
  } catch (error) {
    console.warn(`RSS source failed (${source}): ${error.message}`);
    return [];
  }
}
async function translateWithGrok(items) {
  if (!XAI_API_KEY) {
    console.warn("XAI_API_KEY is not set; serving original-language headlines without translation.");
    return items.slice(0, 20).map(original => ({
      id: `${original.source}-${original.url}`,
      titleFa: original.title,
      titleOriginal: original.title,
      summaryFa: original.description || "برای مطالعه جزئیات، خبر را در منبع اصلی باز کنید.",
      source: original.source,
      category: original.category,
      publishedAt: original.publishedAt,
      url: original.url,
      untranslated: true
    }));
  }
  const compact = items.slice(0, 60).map((x, i) => ({
    id: i, title: x.title, description: x.description.slice(0, 700),
    source: x.source, publishedAt: x.publishedAt, url: x.url, category: x.category
  }));
  const response = await fetch("https://api.x.ai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${XAI_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: GROK_MODEL,
      temperature: 0.2,
      messages: [
        {
          role: "system",
          content: "You are a careful Persian-language international news editor. Use only facts in the supplied RSS items. Do not invent details, dates, quotes, or claims. Return only valid JSON array."
        },
        {
          role: "user",
          content: `از میان خبرهای ورودی، ۲۰ خبر مهم و متمایز را انتخاب کن. خروجی فقط آرایه JSON باشد و هر عضو دقیقاً این فیلدها را داشته باشد: id (عدد ورودی)، titleFa (عنوان فارسی روان)، summaryFa (خلاصه دقیق فارسی در ۲ تا ۳ جمله کوتاه)، categoryFa (دسته‌بندی فارسی کوتاه). خبر تکراری را حذف کن. اگر کمتر از ۲۰ خبر معتبر وجود داشت، همان تعداد را برگردان. لینک و منبع را تغییر نده. ورودی:\n${JSON.stringify(compact)}`
        }
      ]
    })
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = body?.error?.message || `Grok API error (${response.status})`;
    throw new Error(message);
  }
  const content = body?.choices?.[0]?.message?.content;
  if (!content) throw new Error("پاسخ خالی از Grok دریافت شد.");
  const translated = parseJsonFromModel(content);
  return translated.map(t => {
    const original = compact.find(x => x.id === Number(t.id));
    if (!original) return null;
    return {
      id: `${original.source}-${original.url}`,
      titleFa: cleanText(t.titleFa || original.title),
      titleOriginal: original.title,
      summaryFa: cleanText(t.summaryFa || original.description || "خلاصه‌ای در دسترس نیست."),
      source: original.source,
      category: cleanText(t.categoryFa || original.category),
      publishedAt: original.publishedAt,
      url: original.url
    };
  }).filter(Boolean).slice(0, 20);
}
async function refreshNews() {
  const feeds = await Promise.all(NEWS_FEEDS.map(fetchFeed));
  const seen = new Set();
  const cutoff = Date.now() - 5 * 24 * 60 * 60 * 1000;
  const items = feeds.flat().filter(item => {
    const key = item.url.split("?")[0];
    if (seen.has(key)) return false;
    seen.add(key);
    const date = Date.parse(item.publishedAt || "");
    return !Number.isFinite(date) || date >= cutoff;
  }).sort((a, b) => Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0));
  if (!items.length) throw new Error("در حال حاضر از منابع خبری پاسخی دریافت نشد.");
  const news = await translateWithGrok(items);
  return { updatedAt: new Date().toISOString(), news };
}
async function getNews(force = false) {
  if (!force && newsCache.data && Date.now() - newsCache.at < NEWS_TTL_MS) return newsCache.data;
  if (newsCache.pending) return newsCache.pending;
  newsCache.pending = refreshNews().then(data => {
    newsCache = { at: Date.now(), data, pending: null };
    return data;
  }).catch(error => {
    newsCache.pending = null;
    throw error;
  });
  return newsCache.pending;
}
async function refreshPodcast() {
  const feed = await parser.parseURL(PODCAST_RSS);
  const episodes = (feed.items || []).slice(0, 30).map((item, index) => {
    const enclosure = item.enclosure || {};
    const audioUrl = enclosure.url || item.enclosureUrl || "";
    return {
      id: item.guid || item.link || String(index),
      title: cleanText(item.title || `قسمت ${index + 1}`),
      description: cleanText(item.contentSnippet || item.summary || "").slice(0, 900),
      publishedAt: item.isoDate || item.pubDate || null,
      duration: cleanText(item.itunes?.duration || ""),
      audioUrl,
      pageUrl: item.link || ""
    };
  }).filter(x => x.audioUrl);
  return { updatedAt: new Date().toISOString(), episodes };
}
async function getPodcast(force = false) {
  if (!force && podcastCache.data && Date.now() - podcastCache.at < PODCAST_TTL_MS) return podcastCache.data;
  if (podcastCache.pending) return podcastCache.pending;
  podcastCache.pending = refreshPodcast().then(data => {
    podcastCache = { at: Date.now(), data, pending: null };
    return data;
  }).catch(error => {
    podcastCache.pending = null;
    throw error;
  });
  return podcastCache.pending;
}

app.get("/health", (_req, res) => res.json({ ok: true, service: "resaneh-nama-api" }));
app.get("/api/news", async (req, res) => {
  try {
    const data = await getNews(req.query.refresh === "1");
    res.json(data);
  } catch (error) {
    res.status(502).json({ error: error.message || "دریافت خبرها ناموفق بود." });
  }
});
app.get("/api/podcast", async (req, res) => {
  try {
    const data = await getPodcast(req.query.refresh === "1");
    res.json(data);
  } catch (error) {
    res.status(502).json({ error: error.message || "دریافت پادکست ناموفق بود." });
  }
});
// سازگاری با نسخه قبلی فایل HTML
app.post("/_api/world-news", async (req, res) => {
  try { res.json(await getNews(Boolean(req.body?.refresh))); }
  catch (error) { res.status(502).json({ error: error.message }); }
});
app.post("/_api/podcast-feed", async (_req, res) => {
  try { res.json(await getPodcast()); }
  catch (error) { res.status(502).json({ error: error.message }); }
});

app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/") || req.path.startsWith("/_api/")) return next();
  res.sendFile(path.join(__dirname, "public", "index.html"));
});
app.listen(PORT, () => console.log(`ResanehNama API listening on ${PORT}`));