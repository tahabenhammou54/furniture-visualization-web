// Builds the static marketing pages that search engines and AI crawlers can read
// without running JavaScript.
//
//   node tools/seo-pages/generate.mjs
//
// Writes:
//   public/<slug>/index.html   one page per entry in pages.mjs (served as /<slug> by Vercel),
//                              plus pricing, terms, privacy and refund policy (legal.mjs)
//   src/sitemap.xml            landing + these pages + the public app tools
//   ngsw-config.json           navigationUrls, so the service worker never serves the app
//                              shell for these URLs
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGES } from './pages.mjs';
import { englishTexts, legalPages } from './legal.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BASE = 'https://www.homesketchai.com';
const OG = `${BASE}/assets/og/og-image.jpg`;
const TODAY = new Date().toISOString().slice(0, 10);
const IMG = {
  interior: [960, 644], exterior: [960, 644], garden: [960, 644], preview: [960, 667],
  replace: [960, 681], cleanup: [758, 568], wall: [758, 568], floor: [758, 568],
  'home-tour': [960, 644], 'floor-plan': [960, 644], sketch: [960, 644],
};
const LEGAL = legalPages(englishTexts(join(ROOT, 'src', 'app', 'services', 'i18n.service.ts')));
const bySlug = Object.fromEntries(PAGES.map((p) => [p.slug, p]));

const strip = (s) => s.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ');
const attr = (s) => strip(s).replace(/&#39;/g, "'").replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const json = (o) => JSON.stringify(o, null, 1).replace(/</g, '\\u003c');

const CSS = `
:root{--navy:#0b1f33;--navy2:#12293f;--chalk:#f2f1ec;--panel:#fbfaf7;--flare:#e8480c;--flare-ink:#c23c06;--ink2:#3d5266;--ink3:#57697a;--line:rgba(11,31,51,.15);--gmin:rgba(11,31,51,.04);--gmaj:rgba(11,31,51,.075);
--sans:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;--mono:ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;font-family:var(--sans);color:var(--navy);background:var(--chalk);line-height:1.6;
background-image:linear-gradient(var(--gmaj) 1px,transparent 1px),linear-gradient(90deg,var(--gmaj) 1px,transparent 1px),linear-gradient(var(--gmin) 1px,transparent 1px),linear-gradient(90deg,var(--gmin) 1px,transparent 1px);
background-size:120px 120px,120px 120px,24px 24px,24px 24px}
a{color:inherit}img{max-width:100%;height:auto;display:block}
.wrap{width:min(1180px,100% - 40px);margin-inline:auto}
.lab{font-family:var(--mono);font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:var(--ink3)}
.idx{font-family:var(--mono);font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:var(--flare-ink)}
.top{position:sticky;top:0;z-index:5;background:rgba(242,241,236,.92);backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}
.top .wrap{display:flex;align-items:center;gap:20px;height:64px}
.mark{display:flex;align-items:center;gap:10px;text-decoration:none;margin-right:auto}
.mark img{width:30px;height:30px;border-radius:6px}.mark b{font-size:16px;letter-spacing:-.01em}
.nav{display:flex;gap:22px}.nav a{font-family:var(--mono);font-size:11px;letter-spacing:.14em;text-transform:uppercase;text-decoration:none;color:var(--ink2)}
.nav a:hover,.nav a[aria-current]{color:var(--flare-ink)}
.btn{display:inline-flex;align-items:center;gap:8px;padding:13px 20px;border-radius:2px;background:var(--navy);color:var(--chalk);text-decoration:none;font-family:var(--mono);font-size:12px;letter-spacing:.14em;text-transform:uppercase;border:1px solid var(--navy)}
.btn:hover{background:var(--flare);border-color:var(--flare)}
.btn--ghost{background:transparent;color:var(--navy)}.btn--ghost:hover{background:var(--navy);color:var(--chalk);border-color:var(--navy)}
.btn--sm{padding:9px 14px;font-size:11px}
.crumbs{padding:18px 0 0}.crumbs ol{list-style:none;margin:0;padding:0;display:flex;gap:8px}.crumbs li+li:before{content:'/';margin-right:8px;color:var(--ink3)}.crumbs a{text-decoration:none}
.hero{padding:28px 0 64px}
.hero-grid{display:grid;grid-template-columns:1.05fr .95fr;gap:56px;align-items:start}
h1{font-size:clamp(40px,6vw,76px);line-height:.98;letter-spacing:-.035em;margin:.25em 0 .35em}
h1 .em,h2 .em{color:var(--flare)}
.lede{font-size:clamp(17px,1.6vw,20px);color:var(--ink2);max-width:36em;margin:0 0 28px}
.cta{display:flex;flex-wrap:wrap;gap:10px}
.facts{margin:34px 0 0;border-top:1px solid var(--line)}
.facts div{display:grid;grid-template-columns:150px 1fr;gap:16px;padding:12px 0;border-bottom:1px solid var(--line)}
.facts dt{font-family:var(--mono);font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--ink3);padding-top:3px}.facts dd{margin:0}
.fig{margin:0;background:var(--panel);border:1px solid var(--line);box-shadow:0 18px 40px rgba(11,31,51,.10)}
.fig img{width:100%}.fig figcaption{display:flex;justify-content:space-between;gap:16px;padding:12px 14px;border-top:1px solid var(--line)}.fig figcaption .lab{white-space:nowrap;padding-top:3px}
.sec{padding:56px 0;border-top:1px solid var(--line)}
.sec-grid{display:grid;grid-template-columns:260px 1fr;gap:48px}
h2{font-size:clamp(28px,3.4vw,42px);line-height:1.08;letter-spacing:-.025em;margin:0 0 18px}
.prose{max-width:46em;font-size:17px;color:var(--ink2)}.prose p{margin:0 0 16px}
.prose a,.faq a{color:var(--flare-ink);text-decoration-thickness:1px;text-underline-offset:3px}
.ticks{list-style:none;padding:0;margin:8px 0 0;display:grid;gap:12px}
.ticks li{position:relative;padding:14px 16px 14px 44px;background:var(--panel);border:1px solid var(--line)}
.ticks li:before{content:'';position:absolute;left:16px;top:21px;width:12px;height:12px;border:2px solid var(--flare);transform:rotate(45deg)}
.ticks b{color:var(--navy)}
.steps{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,1fr);gap:0;border:1px solid var(--line);background:var(--panel)}
.steps li{padding:26px 24px;border-right:1px solid var(--line)}.steps li:last-child{border-right:0}
.steps .n{font-family:var(--mono);font-size:12px;color:var(--flare-ink);letter-spacing:.14em}.steps h3{margin:10px 0 6px;font-size:20px;letter-spacing:-.01em}.steps p{margin:0;color:var(--ink2)}
.faq{display:grid;gap:10px;max-width:52em}
.faq details{background:var(--panel);border:1px solid var(--line)}
.faq summary{cursor:pointer;padding:16px 18px;font-weight:600;list-style:none;display:flex;justify-content:space-between;gap:16px}
.faq summary::-webkit-details-marker{display:none}.faq summary:after{content:'+';font-family:var(--mono);color:var(--flare)}
.faq details[open] summary:after{content:'−'}.faq details p{margin:0;padding:0 18px 18px;color:var(--ink2)}
.rel{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}
.rel a{display:block;padding:18px;background:var(--panel);border:1px solid var(--line);text-decoration:none}
.rel a:hover{border-color:var(--flare)}.rel b{display:block;margin:8px 0 4px;font-size:17px}.rel span{color:var(--ink3);font-size:14px}
.band{background:var(--navy);color:var(--chalk);padding:64px 0;margin-top:56px}
.band h2{color:var(--chalk);max-width:16em}.band p{color:rgba(242,241,236,.75);max-width:34em;margin:0 0 24px}
.band .btn{background:var(--flare);border-color:var(--flare)}.band .btn:hover{background:var(--chalk);color:var(--navy);border-color:var(--chalk)}
.foot{background:var(--navy);color:rgba(242,241,236,.78);padding:8px 0 40px;border-top:1px solid rgba(238,242,246,.14)}
.foot-grid{display:grid;grid-template-columns:1.3fr 1fr 1fr 1fr;gap:32px;padding-top:40px}
.foot .lab{color:rgba(242,241,236,.55);margin-bottom:12px}.foot ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.foot a{text-decoration:none}.foot a:hover{color:#ff6a2b}.foot-legal{display:flex;justify-content:space-between;gap:16px;margin-top:36px;padding-top:18px;border-top:1px solid rgba(238,242,246,.14)}
.doc{padding:28px 0 64px;max-width:820px}.doc h1{font-size:clamp(34px,5vw,56px)}.doc h2{font-size:24px;margin:36px 0 10px}.doc h3{font-size:17px;margin:20px 0 4px;color:var(--navy)}.doc .prose{max-width:none}.doc li{margin-bottom:6px}
.doc table{width:100%;border-collapse:collapse;background:var(--panel);border:1px solid var(--line);font-size:15px;margin-bottom:18px}.doc th,.doc td{text-align:left;padding:12px 14px;border-bottom:1px solid var(--line);vertical-align:top}.doc th,.doc td b{color:var(--navy)}
@media (max-width:900px){.nav{display:none}.hero-grid,.sec-grid{grid-template-columns:1fr;gap:28px}.steps,.rel{grid-template-columns:1fr 1fr}.foot-grid{grid-template-columns:1fr 1fr}}
@media (max-width:560px){.steps,.rel,.foot-grid{grid-template-columns:1fr}.steps li{border-right:0;border-bottom:1px solid var(--line)}.facts div{grid-template-columns:1fr;gap:2px}.top .btn--ghost{display:none}.foot-legal{flex-direction:column}}
`.replace(/\n/g, '');

/** The page's own share picture (public/seo/og/<img>.jpg, 1200x630), else the site's. */
function ogImage(p) {
  const name = p.hero?.img;
  return name && existsSync(join(ROOT, 'public', 'seo', 'og', `${name}.jpg`)) ? `${BASE}/seo/og/${name}.jpg` : OG;
}

function head(p) {
  const url = `${BASE}/${p.slug}`;
  const heroImg = !p.hero ? OG : p.hero.src ? `${BASE}${p.hero.src}` : `${BASE}/seo/img/${p.hero.img}.webp`;
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage', '@id': `${url}#webpage`, url, name: strip(p.title), description: strip(p.description),
        inLanguage: 'en', isPartOf: { '@id': `${BASE}/#website` }, about: { '@id': `${BASE}/#software` },
        ...(p.audience ? { audience: { '@type': 'Audience', audienceType: p.audience } } : {}),
        primaryImageOfPage: { '@type': 'ImageObject', url: heroImg }, dateModified: TODAY,
        breadcrumb: { '@id': `${url}#breadcrumb` },
      },
      {
        '@type': 'BreadcrumbList', '@id': `${url}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${BASE}/` },
          { '@type': 'ListItem', position: 2, name: strip(p.nav), item: url },
        ],
      },
      { '@type': 'WebSite', '@id': `${BASE}/#website`, url: `${BASE}/`, name: 'HomeSketch AI' },
      {
        '@type': 'SoftwareApplication', '@id': `${BASE}/#software`, name: 'HomeSketch AI', url: `${BASE}/`,
        applicationCategory: 'DesignApplication', operatingSystem: 'Web, Android',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      },
      // FAQ and steps exactly as shown on the page (no rich result promised; read by search and AI engines)
      ...(p.faq ? [{
        '@type': 'FAQPage', '@id': `${url}#faq`,
        mainEntity: p.faq.map(([q, a]) => ({ '@type': 'Question', name: strip(q), acceptedAnswer: { '@type': 'Answer', text: strip(a).replace(/&#39;/g, "'").replace(/&amp;/g, '&') } })),
      }] : []),
      ...(p.steps ? [{
        '@type': 'HowTo', '@id': `${url}#howto`, name: `How to use ${strip(p.nav)}`,
        step: p.steps.map(([t, d], i) => ({ '@type': 'HowToStep', position: i + 1, name: strip(t), text: strip(d).replace(/&#39;/g, "'").replace(/&amp;/g, '&') })),
      }] : []),
    ],
  };
  const og = ogImage(p);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${strip(p.title)}</title>
<meta name="description" content="${attr(p.description)}">
<link rel="canonical" href="${url}">
<meta name="robots" content="index, follow, max-image-preview:large">
<link rel="alternate" hreflang="en" href="${url}">
<link rel="alternate" hreflang="x-default" href="${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="HomeSketch AI">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${attr(p.title)}">
<meta property="og:description" content="${attr(p.description)}">
<meta property="og:image" content="${og}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${attr(p.title)}">
<meta name="twitter:description" content="${attr(p.description)}">
<meta name="twitter:image" content="${og}">
<meta name="theme-color" content="#f2f1ec">
<link rel="icon" type="image/x-icon" href="/favicon.ico">
<link rel="apple-touch-icon" href="/assets/icon/apple-touch-icon.png">
<style>${CSS}</style>
<script type="application/ld+json">${json(ld)}</script>
<script async src="https://www.googletagmanager.com/gtag/js?id=G-PHB8T93LYZ"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-PHB8T93LYZ');</script>
</head>`;
}

function heroFigure(p) {
  const h = p.hero;
  const [w, hh] = h.w ? [h.w, h.h] : IMG[h.img];
  const src = h.src || `/seo/img/${h.img}.webp`;
  return `<figure class="fig"><img src="${src}" width="${w}" height="${hh}" alt="${attr(h.alt)}" fetchpriority="high">
<figcaption><span class="lab">Fig. 01</span><span>${h.caption}</span></figcaption></figure>`;
}

function topBar(p) {
  const nav = ['ai-interior-design', 'floor-plan-maker', '3d-home-tour', 'airbnb-interior-design', 'virtual-staging']
    .map((s) => `<a href="/${s}"${s === p.slug ? ' aria-current="page"' : ''}>${bySlug[s].nav}</a>`).join('');
  return `<header class="top"><div class="wrap">
<a class="mark" href="/"><img src="/assets/icon/icon.png" alt="" width="30" height="30"><b>HomeSketch AI</b></a>
<nav class="nav" aria-label="Solutions">${nav}</nav>
<a class="btn btn--ghost btn--sm" href="/auth/login">Sign in</a>
<a class="btn btn--sm" href="/tabs/home">Start free →</a>
</div></header>`;
}

function footer() {
  const footSolutions = PAGES.filter((x) => x.group !== 'tool').map((x) => `<li><a href="/${x.slug}">${x.nav}</a></li>`).join('');
  const footTools = PAGES.filter((x) => x.group === 'tool').map((x) => `<li><a href="/${x.slug}">${x.nav}</a></li>`).join('');
  const company = LEGAL.map((x) => `<li><a href="/${x.slug}">${x.nav}</a></li>`).join('');
  return `<footer class="foot"><div class="wrap">
<div class="foot-grid">
<div><a class="mark" href="/"><img src="/assets/icon/icon.png" alt="" width="30" height="30"><b style="color:#f2f1ec">HomeSketch AI</b></a>
<p style="margin-top:14px;max-width:22em">AI interior design, virtual staging and 3D home tours, from a photo or a floor plan.</p></div>
<div><div class="lab">Solutions</div><ul>${footSolutions}</ul></div>
<div><div class="lab">Tools</div><ul>${footTools}</ul></div>
<div><div class="lab">Company</div><ul>${company}<li><a href="mailto:homesketchai@gmail.com">Contact</a></li></ul></div>
</div>
<div class="foot-legal lab"><span>© ${new Date().getFullYear()} HomeSketch AI</span><span>English · Français · العربية</span></div>
</div></footer>`;
}

/** Pricing, terms, privacy, refund policy: one readable column. */
function legalPage(p) {
  return `${head(p)}
<body>
${topBar(p)}
<main>
<nav class="crumbs wrap lab" aria-label="Breadcrumb"><ol><li><a href="/">Home</a></li><li aria-current="page">${p.nav}</li></ol></nav>
<article class="wrap doc">
<h1>${strip(p.title).split(' — ')[0]}</h1>
${p.updated ? `<p class="lab">${p.updated}</p>` : ''}
<div class="prose">${p.intro}
${p.sections.map((s) => `<section><h2>${s.title}</h2>${s.body}</section>`).join('\n')}
</div>
</article>
</main>
${footer()}
</body>
</html>
`;
}

function page(p) {
  const sections = p.sections.map((s, i) => `
<section class="sec"><div class="wrap sec-grid">
<div><div class="idx">${String(i + 2).padStart(2, '0')}</div><div class="lab" style="margin-top:6px">${s.kicker}</div></div>
<div><h2>${s.h2}</h2><div class="prose">${(s.body || []).map((b) => `<p>${b}</p>`).join('')}
${s.bullets ? `<ul class="ticks">${s.bullets.map((b) => `<li>${b}</li>`).join('')}</ul>` : ''}</div></div>
</div></section>`).join('');
  const n = p.sections.length + 2;
  const steps = p.steps.map(([t, d], i) => `<li><div class="n">STEP ${String(i + 1).padStart(2, '0')}</div><h3>${t}</h3><p>${d}</p></li>`).join('');
  const faq = p.faq.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('');
  const rel = p.related.map((s) => `<a href="/${s}"><span class="lab">${bySlug[s].kicker}</span><b>${bySlug[s].nav}</b><span>${strip(bySlug[s].description).slice(0, 90).replace(/\s+\S*$/, '')}…</span></a>`).join('');

  return `${head(p)}
<body>
${topBar(p)}
<main>
<nav class="crumbs wrap lab" aria-label="Breadcrumb"><ol><li><a href="/">Home</a></li><li aria-current="page">${p.nav}</li></ol></nav>
<section class="hero"><div class="wrap hero-grid">
<div>
<div class="idx">01 · ${p.kicker}</div>
<h1>${p.h1}</h1>
<p class="lede">${p.lede}</p>
<div class="cta"><a class="btn" href="${p.cta.href}">${p.cta.label} →</a><a class="btn btn--ghost" href="#how">How it works</a></div>
<dl class="facts">${p.facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
</div>
${heroFigure(p)}
</div></section>
${sections}
<section class="sec" id="how"><div class="wrap">
<div class="idx">${String(n).padStart(2, '0')}</div><h2 style="margin-top:8px">How it works</h2>
<ol class="steps">${steps}</ol>
</div></section>
<section class="sec"><div class="wrap sec-grid">
<div><div class="idx">${String(n + 1).padStart(2, '0')}</div><div class="lab" style="margin-top:6px">Questions</div></div>
<div><h2>Asked, answered</h2><div class="faq">${faq}</div></div>
</div></section>
<section class="sec"><div class="wrap">
<div class="idx">${String(n + 2).padStart(2, '0')}</div><h2 style="margin-top:8px">Related</h2>
<div class="rel">${rel}</div>
</div></section>
<section class="band"><div class="wrap">
<div class="idx" style="color:#ff6a2b">Free to start</div>
<h2 style="margin-top:8px">Your next room starts with <span class="em">a photo.</span></h2>
<p>One free design every day, no card needed. Works in any browser and on Android.</p>
<a class="btn" href="${p.cta.href}">${p.cta.label} →</a>
</div></section>
</main>
${footer()}
</body>
</html>
`;
}

// ── pages
for (const p of [...PAGES, ...LEGAL]) {
  const out = join(ROOT, 'public', p.slug, 'index.html');
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, p.hero ? page(p) : legalPage(p));
  const t = strip(p.title).length, d = strip(p.description).replace(/&#39;/g, "'").length;
  console.log(`${p.slug.padEnd(24)} title ${t}${t > 60 ? ' (long)' : ''}  desc ${d}${d > 160 ? ' (long)' : ''}`);
}

// ── sitemap
const APP = [
  ['tabs/home', 'weekly', '0.7'], ['tabs/build-room', 'monthly', '0.7'], ['tabs/exterior-design', 'monthly', '0.6'],
  ['tabs/floor-plan', 'monthly', '0.7'], ['tabs/home-tour', 'monthly', '0.7'], ['tabs/home-tour/showcase', 'monthly', '0.6'],
  ['tabs/sketch', 'monthly', '0.6'],
  ['tabs/replace', 'monthly', '0.6'], ['tabs/cleanup', 'monthly', '0.6'], ['tabs/style-transfer', 'monthly', '0.6'],
  ['tabs/walls', 'monthly', '0.6'], ['tabs/flooring', 'monthly', '0.6'], ['tabs/subscription', 'monthly', '0.6'],
];
const urls = [
  `  <url><loc>${BASE}/</loc><lastmod>${TODAY}</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>`,
  ...PAGES.map((p) => `  <url><loc>${BASE}/${p.slug}</loc><lastmod>${TODAY}</lastmod><changefreq>monthly</changefreq><priority>0.9</priority></url>`),
  ...LEGAL.map((p) => `  <url><loc>${BASE}/${p.slug}</loc><lastmod>${TODAY}</lastmod><changefreq>yearly</changefreq><priority>${p.slug === 'pricing' ? '0.6' : '0.2'}</priority></url>`),
  ...APP.map(([u, f, pr]) => `  <url><loc>${BASE}/${u}</loc><changefreq>${f}</changefreq><priority>${pr}</priority></url>`),
];
writeFileSync(join(ROOT, 'src', 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);
console.log(`sitemap: ${urls.length} urls`);

// ── service worker: never answer these URLs with the app shell
const ngswPath = join(ROOT, 'ngsw-config.json');
const ngsw = JSON.parse(readFileSync(ngswPath, 'utf8'));
ngsw.navigationUrls = [
  '/**', '!/**/*.*', '!/**/*__*', '!/**/*__*/**',
  ...[...PAGES, ...LEGAL].flatMap((p) => [`!/${p.slug}`, `!/${p.slug}/**`]),
];
writeFileSync(ngswPath, JSON.stringify(ngsw, null, 2) + '\n');
console.log('ngsw-config: navigationUrls updated');
