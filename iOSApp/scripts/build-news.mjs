// Turns the News posts in Web/index.html into news.json for the iPhone app.
//
//   node iOSApp/scripts/build-news.mjs [http://127.0.0.1:8796]
//
// The posts are static markup in the page (no feed exists), so this loads the
// page in a headless browser and reads each <article class="news-post"> into
// plain blocks with light markdown (**bold**, *em*, `code`, [link](url)).
// Writes Web/news.json (served by the site, so the app picks up new posts after
// a deploy) and iOSApp/SpireVault/Resources/news.json (the copy the app ships).
import { chromium } from "../../node_modules/playwright/index.mjs";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const BASE = process.argv[2] || "http://127.0.0.1:8796";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 402, height: 874 }, deviceScaleFactor: 2 });
await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded", timeout: 120000 });
await page.waitForSelector("article.news-post", { state: "attached", timeout: 120000 });
const posts = await page.evaluate(() => {
  const md = (node) => {
    let out = "";
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) { out += child.textContent.replace(/\s+/g, " "); continue; }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const tag = child.tagName.toLowerCase();
      const inner = md(child);
      if (tag === "strong" || tag === "b") out += inner.trim() ? `**${inner.trim()}**` : inner;
      else if (tag === "em" || tag === "i") out += inner.trim() ? `*${inner.trim()}*` : inner;
      else if (tag === "code" || tag === "kbd") out += "`" + child.textContent.trim() + "`";
      else if (tag === "a") {
        const href = child.getAttribute("href") || "";
        out += href ? `[${inner.trim()}](${href.startsWith("/") ? "https://app.spirevault.app" + href : href})` : inner;
      } else if (tag === "br") out += "\n";
      else if (tag !== "button" && tag !== "form" && tag !== "svg") out += inner;
    }
    return out;
  };
  const clean = (s) => s.replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim();
  return [...document.querySelectorAll("article.news-post")].map((article) => {
    const id = article.dataset.newsId;
    const blocks = [];
    const body = article.querySelector(".news-post-body") || article;
    const walk = (root) => {
      for (const el of root.children) {
        const tag = el.tagName.toLowerCase();
        const cls = el.classList;
        if (el.closest("form") || tag === "form" || tag === "figure" || tag === "header" || tag === "footer" || tag === "button") continue;
        if (cls.contains("news-post-head") || cls.contains("news-post-foot") || cls.contains("news-post-tags")) continue;
        if (tag === "p") {
          if (el.querySelector("button")) { const t = clean(md(el)); if (t) blocks.push({ type: "p", text: t }); continue; }
          const type = cls.contains("news-lede") ? "lede" : cls.contains("news-post-signoff") ? "signoff" : "p";
          const t = clean(md(el)); if (t) blocks.push({ type, text: t });
        } else if (tag === "h4") blocks.push({ type: "h", text: clean(el.textContent) });
        else if (tag === "ul" || tag === "ol") {
          const items = [...el.children].filter((li) => li.tagName === "LI").map((li) => clean(md(li))).filter(Boolean);
          if (items.length) blocks.push({ type: "list", ordered: tag === "ol", roadmap: cls.contains("news-roadmap"), items });
        } else if (cls.contains("news-feature-block")) {
          const title = clean((el.querySelector("h5")?.textContent || "").replace(/^Replaced\s*/, ""));
          const text = [...el.children].filter((c) => c.tagName !== "H5").map((c) => clean(md(c))).filter(Boolean).join("\n\n");
          blocks.push({ type: "feature", title, text, replaced: cls.contains("news-post-replaced") });
        } else if (tag === "div" || tag === "section") walk(el);
      }
    };
    walk(body);
    const img = article.querySelector("figure img, picture img");
    const phone = article.querySelector("picture source");
    const pickSrc = (raw) => (raw || "").split(",").map((s) => s.trim().split(" ")[0]).filter(Boolean).pop() || "";
    const banner = img ? {
      src: new URL(pickSrc(phone?.getAttribute("srcset")) || img.getAttribute("src"), location.origin).pathname.replace(/^\//, ""),
      width: Number(img.getAttribute("width")) || 0, height: Number(img.getAttribute("height")) || 0,
      alt: img.getAttribute("alt") || "",
    } : null;
    const links = [...article.querySelectorAll(".news-post-foot a, .news-post-actions a, a.action-link")]
      .map((a) => ({ text: clean(a.textContent).replace(/\s*→$/, ""), href: (a.getAttribute("href") || "").startsWith("/") ? "https://app.spirevault.app" + a.getAttribute("href") : a.getAttribute("href") }))
      .filter((l) => l.href && !l.href.startsWith("#"));
    return {
      id,
      eyebrow: article.dataset.newsEyebrow || clean(article.querySelector(".news-post-eyebrow")?.textContent || ""),
      title: clean(article.querySelector("h3")?.textContent || ""),
      readTime: clean(article.querySelector(".news-post-byline, .news-post-meta")?.textContent || "").replace(/^Corey\s*·\s*/, ""),
      tags: (article.dataset.newsTags || "").split(",").map((t) => t.trim()).filter(Boolean),
      banner, blocks, links,
    };
  });
});
await browser.close();
const json = JSON.stringify({ version: 1, latest: posts[0]?.id || "", posts }, null, 1);
writeFileSync(join(REPO, "Web", "news.json"), json + "\n");
writeFileSync(join(REPO, "iOSApp", "SpireVault", "Resources", "news.json"), json);
console.log(`${posts.length} posts, newest ${posts[0]?.id}, ${posts.reduce((n, p) => n + p.blocks.length, 0)} blocks`);
