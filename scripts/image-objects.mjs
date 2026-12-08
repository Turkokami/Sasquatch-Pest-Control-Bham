#!/usr/bin/env node
/**
 * image-objects.mjs — declares every company photograph a page shows as a
 * licensed ImageObject in that page's JSON-LD graph. Runs on dist/ after
 * `astro build`, before the sitemap and AI files are written.
 *
 * WHY. Search Console's Image Metadata report fell from about 205 valid items
 * to 2 after the September launch. The Nov 7 licensing fix was correct but
 * reached only the pages that pass an `image` prop to the layout — the home
 * page and /about/. Every other page showed photographs the graph never
 * declared: /gallery/ alone renders 268 of them. Wiring each route's photos
 * through the layout prop was blocked because that prop also feeds og:image,
 * and the 560px gallery files are under Facebook's 600px floor for a large
 * share card. Doing it here, from the built HTML, separates the two concerns
 * completely: og:image is untouched, and the graph declares exactly the
 * photographs a reader can see — no more, no fewer, and never one that is
 * not on the page.
 *
 * WHAT GETS DECLARED. Only images inside <main>, and only from the folders of
 * photographs this company took (PHOTO_DIRS, PHOTO_FILES). Award badges,
 * press marks and partner logos are NOT in those folders and never get a
 * license claim — the same rule as imageLicense() in src/lib/schema.ts.
 *
 * An image the graph already declares (the #primaryimage node) is skipped,
 * so no photograph is described twice.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const SITE = 'https://www.sasquatchpestcontrol.com';

/* Every photograph under /img/ is the owner's own work (confirmed by the
   owner, 8 Dec 2026), including the pest-library macros and the scene
   photographs. The only exclusions are third-party marks — the same list as
   NOT_OURS in src/lib/schema.ts — and the logo, which already has its node. */
const NOT_OURS = ['/img/awards/', '/img/press/', '/img/partners/', '/img/network/', '/img/_r/'];
const isOurPhoto = (src) =>
  /^\/img\/.+\.jpe?g$/i.test(src) && !NOT_OURS.some((d) => src.startsWith(d)) && !/logo/i.test(src);

const decode = (s) =>
  s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#x27;/g, "'").replace(/&lt;/g, '<')
   .replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`, 'i'));
  return m ? decode(m[1]) : undefined;
};

const walk = (dir, out = []) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.html')) out.push(p);
  }
  return out;
};

const LD = /(<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/i;
let pagesTouched = 0, declared = 0;

for (const file of walk(dist)) {
  let html = fs.readFileSync(file, 'utf8');
  const ld = html.match(LD);
  const main = html.match(/<main[\s\S]*?<\/main>/i);
  if (!ld || !main) continue;

  let graph;
  try { graph = JSON.parse(ld[2]); } catch { continue; }
  const nodes = graph['@graph'];
  if (!Array.isArray(nodes)) continue;

  const business = nodes.find((n) => [].concat(n['@type'] ?? []).includes('LocalBusiness'));
  /* The page's own node is the one anchored at #webpage. Its type varies —
     WebPage, CollectionPage, Article, BlogPosting — so match on the anchor,
     not the type; matching on type missed every Article-typed page. */
  const page = nodes.find((n) => typeof n['@id'] === 'string' && n['@id'].endsWith('#webpage'));
  if (!business || !page?.url) continue;

  const already = new Set(nodes.filter((n) => n['@type'] === 'ImageObject').map((n) => n.contentUrl ?? n.url));
  const year = new Date().getFullYear();
  const added = [];
  const seen = new Set();

  for (const [tag] of main[0].matchAll(/<img\b[^>]*>/gi)) {
    const src = attr(tag, 'src');
    if (!src || !isOurPhoto(src)) continue;
    const abs = `${SITE}${src}`;
    if (already.has(abs) || seen.has(abs)) continue;
    seen.add(abs);
    const slug = path.basename(src).replace(/\.jpe?g$/i, '');
    const width = Number(attr(tag, 'width')) || undefined;
    const height = Number(attr(tag, 'height')) || undefined;
    const caption = attr(tag, 'alt');
    added.push({
      '@type': 'ImageObject',
      '@id': `${page.url}#image-${slug}`,
      url: abs,
      contentUrl: abs,
      ...(caption ? { caption, name: caption } : {}),
      ...(width ? { width } : {}),
      ...(height ? { height } : {}),
      /* Inline Organization rather than an @id reference to the LocalBusiness
         node: Search Console flagged the reference form as "Invalid object
         type for field creator" on the Texas property. */
      creator: { '@type': 'Organization', name: 'Sasquatch Pest Control', url: `${SITE}/` },
      creditText: 'Sasquatch Pest Control',
      copyrightNotice: `© ${year} Sasquatch Pest Control L.L.C.`,
      license: `${SITE}/image-use/`,
      acquireLicensePage: `${SITE}/image-use/`,
    });
  }
  if (!added.length) continue;

  nodes.push(...added);
  /* Point the page at what it shows, so the photographs are part of the
     page's own description rather than loose nodes in the graph. */
  const refs = [].concat(page.image ?? []).concat(added.map((n) => ({ '@id': n['@id'] })));
  page.image = refs;

  const json = JSON.stringify(graph).replace(/</g, '\\u003c');
  html = html.replace(LD, (_, a, __, c) => `${a}${json}${c}`);
  fs.writeFileSync(file, html);
  pagesTouched++;
  declared += added.length;
}

console.log(`image objects: ${declared} photographs declared with license fields across ${pagesTouched} pages`);
