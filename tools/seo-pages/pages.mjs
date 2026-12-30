// Content for the static, crawlable marketing pages (one object per URL).
// Run `node tools/seo-pages/generate.mjs` after editing; it writes public/<slug>/index.html.
//
// Rules for this file: describe only what the product really does today, no invented
// numbers, reviews or client logos. HTML is allowed inside strings (links, <b>).

import { FEATURE_PAGES } from './feature-pages.mjs';

export const PAGES = [
  // ───────────────────────────────────────────────────────────── 1
  {
    slug: 'ai-interior-design',
    group: 'tool',
    nav: 'AI interior design',
    title: 'AI Interior Design From a Photo | HomeSketch AI',
    description:
      'Redesign any room from one photo. Pick a style, add your own furniture and get a photorealistic interior in seconds. 20+ styles, free to start.',
    kicker: 'AI interior design',
    h1: 'Redesign any room from <span class="em">one photo.</span>',
    lede:
      'Upload a picture of a room, choose a style, and HomeSketch AI returns a photorealistic redesign that keeps your walls, windows and perspective. Bring your own furniture, place it where you want it, and render the room the way it will really look.',
    cta: { label: 'Redesign a room free', href: '/tabs/build-room' },
    hero: { img: 'interior', alt: 'An unfinished concrete room next to the same room redesigned as a warm minimalist living room', caption: 'Bare shell in, furnished living room out. Same windows, same camera.' },
    facts: [
      ['Input', 'One room photo or a preset room'],
      ['Styles', '20+ curated looks, or describe your own'],
      ['Output', 'Photorealistic render, before / after slider'],
    ],
    sections: [
      {
        kicker: 'Why a photo beats a blank canvas',
        h2: 'Design in the room you actually have',
        body: [
          'Most room planners start from an empty grid, so you spend an hour drawing walls before you see anything. HomeSketch AI starts from a photo of the real space. The AI reads the room first: what type of room it is, where the light comes from, the height of the ceiling and the angle of the camera. Then it redesigns inside those limits, so the result looks like your room, not a stock image.',
          'That makes it useful long before you buy anything. You can test a Japandi living room against a warm Mediterranean one, check whether a dark floor will make a small bedroom feel cramped, or see if a sectional really fits the corner you have in mind.',
        ],
      },
      {
        kicker: 'Control',
        h2: 'Advanced controls when you want them',
        body: ['Every redesign works with one tap, but nothing is locked. The Interior Design studio gives you:'],
        bullets: [
          '<b>Room type detection.</b> The room is read automatically, and you can correct it.',
          '<b>Your own furniture.</b> Add up to 8 pieces from your own photos or from the built-in catalogue. The AI keeps their shape, colour and material.',
          '<b>Your own layout.</b> With <a href="/furniture-arrangement">Sketch &amp; Place</a>, drag the pieces onto your photo, resize and rotate them, and the render follows your layout. Backgrounds are removed automatically.',
          '<b>Fidelity.</b> Choose how closely the AI must follow your placement: exact, balanced or creative.',
          '<b>Lighting.</b> Keep the photo&#39;s light or switch to daylight, golden hour or evening.',
          '<b>Colour palettes.</b> Pick a palette or let the AI choose one that suits the style.',
        ],
      },
      {
        kicker: 'More than one tool',
        h2: 'A full studio, not a single filter',
        body: [
          'Interior Design is the core, and the rest of the studio covers the jobs that come after it. <a href="/furniture-visualizer">Place a single piece of furniture</a> in a room photo. <a href="/remove-objects-from-room-photo">Remove clutter</a> with the object eraser. Change only the <a href="/wall-paint-visualizer">walls</a> or only the <a href="/flooring-visualizer">floor</a>. Redesign a <a href="/ai-exterior-design">facade</a> or a <a href="/ai-landscape-design">garden</a>. Draw a plan in the free <a href="/floor-plan-maker">floor plan maker</a>. If you have a floor plan, the experimental <a href="/3d-home-tour">3D Home Tour</a> builds the whole home in 3D so you can walk through it.',
        ],
      },
    ],
    steps: [
      ['Add the room', 'Upload a photo or pick a preset room.'],
      ['Choose the look', 'Select a style, a colour palette and the lighting. Add furniture if you have it.'],
      ['Render and compare', 'Get the redesign in seconds and drag the slider to compare it with the original.'],
    ],
    faq: [
      ['Do I need design or 3D skills?', 'No. You need a photo of the room. The advanced controls are optional.'],
      ['Will it keep my windows and walls?', 'Yes. The AI is instructed to keep the architecture, the camera angle and the light direction of your photo, and to change the furnishing and finishes.'],
      ['Can I use my own furniture?', 'Yes. Upload photos of up to 8 pieces, or choose from the catalogue. With Sketch &amp; Place you decide exactly where each one goes.'],
      ['Is it free?', 'You can try one AI tool of your choice for free, no card needed. Paid plans open every tool, with design credits for up to 10 designs a day.'],
    ],
    related: ['airbnb-interior-design', 'furniture-visualizer', 'virtual-staging', '3d-home-tour'],
    audience: 'Homeowners and renters',
  },

  // ───────────────────────────────────────────────────────────── 2
  {
    slug: 'airbnb-interior-design',
    nav: 'For Airbnb hosts',
    title: 'Airbnb Interior Design With AI | HomeSketch AI',
    description:
      'Plan your Airbnb or vacation rental interior before you buy anything. Test styles, furniture and layouts on photos of your own rooms with AI.',
    kicker: 'For Airbnb & short-term rental hosts',
    h1: 'Design your Airbnb <span class="em">before you buy a thing.</span>',
    lede:
      'Furnishing a short-term rental is a business decision. HomeSketch AI lets you test a style, a palette and real furniture pieces on photos of your own rooms, so you spend money only on the version you have already seen.',
    cta: { label: 'Design my rental free', href: '/tabs/build-room' },
    hero: { img: 'preview', alt: 'An empty concrete room next to the same room furnished as a bright, guest-ready living room', caption: 'From empty unit to guest-ready living room, on the host&#39;s own photo.' },
    facts: [
      ['Best for', 'New listings, refreshes, multi-unit hosts'],
      ['Works from', 'Phone photos of each room'],
      ['Also', 'Gardens, terraces and facades'],
    ],
    sections: [
      {
        kicker: 'The problem',
        h2: 'Guests choose with their eyes',
        body: [
          'On a booking platform, guests scroll past dozens of listings and decide from the first photos. A rental that looks coherent, bright and a little memorable earns the click. Getting there usually means a designer, or a lot of trial and error with furniture you cannot return.',
          'HomeSketch AI moves the trial and error onto the screen. Photograph each room as it is today, then try directions side by side: a calm Scandinavian apartment for remote workers, a coastal look for a beach town, a riad-inspired palette for a city break. Keep the one that fits your guests and your budget.',
        ],
      },
      {
        kicker: 'What hosts use it for',
        h2: 'From empty unit to listing-ready',
        bullets: [
          '<b>Furnish an empty unit.</b> Upload the bare room and let the AI propose a complete, furnished design in the style you pick.',
          '<b>Check real pieces before ordering.</b> Add photos of the sofa, bed or table you are considering, place them with <a href="/furniture-arrangement">Sketch &amp; Place</a>, and see them in the room with the right scale and light.',
          '<b>Refresh a tired listing.</b> Change only the walls or the floor, or swap one piece, without redoing the whole room.',
          '<b>Keep a whole property consistent.</b> Use the same style and palette across every room so the listing feels designed, not assembled.',
          '<b>Outdoor spaces.</b> Redesign the terrace, garden or pool area with the exterior and garden tools.',
          '<b>Plan a whole home.</b> Turn the floor plan into a walkable 3D home with the experimental <a href="/3d-home-tour">3D Home Tour</a> and try layout presets room by room.',
        ],
      },
      {
        kicker: 'An honest note',
        h2: 'Use renders to plan. Use real photos to list.',
        body: [
          'AI renders are a planning tool. Platforms and guests expect listing photos to show the place as it is, so photograph the finished rooms for your listing once the work is done. Use HomeSketch AI to decide what to buy and how to arrange it, then let the real result speak.',
        ],
      },
    ],
    steps: [
      ['Photograph each room', 'Straight-on photos in daylight give the most accurate results.'],
      ['Pick a direction', 'Choose a style that suits your guests, then lock a palette for the whole property.'],
      ['Test the shopping list', 'Drop real furniture into the room, compare versions, and buy only what works.'],
    ],
    faq: [
      ['Can I use AI images as my listing photos?', 'We recommend against it. Use the renders to plan and shop, then photograph the finished space. Listings should show what guests will actually get.'],
      ['I manage several units. Does it scale?', 'Yes. Your designs are saved in your history, and you can reuse the same style and palette across units for a consistent brand.'],
      ['Does it work for outdoor areas?', 'Yes. The exterior and garden tools redesign terraces, gardens, pool areas and facades from a photo.'],
      ['Is there a mobile app?', 'Yes. HomeSketch AI runs in any browser and has an Android app, so you can design on site.'],
    ],
    related: ['virtual-staging', 'ai-interior-design', 'furniture-visualizer', '3d-home-tour'],
    audience: 'Airbnb and short-term rental hosts',
  },

  // ───────────────────────────────────────────────────────────── 3
  {
    slug: 'virtual-staging',
    nav: 'Virtual staging',
    title: 'AI Virtual Staging for Real Estate | HomeSketch AI',
    description:
      'Virtually stage empty or dated rooms in seconds. Furnish, declutter and restyle listing photos with AI, with your own furniture and layout control.',
    kicker: 'AI virtual staging',
    h1: 'Virtual staging that <span class="em">follows your layout.</span>',
    lede:
      'Turn empty or dated rooms into furnished, styled spaces in seconds. Unlike one-click staging filters, HomeSketch AI lets you choose the furniture and drag it where it belongs, so the staged room makes sense to a buyer walking through it.',
    cta: { label: 'Stage a room free', href: '/tabs/build-room' },
    hero: { img: 'interior', alt: 'An empty unfinished room virtually staged as a furnished modern living room', caption: 'Empty room virtually staged in a warm minimalist style.' },
    facts: [
      ['For', 'Agents, photographers, sellers, developers'],
      ['Tools', 'Staging, decluttering, walls, floors, exteriors'],
      ['Control', 'Choose pieces and place them yourself'],
    ],
    sections: [
      {
        kicker: 'Why stage',
        h2: 'Empty rooms are hard to read',
        body: [
          'An empty room photographs small and cold, and buyers struggle to judge scale. Physical staging fixes that but costs time and money for every listing. Virtual staging gives buyers the same help: a sense of how the room lives, where the bed goes and how much space is left around the table.',
        ],
      },
      {
        kicker: 'What you can do',
        h2: 'Every staging job in one studio',
        bullets: [
          '<b>Stage empty rooms.</b> Furnish a vacant room in any of 20+ styles.',
          '<b>Place furniture yourself.</b> <a href="/furniture-arrangement">Sketch &amp; Place</a> lets you drag, resize and rotate each piece on the photo before rendering. Many staging tools cannot do this.',
          '<b>Declutter.</b> Paint over the owner&#39;s belongings with the <a href="/remove-objects-from-room-photo">object eraser</a> and get a clean room.',
          '<b>Show finishes.</b> Preview new wall colours or flooring to help buyers see past a dated surface.',
          '<b>Curb appeal.</b> Restyle the facade, driveway or garden with the exterior tools.',
          '<b>Show the whole home.</b> Turn the floor plan into an explorable 3D home with the experimental <a href="/3d-home-tour">3D Home Tour</a>.',
        ],
      },
      {
        kicker: 'Stage responsibly',
        h2: 'Help buyers imagine, never mislead them',
        body: [
          'Industry guidance is consistent: label virtually staged photos as such, keep an unstaged photo available, and never use staging to hide defects or add features the property does not have, such as a fireplace or a window. HomeSketch AI is built to keep the architecture of your photo and change the furnishing, which keeps you on the right side of that line. Check the rules of your market and listing platform.',
        ],
      },
    ],
    steps: [
      ['Upload the listing photo', 'Use a straight, well-lit photo of the room.'],
      ['Furnish and arrange', 'Pick a style, or add specific pieces and place them with Sketch &amp; Place.'],
      ['Export and label', 'Download the staged image and mark it as virtually staged in your listing.'],
    ],
    faq: [
      ['How long does staging a room take?', 'A render usually takes seconds. Arranging pieces with Sketch &amp; Place takes a minute or two more.'],
      ['Can I remove the current furniture first?', 'Yes. Use the object eraser to clear the room, then stage the empty result.'],
      ['Does it change walls or windows?', 'It is instructed not to. The AI keeps the architecture and the camera, and changes the furnishing and finishes you ask for.'],
      ['Do I need to disclose virtual staging?', 'In most markets, yes. Label staged photos and keep an unstaged version available.'],
    ],
    related: ['airbnb-interior-design', 'architects', 'ai-interior-design', '3d-home-tour'],
    audience: 'Real estate agents and property photographers',
  },

  // ───────────────────────────────────────────────────────────── 4
  {
    slug: 'interior-designers',
    nav: 'For interior designers',
    title: 'AI Tool for Interior Designers | HomeSketch AI',
    description:
      'Turn a site photo into concept renders in minutes. Test styles, palettes and the client&#39;s own furniture, and present options before you draw a thing.',
    kicker: 'For interior designers & home stylists',
    h1: 'Concepts in minutes, <span class="em">not days.</span>',
    lede:
      'The first meeting is where projects are won. HomeSketch AI turns the photos you take on a site visit into photoreal concept options, so you can show a client three directions in the time it used to take to describe one.',
    cta: { label: 'Try it on a project', href: '/tabs/build-room' },
    hero: { img: 'wall', alt: 'A bright living room with a tan leather sofa, used to test wall and finish options', caption: 'Test finishes, palettes and pieces on the real room.' },
    facts: [
      ['Starts from', 'Site photos, no 3D model needed'],
      ['Controls', 'Style, palette, lighting, fidelity'],
      ['Pieces', 'The client&#39;s own or catalogue items'],
    ],
    sections: [
      {
        kicker: 'Where it fits',
        h2: 'The concept stage, compressed',
        body: [
          'Mood boards explain a direction. A render of the client&#39;s own living room settles it. HomeSketch AI fits between the brief and the full design: take photos on site, generate a few directions that evening, and walk into the next meeting with images the client can react to.',
          'It does not replace your drawings, specifications or rendering software. It removes the slow part at the start, where nobody can quite picture the idea yet.',
        ],
      },
      {
        kicker: 'Built for real projects',
        h2: 'Controls designers ask for',
        bullets: [
          '<b>Place the client&#39;s pieces.</b> Photograph the heirloom armchair or the sofa they refuse to part with, cut it out automatically and place it in the new scheme.',
          '<b>Exact, balanced or creative.</b> Decide how strictly the render follows your layout, from a faithful placement study to a looser idea board.',
          '<b>Palettes and lighting.</b> Show the same room in daylight and in the evening, or in two palettes side by side.',
          '<b>Surface studies.</b> Change only the walls or only the flooring to compare finishes quickly.',
          '<b>Your own direction.</b> Go beyond the 20+ preset styles by describing the look in your own words.',
          '<b>Whole-home view.</b> For full projects, the experimental <a href="/3d-home-tour">3D Home Tour</a> turns the floor plan into a walkable 3D home.',
        ],
      },
    ],
    steps: [
      ['Shoot the site', 'Take straight-on photos of each room during the visit.'],
      ['Generate directions', 'Create two or three options per room with different styles or palettes.'],
      ['Present and refine', 'Show the before / after, collect feedback, and rerun with the client&#39;s choices.'],
    ],
    faq: [
      ['Can I present the renders to clients?', 'Yes. They work well as concept images. Treat them as visual direction, not as construction documents.'],
      ['Does it work with my CAD or SketchUp files?', 'HomeSketch AI works from photos and floor plan images rather than CAD files. Going the other way works: the free <a href="/floor-plan-maker">floor plan maker</a> exports DXF for your CAD program.'],
      ['How accurate is furniture placement?', 'In Sketch &amp; Place with exact fidelity, the AI keeps each piece where you put it, at the size you set, and matches it to the room&#39;s perspective and light.'],
    ],
    related: ['architects', 'furniture-visualizer', 'ai-interior-design', 'virtual-staging'],
    audience: 'Interior designers and home stylists',
  },

  // ───────────────────────────────────────────────────────────── 5
  {
    slug: 'architects',
    nav: 'For architects',
    title: 'AI Rendering for Architects | HomeSketch AI',
    description:
      'Fast concept renders for architects: restyle facades, test materials and furnish interiors from a photo, or turn a floor plan into a 3D home tour.',
    kicker: 'For architects & renovation studios',
    h1: 'Early-stage visuals, <span class="em">same afternoon.</span>',
    lede:
      'Before the model is built, clients need to see where a project is going. HomeSketch AI turns site photos into material, facade and interior studies in seconds, and turns a floor plan into a walkable 3D home, so feedback starts on day one.',
    cta: { label: 'Start a concept free', href: '/tabs/exterior-design' },
    hero: { img: 'exterior', alt: 'A neglected yard next to the same house redesigned with a lawn, terrace and pool', caption: 'Exterior study from a site photo: new landscape, terrace and pool.' },
    facts: [
      ['Exteriors', 'Facades, gardens, driveways, terraces'],
      ['Interiors', 'Furnishing, finishes, lighting moods'],
      ['3D', 'Floor plan to walkable 3D home (experimental)'],
    ],
    sections: [
      {
        kicker: 'Where it fits in practice',
        h2: 'For the questions that come before the model',
        body: [
          'Detailed rendering belongs late in a project, when the design is settled. The early questions are different: brick or render, a dark or light frame, what the courtyard could become. HomeSketch AI answers those from a phone photo, in seconds, so you can test options with a client before committing hours to a model.',
          'Use the renders for alignment and direction. Your drawings and production renders remain the reference.',
        ],
      },
      {
        kicker: 'Tools for architecture',
        h2: 'What you can study',
        bullets: [
          '<b>Facade and exterior.</b> Restyle elevations, cladding, roofs, entrances and landscaping from a site photo.',
          '<b>Gardens and outdoor rooms.</b> Lay out terraces, planting and pool areas.',
          '<b>Interiors.</b> Furnish a shell or a renovation in any style, with control over lighting and how closely the AI follows a placement.',
          '<b>Materials.</b> Swap wall and floor finishes to compare options quickly.',
          '<b>Floor plan to 3D.</b> Upload a plan and room photos, and the experimental <a href="/3d-home-tour">3D Home Tour</a> builds the home in 3D at real dimensions you can walk through.',
        ],
      },
    ],
    steps: [
      ['Capture the site', 'Photograph the facade, the garden or the interior shell.'],
      ['Study the options', 'Generate material and style alternatives, or furnish the interior.'],
      ['Align the client', 'Share before / after images and agree a direction before modelling.'],
    ],
    faq: [
      ['Is this a replacement for V-Ray or Twinmotion?', 'No. It is for fast, early concept visuals. Use your production tools for final, accurate renders.'],
      ['Can it start from a hand sketch?', 'It starts from photos and floor plan images. Sketch &amp; Place means placing furniture cut-outs on a room photo, not rendering a line drawing. To draw a plan from scratch, use the free <a href="/floor-plan-maker">floor plan maker</a>.'],
      ['How does the 3D Home Tour read a plan?', 'It reads room names, walls, doors and printed dimensions from a clear floor plan image. Plans with printed room sizes give the most accurate result. The feature is experimental.'],
    ],
    related: ['3d-home-tour', 'interior-designers', 'virtual-staging', 'ai-interior-design'],
    audience: 'Architects and renovation studios',
  },

  // ───────────────────────────────────────────────────────────── 6
  {
    slug: '3d-home-tour',
    group: 'tool',
    nav: '3D Home Tour',
    title: 'Floor Plan to 3D: Walk Through Your Home | HomeSketch AI',
    description:
      'Turn a 2D floor plan and room photos into a furnished 3D home you can walk through. Real dimensions, the same result every time, and free example homes to try.',
    kicker: '3D Home Tour · experimental',
    h1: 'Floor plan in. <span class="em">3D home out.</span>',
    lede:
      'Upload a floor plan and a few room photos. HomeSketch AI reads the rooms, walls, doors and dimensions, and builds the whole home in 3D, furnished, so you can orbit it from above or walk through it room by room.',
    cta: { label: 'Build a 3D tour', href: '/tabs/home-tour' },
    hero: { img: 'home-tour', w: 960, h: 644, alt: 'A blueprint floor plan of a two-bedroom apartment next to the same apartment as a furnished 3D model seen from above', caption: 'The plan sets the shape of the home. Photos set the look of each room.' },
    facts: [
      ['Input', 'Floor plan image + up to 6 room photos'],
      ['Output', 'Furnished 3D home, orbit and walk modes'],
      ['Status', 'Experimental, improving quickly'],
      ['Try it', '<a href="/tabs/home-tour/example-house">Walk through an example home</a>, no account needed'],
      ['Price', 'Your own home: with every <a href="/pricing">paid plan</a>. Example homes: free'],
    ],
    sections: [
      {
        kicker: 'How it reads your plan',
        h2: 'Built from your plan, at real size',
        body: [
          'The AI reads the floor plan the way a person would: room names, wall lines, door openings and the printed room sizes. Those numbers become the real dimensions of the 3D model, so a 3.6 × 4.0 m bedroom is built at 3.6 × 4.0 m. If the plan has no printed sizes, you can enter the total area instead.',
          'Room photos are optional but powerful. Add one or more per room and the AI matches each room&#39;s wall colour, floor and furniture to the photo. Rooms without a photo are furnished to suit their type.',
        ],
      },
      {
        kicker: 'Inside the tour',
        h2: 'Explore it like a real home',
        bullets: [
          '<b>Orbit or walk.</b> View the home from above like a dollhouse, or walk through it at eye level with a visitor figure.',
          '<b>Layout presets.</b> Try different furniture arrangements, including styles inspired by short-term rentals.',
          '<b>Colour palettes.</b> Restyle the whole home in one tap.',
          '<b>Side-by-side comparison.</b> Compare two layouts of the same home.',
          '<b>Your own artwork and photos.</b> Hang your art and keep the plan and photos one tap away.',
          '<b>Consistent results.</b> The same plan and the same photos give the same home every time.',
        ],
      },
      {
        kicker: 'Accuracy',
        h2: 'What it reads, and where it can slip',
        body: [
          'From the plan, the AI reads room names, walls, doors, windows, printed room sizes and the furniture symbols drawn on it; drawn furniture stays where the plan puts it. From each photo it reads the wall colour, the floor and the main pieces of furniture, and builds them to match.',
          'Where it can slip: very small rooms, and plans with two rooms of the same type, where a photo can be matched to the wrong one. Clear plans with printed sizes give the best results. The same plan and the same photos always give the same home, and an identical upload does not count again.',
        ],
      },
      {
        kicker: 'Who it is for',
        h2: 'Made for people who sell or plan spaces',
        body: [
          '<a href="/airbnb-interior-design">Airbnb hosts</a> use it to plan a whole property before furnishing it. <a href="/virtual-staging">Agents</a> use it to help buyers understand a layout. <a href="/architects">Architects</a> and <a href="/interior-designers">designers</a> use it to give clients a first walk-through before the detailed model exists.',
        ],
      },
    ],
    steps: [
      ['Upload the plan', 'A clear top-down plan works best. A listing screenshot is fine.'],
      ['Add room photos', 'Optional, up to 6. They set each room&#39;s colours, floor and furniture.'],
      ['Explore in 3D', 'Orbit, walk through, switch layouts and palettes, and compare versions.'],
    ],
    faq: [
      ['What kind of floor plan works best?', 'A clean, top-down plan with room names and printed sizes, such as a listing or agency plan. Hand-drawn or blurry plans are harder to read.'],
      ['Is it accurate to the centimetre?', 'It uses the printed dimensions, so room sizes follow the plan. Small details such as wall thickness are approximated. The feature is experimental.'],
      ['Do I need room photos?', 'No. Photos make each room look like the real one. Without them, rooms are furnished to suit their type.'],
      ['Does it run in the browser?', 'Yes. The tour runs in any modern browser, on desktop and mobile, and in the Android app.'],
      ['Can I try it without uploading anything?', 'Yes. Three furnished example homes are open to everyone, with no account: the <a href="/tabs/home-tour/showcase">sample home</a>, a <a href="/tabs/home-tour/example-apartment">city apartment</a> and a <a href="/tabs/home-tour/example-house">family house</a>.'],
      ['Is it free?', 'Walking through the example homes is free. 3D tours of your own home come with every paid plan: 2 a week on the weekly plan, 5 a month on the monthly and yearly plans.'],
      ['I don&#39;t have a floor plan. What now?', 'Draw one in the free <a href="/floor-plan-maker">floor plan maker</a>, export it as an image, and upload it here.'],
    ],
    related: ['floor-plan-maker', 'airbnb-interior-design', 'architects', 'virtual-staging'],
    audience: 'Hosts, agents, architects and designers',
  },

  // ───────────────────────────────────────────────────────────── 7
  {
    slug: 'furniture-visualizer',
    group: 'tool',
    nav: 'Furniture visualizer',
    title: 'Furniture Visualizer: See It in Your Room | HomeSketch AI',
    description:
      'See a sofa, bed or table in your own room before you buy it. Upload the product photo, place it on your room photo, and get a realistic render.',
    kicker: 'Furniture visualizer',
    h1: 'See it in your room <span class="em">before you buy it.</span>',
    lede:
      'Found a sofa online and not sure it works? Upload a photo of your room and a photo of the piece, and HomeSketch AI renders it into your room with matching perspective, light and shadows. With <a href="/furniture-arrangement">Sketch &amp; Place</a> you can also arrange several pieces exactly where you want them.',
    cta: { label: 'Try a piece free', href: '/tabs/replace' },
    hero: { img: 'replace', alt: 'A green velvet sofa rendered into a softly lit living room', caption: 'A product photo placed into a real room, with light and shadow matched.' },
    facts: [
      ['Pieces', 'One item, or up to 8 in a layout'],
      ['Sources', 'Your photos, store images, or the catalogue'],
      ['Background', 'Removed automatically from product photos'],
    ],
    sections: [
      {
        kicker: 'Two ways to visualize',
        h2: 'One piece, or a whole arrangement',
        body: [
          '<b>Swap one piece.</b> The furniture replacement tool takes your room photo and one product image and places the piece naturally, with realistic lighting and shadows.',
          '<b>Arrange several.</b> In <a href="/furniture-arrangement">Sketch &amp; Place</a>, add several pieces, drag each one into place, resize and rotate it, then render. Choose exact fidelity when you want the AI to respect your placement precisely.',
        ],
      },
      {
        kicker: 'Why it matters',
        h2: 'Fewer returns, better rooms',
        bullets: [
          '<b>Check the scale.</b> See if the sofa overwhelms the room or the table blocks the walkway.',
          '<b>Check the colour.</b> A green that looks perfect on a white product page can clash with your floor.',
          '<b>Compare options.</b> Try two or three candidates in the same spot before ordering.',
          '<b>Mix old and new.</b> Keep the pieces you own and see how the new ones sit next to them.',
        ],
      },
      {
        kicker: 'AR or a photo?',
        h2: 'When to use AR, and when a photo is better',
        body: [
          'Shop AR apps are good at one question: does it fit? They drop a 3D model at true size into the camera view. A photo render answers a different question: how will it look? It shows the piece with your floor, your walls and your light, as a picture you can compare, share and keep. Measure first, then use the render to choose between the options that fit.',
        ],
      },
      {
        kicker: 'Tips',
        h2: 'Getting the most realistic result',
        body: [
          'Use a straight-on photo of the room in daylight. For the furniture, a product photo on a plain or white background works best, one item per photo. In Sketch &amp; Place, background removal runs automatically when you add a piece.',
        ],
      },
    ],
    steps: [
      ['Add your room', 'Upload a photo of the room or pick a preset.'],
      ['Add the furniture', 'Upload product photos, or pick from the catalogue.'],
      ['Place and render', 'Position each piece, choose fidelity, and render the room.'],
    ],
    faq: [
      ['Can I use photos from a furniture store website?', 'Yes, product images work well, especially on plain backgrounds. Use them for your own planning.'],
      ['How many pieces can I add?', 'One in the furniture visualizer, and several in a Sketch &amp; Place layout.'],
      ['Will it keep the exact product?', 'The AI is instructed to keep each piece&#39;s shape, colour, material and proportions. Results are realistic previews, not product photography.'],
    ],
    related: ['furniture-arrangement', 'change-furniture-in-photo', 'ai-interior-design', 'virtual-staging'],
    audience: 'Homeowners and furniture shoppers',
  },
  ...FEATURE_PAGES,
];
