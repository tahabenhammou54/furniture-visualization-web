import { Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { DOCUMENT } from '@angular/common';

export interface SeoConfig {
  title: string;
  description: string;
  canonical?: string;
  ogImage?: string;
  ogType?: string;
  noindex?: boolean;
}

const BASE_URL = 'https://www.homesketchai.com';
const DEFAULT_OG_IMAGE = `${BASE_URL}/assets/og/og-image.jpg`;

const ROUTE_META: Record<string, SeoConfig> = {
  '/': {
    title: 'AI Interior Design & 3D Home Tours | HomeSketch AI',
    description: 'Redesign rooms from a photo, stage listings and turn floor plans into 3D home tours. For homeowners, Airbnb hosts, designers and architects. Free to start.',
    canonical: `${BASE_URL}/`,
    ogImage: DEFAULT_OG_IMAGE,
    ogType: 'website',
  },
  '/auth/login': {
    title: 'Sign In — HomeSketch AI',
    description: 'Sign in to your HomeSketch AI account to access AI-powered interior design tools.',
    canonical: `${BASE_URL}/auth/login`,
    noindex: true,
  },
  '/auth/register': {
    title: 'Create Account — HomeSketch AI',
    description: 'Join HomeSketch AI and start transforming your rooms with AI. Free to sign up, no credit card required.',
    canonical: `${BASE_URL}/auth/register`,
    noindex: true,
  },
  '/tabs/home': {
    title: 'AI Design Studio — Interior & Exterior Design Tools | HomeSketch AI',
    description: 'Access all AI design tools in one studio — room redesign, furniture visualization, style transfer, wall & flooring changes, exterior design, object removal, and garden design.',
    canonical: `${BASE_URL}/tabs/home`,
  },
  '/tabs/build-room': {
    title: 'AI Room Redesign — Transform Any Room Photo in Seconds | HomeSketch AI',
    description: 'Upload a room photo and get an AI-powered interior redesign in seconds. Choose from 20+ styles including Modern, Minimalist, Japandi, Boho, Scandinavian, and more. Free to try.',
    canonical: `${BASE_URL}/tabs/build-room`,
    ogImage: `${BASE_URL}/assets/features/interior.webp`,
  },
  '/tabs/sketch': {
    title: 'Sketch & Place — Arrange Your Own Furniture on a Room Photo | HomeSketch AI',
    description: 'Paste photos of your own furniture onto a photo of your room, move and resize each piece, and get a photorealistic AI render with everything exactly where you put it.',
    canonical: `${BASE_URL}/tabs/sketch`,
  },
  '/tabs/floor-plan': {
    title: 'Free Floor Plan Maker — Draw Floor Plans Online to Scale | HomeSketch AI',
    description: 'Draw a floor plan to scale in your browser: rooms, walls, doors, windows, stairs and 130+ furniture symbols, with automatic dimensions and areas, several floors and a 3D view. Export PNG, PDF, SVG or DXF.',
    canonical: `${BASE_URL}/tabs/floor-plan`,
  },
  '/tabs/exterior-design': {
    title: 'AI Exterior & Garden Design — Redesign Your Home Facade | HomeSketch AI',
    description: 'Redesign your home exterior, facade, driveway, and garden with AI. Visualize new exterior styles, landscaping, and curb appeal instantly. Upload a photo and transform it.',
    canonical: `${BASE_URL}/tabs/exterior-design`,
    ogImage: `${BASE_URL}/assets/features/exterior.webp`,
  },
  '/tabs/replace': {
    title: 'AI Furniture Replacement — Add or Swap Furniture in Any Room | HomeSketch AI',
    description: 'Replace or add furniture in any room photo using AI. Upload a room and a furniture image to see how it looks placed naturally with realistic lighting and shadows.',
    canonical: `${BASE_URL}/tabs/replace`,
    ogImage: `${BASE_URL}/assets/features/replace.webp`,
  },
  '/tabs/cleanup': {
    title: 'AI Object Removal — Remove Anything From Room Photos | HomeSketch AI',
    description: 'Remove unwanted objects, furniture, or clutter from room photos instantly with AI. Paint over what you want gone and get a clean, seamless result in seconds.',
    canonical: `${BASE_URL}/tabs/cleanup`,
    ogImage: `${BASE_URL}/assets/features/cleanup.webp`,
  },
  '/tabs/style-transfer': {
    title: 'AI Style Transfer — Replace Any Object in Your Room | HomeSketch AI',
    description: 'Select any object in your room photo and replace it with a new style, material, or piece using AI. Swap sofas, tables, rugs, or any element with a brush and a prompt.',
    canonical: `${BASE_URL}/tabs/style-transfer`,
  },
  '/tabs/walls': {
    title: 'AI Wall Redesign — Change Wall Colors & Textures Instantly | HomeSketch AI',
    description: 'Change wall paint colors, wallpaper, textures, and materials in any room photo with AI. Visualize new wall treatments before committing. One-click transformation.',
    canonical: `${BASE_URL}/tabs/walls`,
    ogImage: `${BASE_URL}/assets/features/wall.webp`,
  },
  '/tabs/flooring': {
    title: 'AI Flooring Visualizer — Preview New Floors in Your Room | HomeSketch AI',
    description: 'Visualize hardwood, tile, marble, carpet, and other flooring options in your actual room using AI. Upload a photo and see photorealistic new floors in seconds.',
    canonical: `${BASE_URL}/tabs/flooring`,
    ogImage: `${BASE_URL}/assets/features/floor.webp`,
  },
  '/tabs/home-tour': {
    title: '3D Home Tour — Floor Plan to 3D Home | HomeSketch AI',
    description: 'Upload a floor plan and room photos and walk through the whole home in 3D. Furnished rooms, real dimensions, layout presets. Experimental.',
    canonical: `${BASE_URL}/3d-home-tour`,
  },
  '/tabs/subscription': {
    title: 'Pricing & Plans — AI Interior Design | HomeSketch AI',
    description: 'Try one AI tool for free. Paid plans from $5.99 give design credits for up to 10 designs a day and up to 5 home tours in 3D a month. Cancel anytime.',
    canonical: `${BASE_URL}/tabs/subscription`,
  },
  '/tabs/history': {
    title: 'My Designs — HomeSketch AI',
    description: 'View your AI interior design history and past projects.',
    noindex: true,
  },
  '/tabs/settings': {
    title: 'Settings — HomeSketch AI',
    description: 'Manage your HomeSketch AI account settings and preferences.',
    noindex: true,
  },
  '/tabs/profile': {
    title: 'Profile — HomeSketch AI',
    description: 'Manage your HomeSketch AI profile.',
    noindex: true,
  },
  '/tabs/privacy': {
    title: 'Privacy Policy — HomeSketch AI',
    description: 'Read the HomeSketch AI privacy policy to learn how we handle your data and protect your privacy.',
    canonical: `${BASE_URL}/privacy`,
  },
  '/tabs/terms': {
    title: 'Terms of Service & Refund Policy — HomeSketch AI',
    description: 'Read the HomeSketch AI terms of service and usage agreement.',
    canonical: `${BASE_URL}/terms`,
  },
};

/** Garden Design is the exterior page opened with ?mode=garden (the Garden card on the studio). */
const GARDEN_META: SeoConfig = {
  title: 'AI Garden & Landscape Design From a Photo | HomeSketch AI',
  description: 'Upload a photo of your garden or yard and see it redesigned with AI: planting, lawn, paths, patio and lighting. The house in the photo stays as it is.',
  canonical: `${BASE_URL}/ai-landscape-design`,
  ogImage: `${BASE_URL}/assets/features/garden.webp`,
};

/** The sample home anyone can walk through. */
const SHOWCASE_META: SeoConfig = {
  title: 'Sample Home in 3D — Walk Through It | HomeSketch AI',
  description: 'Walk through a sample home built by HomeSketch AI from a floor plan and room photos: furnished rooms, real dimensions, daylight. No sign-up needed.',
  canonical: `${BASE_URL}/tabs/home-tour/showcase`,
};

/** A person's own pages (a saved tour, the team lab, password reset): never in search. */
const PRIVATE_META: SeoConfig = {
  title: 'HomeSketch AI',
  description: 'HomeSketch AI',
  noindex: true,
};

@Injectable({ providedIn: 'root' })
export class SeoService {
  private meta  = inject(Meta);
  private titleSvc = inject(Title);
  private doc   = inject(DOCUMENT);

  /** `route` is the path; `url` the whole address, for pages a query changes (Garden). */
  update(route: string, url = route): void {
    const cfg = this.configFor(route, url);
    this.setTitle(cfg.title);
    this.setDescription(cfg.description);
    this.setOg(cfg);
    // For noindex pages without explicit canonical: remove the tag (don't default to /)
    // For indexable pages without explicit canonical: self-reference the route
    const canonical = cfg.canonical ?? (cfg.noindex ? undefined : `${BASE_URL}${route}`);
    this.setCanonical(canonical);
    this.setRobots(cfg.noindex);
  }

  private configFor(route: string, url: string): SeoConfig {
    if (route === '/tabs/exterior-design' && /[?&]mode=garden(&|$)/.test(url)) return GARDEN_META;
    if (ROUTE_META[route]) return ROUTE_META[route];
    if (route === '/tabs/home-tour/showcase' || route.startsWith('/tabs/home-tour/example-')) return SHOWCASE_META; // one page for search
    if (route.startsWith('/tabs/home-tour/') || route.startsWith('/tabs/furniture-lab') || route.startsWith('/tabs/admin') || route.startsWith('/auth/')) return PRIVATE_META;
    return ROUTE_META['/'];
  }

  /** Inject landing-page JSON-LD schema (called once from LandingPage) */
  injectLandingSchema(): void {
    this.injectJsonLd('ld-faq', FAQ_SCHEMA);
  }

  private setTitle(title: string): void {
    this.titleSvc.setTitle(title);
    this.meta.updateTag({ property: 'og:title',       content: title });
    this.meta.updateTag({ name:     'twitter:title',  content: title });
  }

  private setDescription(desc: string): void {
    this.meta.updateTag({ name:     'description',         content: desc });
    this.meta.updateTag({ property: 'og:description',      content: desc });
    this.meta.updateTag({ name:     'twitter:description', content: desc });
  }

  private setOg(cfg: SeoConfig): void {
    const image = cfg.ogImage ?? DEFAULT_OG_IMAGE;
    this.meta.updateTag({ property: 'og:image',      content: image });
    this.meta.updateTag({ name:     'twitter:image', content: image });
    this.meta.updateTag({ property: 'og:type',       content: cfg.ogType ?? 'website' });
    if (cfg.canonical) {
      this.meta.updateTag({ property: 'og:url', content: cfg.canonical });
    }
  }

  private setCanonical(url?: string): void {
    const link = this.doc.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!url) {
      link?.remove();
      return;
    }
    const el = link ?? (() => {
      const created = this.doc.createElement('link');
      created.setAttribute('rel', 'canonical');
      this.doc.head.appendChild(created);
      return created;
    })();
    el.setAttribute('href', url);
  }

  private setRobots(noindex?: boolean): void {
    const content = noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large, max-snippet:-1';
    this.meta.updateTag({ name: 'robots', content });
  }

  private injectJsonLd(id: string, schema: object): void {
    let el = this.doc.getElementById(id);
    if (!el) {
      el = this.doc.createElement('script');
      el.id = id;
      el.setAttribute('type', 'application/ld+json');
      this.doc.head.appendChild(el);
    }
    el.textContent = JSON.stringify(schema);
  }
}

// ── FAQ Schema (kept for AI citation benefit, not for Google rich results on commercial sites) ──
const FAQ_SCHEMA = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  'mainEntity': [
    {
      '@type': 'Question',
      'name': 'Is HomeSketch AI free to use?',
      'acceptedAnswer': {
        '@type': 'Answer',
        'text': 'Yes, HomeSketch AI is free to start. A free account can try one AI tool of your choice, once, and walk through the 3D example homes; paid plans open every tool, with up to 10 designs a day and 3D tours of your own home.',
      },
    },
    {
      '@type': 'Question',
      'name': 'What types of rooms can HomeSketch AI redesign?',
      'acceptedAnswer': {
        '@type': 'Answer',
        'text': 'HomeSketch AI can redesign any room including living rooms, bedrooms, kitchens, bathrooms, home offices, exterior facades, and gardens.',
      },
    },
    {
      '@type': 'Question',
      'name': 'How long does AI room redesign take?',
      'acceptedAnswer': {
        '@type': 'Answer',
        'text': 'AI room redesigns typically take only 20–40 seconds. Simply upload your photo, choose a style, and your redesign is ready in under a minute.',
      },
    },
    {
      '@type': 'Question',
      'name': 'What design styles does HomeSketch AI support?',
      'acceptedAnswer': {
        '@type': 'Answer',
        'text': 'HomeSketch AI supports 20+ styles including Modern, Minimalist, Japandi, Luxury, Boho, Scandinavian, Industrial, Coastal, Mediterranean, Farmhouse, Art Deco, Rustic, Mid-Century, and more.',
      },
    },
    {
      '@type': 'Question',
      'name': 'Can I use HomeSketch AI on my phone?',
      'acceptedAnswer': {
        '@type': 'Answer',
        'text': 'Yes, HomeSketch AI works on any device including smartphones, tablets, and desktops. It is available as a progressive web app and can be added to your home screen.',
      },
    },
    {
      '@type': 'Question',
      'name': 'Does HomeSketch AI work for exterior home design?',
      'acceptedAnswer': {
        '@type': 'Answer',
        'text': 'Yes, HomeSketch AI includes an Exterior Design tool that lets you redesign your home facade, garage, driveway, and garden with AI.',
      },
    },
  ],
};
