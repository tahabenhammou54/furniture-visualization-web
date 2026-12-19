# Implementation roadmap

Most of this is content added to `tools/seo-pages/pages.mjs` and generated with `node tools/seo-pages/generate.mjs`. The generator already writes canonical, Open Graph, JSON-LD, FAQ, steps and sitemap entries.

## Phase 1: Foundation (weeks 1–4)

**Technical**
- [x] Add `/tabs/home-tour` to the `APP` sitemap list in `generate.mjs`.
- [x] Make sure private routes are `noindex`: history, settings, profile, auth, `/tabs/home-tour/:id`, saved plans.
- [x] Give each feature page its own Open Graph image. Use the first frame of its card where a card exists.
- [x] Let the generator take a "related tools" list per page and render it as a strip.
- [x] Add `BreadcrumbList` and `HowTo` JSON-LD to the generator if missing. Check `SoftwareApplication` with a free `Offer`.
- [x] `robots.txt`: decide on AI crawlers (GPTBot, PerplexityBot, ClaudeBot, Google-Extended) and allow them if you want AI citations.
- [x] Garden: add a route or `?mode=garden`, with its own title and description in `seo.service.ts`.
- [ ] Search Console: submit the sitemap and note the baselines (indexed pages, clicks, queries) in `SEO-STRATEGY.md` §2.
- [ ] GA4: mark sign-up and first-design events as key events, so organic conversion can be measured.

**Content**
- [x] `/floor-plan-maker` (new).
- [x] `/3d-home-tour` refresh: new hero, sample-home button, accuracy section.
- [x] `/flooring-visualizer`, `/wall-paint-visualizer` (new).

## Phase 2: Expansion (weeks 5–12)

- [x] Feature pages for Exterior, Landscape, Furniture arrangement, Remove objects and Change furniture in photo.
- [x] `/furniture-visualizer` refresh.
- [ ] `/ai-floor-plan-generator`.
- [ ] `/free-tools` and `/guides` hubs, plus the first 8 guides from the calendar.
- [x] Update `llms.txt` with every new URL and a one-line answer per tool.
- [ ] Add "Learn more" links from the home studio cards to their feature pages.

## Phase 3: Scale (weeks 13–24)

- [ ] Comparison pages (floor plan makers, AI interior design apps, 1:1 vs pages).
- [ ] Room-type pages once real renders exist.
- [ ] French then Arabic copies of the top 6 feature pages, with hreflang pairs. This needs `generate.mjs` to support a `lang` field.
- [ ] Links:
  - submit the free Floor Plan Maker and the sample 3D home to "free tools" lists and design and architecture resource pages;
  - Product Hunt launch for "plan + photos → walkable 3D home";
  - answer Airbnb-host and DIY-renovation questions where the tool genuinely helps (no spam).
- [ ] Core Web Vitals pass on the marketing pages: lazy-load card animations below the fold, set image dimensions.

## Phase 4: Authority (months 7–12)

- [ ] Original data piece: "What we learned from N floor plans turned into 3D", using anonymised, aggregate accuracy numbers from the tool (rooms read correctly, doors found...). This is linkable for press and blogs.
- [ ] Case studies with real users (Airbnb hosts, designers), only with their permission and real images.
- [ ] Monthly Search Console review loop (queries ranking 8–20 → expand those pages).
- [ ] Recheck competitor tables every quarter.

## What is needed

| Need | Who | Size |
|---|---|---|
| Feature-page copy | Claude in this repo, reviewed by you | ≈ 1 h per page |
| Real before/after images per page | Generated from the tool itself | 2–3 runs per page |
| Search Console and GA4 access for baselines | You | once |
| Translations FR / AR | Claude drafts, a native speaker checks | per page |

## Dependencies

- Garden page → garden route.
- Room and style pages → real renders.
- Comparison pages → feature pages live first, so the comparisons have something to link to.
- AR and FR pages → `generate.mjs` language support.
