#!/usr/bin/env node
/**
 * redirects.mjs — generates the migration map from data, so the 39 → 23
 * service consolidation and the redirect table can never drift apart.
 *
 *   node scripts/redirects.mjs            # print the table and run all checks
 *   node scripts/redirects.mjs --json     # write redirects.json for vercel.json
 *
 * Keystone Part 12: "Blog permalink migration 404s — /blog/x moved to /x;
 * old paths 404 in GSC. 301 each old path to its migrated post."
 * Part 18 J: "verify every redirect resolves to a live 200 (source 301s → 200;
 * target already 200)" — no chains, ever.
 *
 * THE MAP HAS TWO HALVES.
 *   1. Service and category URLs, generated here from the legacy[] arrays in
 *      services.ts plus RETIRED_TO_EXCLUSION and RETIRED_TO_LIBRARY. Generated
 *      rather than listed so a service consolidation cannot silently orphan a
 *      URL — the enumeration lives in exactly one place.
 *   2. Geo, blog and page URLs, listed in src/data/legacy-urls.json, which was
 *      populated on 31 Aug 2026 from the live WordPress sitemap index.
 *
 * FIVE CHECKS RUN ON EVERY INVOCATION.
 *   - no self-loops, no duplicate sources, no chains
 *   - every URL in the live inventory is either mapped or recorded as an
 *     unchanged path (the coverage check — this is what gates cutover)
 *   - every target resolves to a page that exists in dist/, when dist/ is built
 *   - no rule shadows a page we actually built
 *   - the URL GoHighLevel sends a submitted lead form to is on our origin,
 *     is built, and is not shadowed (added 15 Dec 2026 — see business.ts)
 *   - rules covering paths absent from today's sitemap are reported, not hidden
 *
 * Any of the first three failing exits non-zero.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dir, '..');

/* Read the TS data files without a compile step — they are plain enough to
   parse for the fields we need. Keeping this dependency-free means the map
   can be regenerated in a sandbox with no npm install. */
const src = fs.readFileSync(path.join(root, 'src/data/services.ts'), 'utf8');

const rows = [];
const re = /slug:\s*'([^']+)',\s*name:\s*'([^']*)'[\s\S]*?category:\s*'([^']+)',\s*confirmed:\s*(true|false),\s*legacy:\s*\[([^\]]*)\]/g;
let m;
while ((m = re.exec(src))) {
  const [, slug, name, category, confirmed, legacyRaw] = m;
  const legacy = [...legacyRaw.matchAll(/'([^']+)'/g)].map((x) => x[1]);
  rows.push({ slug, name, category, confirmed: confirmed === 'true', legacy });
}

const redirects = [];
for (const r of rows) {
  if (!r.confirmed) continue; // unconfirmed services neither build nor redirect
  for (const old of r.legacy) {
    redirects.push({ from: `/${old}/`, to: `/services/${r.slug}/`, code: 301 });
  }
}

/* Retired services (owner decision 30 Aug 2026): bird work and nuisance
   wildlife, bats and squirrels included, are out of scope. Their legacy URLs
   301 to the exclusion spoke rather than 404ing. Read from services.ts so the
   list cannot drift from the record there. */
const retired = (src.match(/RETIRED_TO_EXCLUSION = \[([^\]]*)\]/) || [, ''])[1];
for (const old of [...retired.matchAll(/'([^']+)'/g)].map((x) => x[1])) {
  redirects.push({ from: `/${old}/`, to: '/services/exclusion-and-repairs/', code: 301 });
}

/* Pests with no spoke of their own (see RETIRED_TO_LIBRARY in services.ts).
   These 301 to the pest library rather than 404ing or being pointed at a
   service line that does not exist. */
const lib = (src.match(/RETIRED_TO_LIBRARY = \[([^\]]*)\]/) || [, ''])[1];
for (const old of [...lib.matchAll(/'([^']+)'/g)].map((x) => x[1])) {
  redirects.push({ from: `/${old}/`, to: '/pest-library/', code: 301 });
}

/* Category hubs — the four /x-bellingham/ pages become real category hubs. */
const cats = {
  'rodents-birds-bellingham': 'rodents-birds',
  'stinging-flying-insects-bellingham': 'stinging-flying',
  'household-bugs-bellingham': 'household',
  'termites-structural-bellingham': 'structural',
};
/* AN ANCHOR, NOT A QUERY PARAMETER. These four read
   `/services/?category=${cat}` and that parameter was inert: this is a static
   site, nothing reads it at build time or in the browser, so all four legacy
   hubs dropped the reader at the top of the whole service list. The social
   bot reported exactly that symptom for /household-bugs-bellingham/ on 14 Oct
   2026 — a post promising household bug information landing on everything.

   /services/#household works with no JavaScript, because the category
   sections now carry their key as an id. */
for (const [old, cat] of Object.entries(cats)) {
  redirects.push({ from: `/${old}/`, to: `/services/#${cat}`, code: 301 });
}

/* SUPERSEDED BLOG POSTS, read from their own frontmatter.
   -------------------------------------------------------------------------
   Until Nov 2026 these built as pages carrying noindex AND a canonical to a
   different page. Google's Search Console sweep found 53 of them under
   "Excluded by noindex", and the two hints contradict each other: noindex
   says drop this, a cross-page canonical says credit that one. Worse, some
   legacy URLs redirected INTO a noindexed page, so the equity stopped dead.

   A 301 says the single thing both were reaching for. The source of truth is
   the post's own `supersededBy`, the same field blog/[post].astro filters on,
   so a page and its rule cannot disagree — add the field and the post stops
   building and starts redirecting in the same commit. */
const blogDir = path.join(root, 'src/content/blog');
for (const file of fs.readdirSync(blogDir).filter((f) => f.endsWith('.md'))) {
  const md = fs.readFileSync(path.join(blogDir, file), 'utf8');
  /* Both quote styles: three of the 56 use double quotes, and a
     single-quote-only pattern silently skipped them — which showed up as
     three legacy URLs pointing at pages that no longer build. Matching the
     frontmatter loosely here is safer than assuming it is uniform. */
  const to = (md.match(/^supersededBy:\s*['"]([^'"]+)['"]/m) || [])[1];
  if (!to) continue;
  redirects.push({ from: `/blog/${file.replace(/\.md$/, '')}/`, to, code: 301 });
}

/* Known one-offs found in the audit. */
redirects.push(
  { from: '/pest-control-services/', to: '/services/', code: 301 },
  { from: '/service-areas/', to: '/locations/', code: 301 },
  { from: '/whatcom-county-pest-control/', to: '/locations/whatcom-county/', code: 301 },
  { from: '/skagit-county-pest-control/', to: '/locations/skagit-county/', code: 301 },
  { from: '/pest-control-bellingham-wa/', to: '/locations/bellingham/', code: 301 },
  /* P0 from the audit: /lynden-wa/ returns 200 as a non-canonical duplicate
     and is internally linked from the services hub. */
  { from: '/lynden-wa/', to: '/locations/lynden/', code: 301 },
  /* P0: /blaine-wa-pest-control/ 404s today while every sibling city uses
     that pattern; /blaine-wa/ is the live canonical. Both retire. */
  { from: '/blaine-wa/', to: '/locations/blaine/', code: 301 },
  { from: '/blaine-wa-pest-control/', to: '/locations/blaine/', code: 301 },
  { from: '/guarantee/', to: '/our-guarantee/', code: 301 },
  /* The old Yoast sitemap index. Google has crawled /sitemap_index.xml for
     years and it 404s on the new site; the post-launch audit flagged it on
     27 Sep 2026. Pointing it at the real sitemap index keeps that crawl path
     alive instead of teaching Googlebot that a known-good URL is now gone. */
  { from: '/sitemap_index.xml', to: '/sitemap.xml', code: 301 },

  /* 404s Google is still crawling — Search Console sweep, 7 Nov 2026. Each
     one had equity pointing at it and was dead-ending. */
  { from: '/lady-bug-control/', to: '/services/stink-bug-control/', code: 301 },
  { from: '/service-areas/ferndale-wa/', to: '/locations/ferndale/', code: 301 },
  { from: '/service-areas/mt-vernon-wa/', to: '/locations/mount-vernon/', code: 301 },
  { from: '/pest-control-sudden-valley-wa/', to: '/locations/sudden-valley/', code: 301 },
  /* Person pages that never existed on this site. The Person nodes live on
     /about/, which is where their @ids were repointed in Sep. */
  { from: '/kristofer-elling/', to: '/about/', code: 301 },
  { from: '/profile/travis-hansen/', to: '/about/', code: 301 },
);

/* PATH COLLISION — deliberate, not a redirect.
   Legacy /locations/ is the brand-network page (HQ + the Houston TX franchise).
   The new taxonomy claims /locations/ for the geo hub, which is the stronger
   use of that path. So the legacy CONTENT moves to /network/ and /locations/
   becomes a live 200 serving the geo hub.

   A 301 here would create /service-areas/ → /locations/ → /network/, which is
   a chain — the exact defect this script exists to catch. Anyone with the old
   /locations/ URL lands on the geo hub, which links to /network/. */


/* ---- the geo + blog + page half of the map ------------------------------
   legacy-urls.json holds a flat { legacy-slug: target } object, populated in
   Phase 0 from the live sitemap index. It deliberately does NOT list service
   URLs: those come from the legacy[] arrays in services.ts above, so the
   39 → 23 consolidation and this table cannot drift apart.

   Sources whose path is UNCHANGED between the old site and the new one live
   under `unchanged` rather than `map`. They need no rule; they are recorded
   so the inventory reconciles to completion rather than to approximately. */
const legacyFile = path.join(root, 'src/data/legacy-urls.json');
let legacyCount = 0;
let unchanged = [];
let liveInventory = [];
if (fs.existsSync(legacyFile)) {
  const legacy = JSON.parse(fs.readFileSync(legacyFile, 'utf8'));
  for (const [from, to] of Object.entries(legacy.map ?? {})) {
    redirects.push({ from: `/${from}/`, to, code: 301 });
    legacyCount++;
  }
  unchanged = legacy.unchanged ?? [];
  liveInventory = legacy.live ?? [];
}

/* ---- collapse chains through a superseded post -------------------------
   A legacy URL mapped to /blog/<slug>/ before that post was superseded now
   points at a rule rather than a page: old → /blog/x/ → /services/y/. The
   chain check below would reject the map, and rightly — Google follows a
   chain but discounts it, and the Nov 2026 Search Console sweep named this
   exact case ("Point it straight at the guide").

   Rather than hand-editing legacy-urls.json every time a post is retired,
   the destination is resolved here: if a target is a superseded post, the
   rule inherits that post's final destination. One hop, always, and nobody
   has to remember. */
const supersededTargets = new Map(
  redirects
    .filter((r) => r.from.startsWith('/blog/'))
    .map((r) => [r.from, r.to]),
);
let collapsed = 0;
for (const r of redirects) {
  if (r.from.startsWith('/blog/')) continue;
  const final = supersededTargets.get(r.to);
  if (!final) continue;
  r.to = final;
  collapsed++;
}
if (collapsed) {
  console.log(`collapsed ${collapsed} chain(s) through a superseded blog post`);
}

/* ---- renamed gallery photographs (7 Dec 2026) ----
   142 gallery files kept the archive's numeric names (g26617.jpg) and told a
   crawler nothing. They were renamed from their own alt text, and the old
   URLs 301 to the new ones so the image index carries over rather than
   restarting. src/data/image-renames.json is the single source. */
const imageRenames = JSON.parse(
  fs.readFileSync(path.join(root, 'src', 'data', 'image-renames.json'), 'utf8'),
);
for (const [from, to] of Object.entries(imageRenames)) {
  redirects.push({ from, to, code: 301 });
}

/* ---- integrity checks: no chains, no duplicate sources, no self-loops ---- */
const bySource = new Map();
const targets = new Set(redirects.map((r) => r.to));
const problems = [];
for (const r of redirects) {
  if (r.from === r.to) problems.push(`self-loop: ${r.from}`);
  if (bySource.has(r.from)) problems.push(`duplicate source: ${r.from} → ${bySource.get(r.from)} and ${r.to}`);
  bySource.set(r.from, r.to);
}
for (const r of redirects) {
  if (bySource.has(r.to)) problems.push(`CHAIN: ${r.from} → ${r.to} → ${bySource.get(r.to)}`);
}

/* ---- emitting the map into the thing that actually serves it ----
   Until 2 Sep 2026 this script BUILT the map, CHECKED the map, printed the
   map — and stopped. vercel.json contained zero redirect rules. Every run
   was green, the coverage line said all 240 legacy URLs were accounted for,
   and on launch day all 240 would have returned 404, because nothing ever
   carried the map to the edge.

   That is the most expensive class of bug in this repo and it is worth
   naming: a check that verifies an artifact nobody ships. The map was
   correct. It was just inert.

   So the map is emitted here, into vercel.json, from the same in-memory
   array the integrity checks just ran against — and `--check` fails when
   the committed vercel.json has drifted from what the data files produce.
   The gate runs --check, so the two can never separate again. */
const vercelFile = path.join(root, 'vercel.json');

function vercelRedirects() {
  /* Vercel matches `source` against the path. trailingSlash:true is set, so
     sources carry the trailing slash the map already uses. permanent:true is
     a 308, which preserves the method; every rule here is a 301-equivalent
     for a GET, which is all a browser or crawler will send at these URLs. */
  return redirects.map((r) => ({ source: r.from, destination: r.to, permanent: true }));
}

if (process.argv.includes('--emit') || process.argv.includes('--check')) {
  const current = JSON.parse(fs.readFileSync(vercelFile, 'utf8'));
  const want = vercelRedirects();
  const have = current.redirects ?? [];
  const same = JSON.stringify(have) === JSON.stringify(want);

  if (process.argv.includes('--check')) {
    if (same) {
      console.log(`\x1b[32mvercel.json carries all ${want.length} redirect rules\x1b[0m`);
    } else {
      console.log(
        `\x1b[31mFAIL\x1b[0m vercel.json is out of date: it has ${have.length} rules, the data files produce ${want.length}.\n` +
        `        Run \`npm run redirects:emit\` and commit the result.\n` +
        `        This check exists because the map was validated but never shipped for the whole of Phase 0.`,
      );
      process.exit(1);
    }
  } else {
    current.redirects = want;
    fs.writeFileSync(vercelFile, JSON.stringify(current, null, 2) + '\n');
    console.log(`wrote ${want.length} redirect rules into vercel.json`);
  }
} else if (process.argv.includes('--json')) {
  fs.writeFileSync(path.join(root, 'redirects.json'), JSON.stringify(redirects, null, 2));
  console.log(`wrote redirects.json — ${redirects.length} rules`);
} else {
  console.log(`\nMigration map — ${redirects.length} rules (${rows.filter((r) => r.confirmed).length} confirmed services)\n`);
  for (const r of redirects) console.log(`  ${r.code}  ${r.from.padEnd(42)} → ${r.to}`);
}

/* ---- reconciliation against the live sitemap ----------------------------
   Counting rules and comparing totals is not a coverage check — a map can
   have the right number of rules and still miss a URL while double-covering
   another. So we check each live URL individually against the rule set.

   Cutover does not happen until this reports zero unmapped. */
if (!fs.existsSync(legacyFile)) {
  console.log(
    `\n\x1b[33mNOTE\x1b[0m src/data/legacy-urls.json not present — this is the SERVICE map only.` +
    `\n     The geo, blog and page URLs are added in Phase 0 from the live sitemap.` +
    `\n     The map is not complete, and cutover does not happen, until every` +
    `\n     live URL is either mapped or recorded as an unchanged path.\n`,
  );
} else {
  console.log(
    `\n${legacyCount} geo/blog/page redirects from legacy-urls.json` +
    `\n${redirects.length - legacyCount} service and hub redirects generated from services.ts` +
    `\n${unchanged.length} paths unchanged between the two sites (no rule needed)`,
  );

  const unchangedSet = new Set(unchanged);
  const unmapped = liveInventory.filter(
    (slug) => !unchangedSet.has(slug) && !bySource.has(`/${slug}/`),
  );
  /* Rules whose source is not in the live sitemap. These are legitimate —
     the audit found paths that 404 today, non-canonical duplicates, and
     retired services whose URLs never made the current sitemap — but they
     are worth listing rather than absorbing silently. */
  const liveSet = new Set(liveInventory);
  const extra = [...bySource.keys()]
    .map((from) => from.replace(/^\/|\/$/g, ''))
    .filter((slug) => !liveSet.has(slug));

  if (unmapped.length === 0) {
    console.log(
      `\x1b[32mcoverage: all ${liveInventory.length} live URLs accounted for\x1b[0m` +
      (extra.length
        ? `\n\x1b[2m${extra.length} rules cover paths absent from today's sitemap ` +
          `(known 404s, non-canonical duplicates, retired service slugs)\x1b[0m`
        : ''),
    );
  } else {
    console.log(
      `\x1b[31mcoverage: ${unmapped.length} of ${liveInventory.length} live URLs UNMAPPED\x1b[0m`,
    );
    for (const slug of unmapped.slice(0, 40)) console.log(`  /${slug}/`);
    if (unmapped.length > 40) console.log(`  …and ${unmapped.length - 40} more`);
    process.exitCode = 1;
  }
}

/* ---- every target must be a page that actually exists -------------------
   Keystone Part 18 J: a redirect is only done when the source 301s to a live
   200. A map can be internally consistent and still send half the old site to
   a URL nobody built. When dist/ is present we check every target against it. */
const dist = path.join(root, 'dist');
if (fs.existsSync(dist)) {
  const deadTargets = [];
  for (const r of redirects) {
    /* Strip the fragment as well as the query. A target of /services/#household
       is the page /services/ — the anchor is resolved in the browser and
       never reaches the server, so testing for a directory called
       "services/#household" reported a live page as a dead target. Same
       mistake as the file-extension one below, in the other direction. */
    const clean = r.to.split('?')[0].split('#')[0];
    /* A target with a file extension is a FILE, not a page directory.
       /sitemap.xml lives at dist/sitemap.xml, not dist/sitemap.xml/index.html,
       and resolving it the page way reported a live file as a dead target. */
    const file = clean === '/'
      ? path.join(dist, 'index.html')
      : /\.[a-z0-9]+$/i.test(clean)
        ? path.join(dist, clean.replace(/^\//, ''))
        : path.join(dist, clean.replace(/^\/|\/$/g, ''), 'index.html');
    if (!fs.existsSync(file)) deadTargets.push(`${r.from} → ${r.to}`);
  }
  if (deadTargets.length) {
    problems.push(...deadTargets.map((d) => `target does not exist: ${d}`));
  } else {
    console.log(`\x1b[32mall ${redirects.length} targets resolve to a built page\x1b[0m`);
  }

  /* ---- and no rule may shadow a page we actually built -------------------
     The mirror of the check above, and it was missing.

     A rule gets written when a legacy URL has no equivalent on the new site.
     If the new site later grows that page, the rule does not become harmless
     — it becomes a trap. The platform matches the redirect before it ever
     looks for a file, so the page 308s away from itself, and no amount of
     rebuilding fixes it.

     This is not hypothetical. /gallery/ existed on the old site, was mapped
     to /about/, and the day a real /gallery/ shipped it redirected to /about/
     and stayed invisible. Nothing failed along the way: the build was clean,
     the target resolved, the page was in the sitemap, the harness passed.
     Only fetching the URL showed it, and only because someone thought to.

     Every page added from here is checked against the map at build time. When
     this fires, the fix is to move the slug out of `map` and into `unchanged`
     in src/data/legacy-urls.json — not to delete the check. */
  const shadowed = redirects.filter((r) => {
    const clean = r.from.split('?')[0];
    const rel = clean.replace(/^\/+|\/+$/g, '');
    const file = rel === '' ? path.join(dist, 'index.html') : path.join(dist, rel, 'index.html');
    return fs.existsSync(file);
  });
  if (shadowed.length) {
    problems.push(
      ...shadowed.map(
        (r) =>
          `rule shadows a real page: ${r.from} is built, but a rule sends it to ${r.to} ` +
          `— move it from "map" to "unchanged" in src/data/legacy-urls.json`,
      ),
    );
  } else {
    console.log(`\x1b[32mno rule shadows a built page\x1b[0m`);
  }

  /* ---- the GoHighLevel form must land somewhere real ---------------------
     The handoff between the site and the CRM, which nothing checked until
     15 Dec 2026.

     GHL's form is configured to navigate the parent tab to a URL on this
     site after a visitor submits. That URL is a fact about a system this
     repo cannot see, so it is written down in business.crmForm.postSubmit
     and checked here against what the build actually produced.

     This is the one redirect on the site that carries a customer who has
     just handed over their phone number, and it is the one that was broken
     for three months — /thank-you/ was a mapped legacy URL, so every
     submission 308'd to /contact/ and landed on a blank form. The shadow
     check above would have caught it the moment the page shipped; what was
     missing is that nothing knew the form pointed there at all.

     Three assertions, because there are three ways to break it:
       1. the URL is on our own origin, spelled exactly like SITE — a missing
          www costs every submitter an extra hop, which is what it did
       2. the path is a page that exists in dist/
       3. no redirect rule shadows that path

     When this fires, do NOT delete the check. Either the page needs
     restoring, or the slug belongs in "unchanged" in legacy-urls.json, or
     the owner changed the setting in GHL and business.ts needs updating to
     match — and in that last case the new URL has to be checked too. */
  const bizSrc = fs.readFileSync(path.join(root, 'src/data/business.ts'), 'utf8');
  const SITE = (bizSrc.match(/export const SITE = '([^']+)'/) || [])[1];
  const post = (bizSrc.match(/postSubmit:\s*\{[\s\S]*?url:\s*'([^']+)'/) || [])[1];
  const action = (bizSrc.match(/postSubmit:\s*\{[\s\S]*?action:\s*'([^']+)'/) || [])[1];

  if (!SITE || !post || !action) {
    problems.push(
      'business.crmForm.postSubmit is missing or unreadable — the lead form\'s ' +
        'landing page is unchecked. Restore it rather than removing this check.',
    );
  } else if (action !== 'redirect') {
    console.log(`\x1b[2mGHL form posts an inline message, not a redirect — no landing page to check\x1b[0m`);
  } else if (!post.startsWith(`${SITE}/`)) {
    problems.push(
      `GHL form redirects to ${post}, which is not on ${SITE} — a visitor who ` +
        `just submitted the form takes an extra hop, or leaves the site entirely`,
    );
  } else {
    const landing = post.slice(SITE.length).split('?')[0].split('#')[0];
    const rel = landing.replace(/^\/+|\/+$/g, '');
    const file = rel === '' ? path.join(dist, 'index.html') : path.join(dist, rel, 'index.html');
    const shadow = redirects.find((r) => r.from.split('?')[0] === landing);
    if (!fs.existsSync(file)) {
      problems.push(
        `GHL form redirects to ${post}, but ${landing} is not a built page — ` +
          `every submitted form would land on a 404 or a redirect`,
      );
    } else if (shadow) {
      problems.push(
        `GHL form redirects to ${post}, but a rule sends ${landing} to ${shadow.to} ` +
          `— submitters never reach it. Move the slug from "map" to "unchanged" ` +
          `in src/data/legacy-urls.json`,
      );
    } else {
      console.log(`\x1b[32mGHL form lands on ${landing}, which is built and unshadowed\x1b[0m`);
    }
  }
} else {
  console.log('\x1b[2mdist/ not built — target existence not checked this run\x1b[0m');
}

if (problems.length) {
  console.log('\n\x1b[31mMAP INTEGRITY FAILURES\x1b[0m');
  for (const p of problems) console.log(`  ${p}`);
  process.exit(1);
}
console.log('\x1b[32mmap integrity: no chains, no duplicate sources, no self-loops\x1b[0m\n');
