// One static page per studio tool (see docs/seo/SEO-STRATEGY.md §4). Same rules as pages.mjs:
// describe only what the tool really does today; no invented numbers, reviews or logos.
// `group: 'tool'` puts a page in the footer's "Tools" column.

export const FEATURE_PAGES = [
  // ───────────────────────────────────────────────────────────── Floor Plan Maker
  {
    slug: 'floor-plan-maker',
    group: 'tool',
    nav: 'Floor plan maker',
    title: 'Free Floor Plan Maker: Draw Plans to Scale | HomeSketch AI',
    description:
      'Draw a floor plan to scale in your browser, or describe your home and let AI draw it. Rooms, doors, 130+ symbols, several floors, a 3D view and DXF export.',
    kicker: 'Floor plan maker · free',
    h1: 'Draw a floor plan to scale, <span class="em">free, in your browser.</span>',
    lede:
      'HomeSketch AI&#39;s Floor Plan Maker is a free 2D plan editor with a 3D view. Add rooms and stretch their walls, drop in doors, windows, stairs and furniture, and every length and area is measured as you draw. Prefer to type? Describe the home in a sentence and the AI draws a first plan you can edit.',
    cta: { label: 'Start drawing free', href: '/tabs/floor-plan' },
    hero: { img: 'floor-plan', w: 960, h: 644, alt: 'A rough pencil floor plan on graph paper next to the same plan as a clean colour floor plan with furniture', caption: 'From a first idea to a clean plan, measured as you draw.' },
    facts: [
      ['Price', 'Free; draw without an account, sign in to save'],
      ['Symbols', '130+ furniture, kitchen, bathroom, outdoor, electrical and fire-safety symbols'],
      ['Export', 'PNG, PDF, SVG, DXF (CAD) and JSON'],
    ],
    sections: [
      {
        kicker: 'Draw or generate',
        h2: 'Start from a blank sheet or from a sentence',
        body: [
          'Drawing by hand works the way you expect: add a ready-made room and drag its walls, or click out the outline of an L-shaped room corner by corner. Rooms placed side by side snap together and share one partition. Doors and windows slide along the wall they belong to.',
          'Or open <b>Generate with AI</b> and write what you need, for example "a two-bedroom flat of 85 m² with a kitchen open to the living room and a balcony". The AI lays out the rooms, doors, windows and furniture, and the result is an ordinary plan you can change piece by piece. It understands metric and imperial sizes, several storeys and requests in English, French or Arabic.',
        ],
      },
      {
        kicker: 'Measured',
        h2: 'Every wall measured, every room sized',
        bullets: [
          '<b>Dimensions as you draw.</b> Wall lengths and room areas update live, in metres or feet.',
          '<b>Several floors.</b> Add storeys; the floor below shows as a dashed outline so walls and stairs line up.',
          '<b>3D view.</b> Switch to 3D at any time to check the layout from above.',
          '<b>Trace a picture.</b> Put an existing plan or a sketch under the sheet and draw over it at the right scale.',
          '<b>Saved plans.</b> Your last plan stays on the device; sign in to keep plans in your account and open them anywhere.',
        ],
      },
      {
        kicker: 'Next step',
        h2: 'From plan to a 3D home you can walk through',
        body: [
          'Export the plan as PNG, PDF or SVG for a listing or a client, or as DXF to continue in a CAD program. Want to see the home furnished? Upload the plan with a few room photos to the <a href="/3d-home-tour">3D Home Tour</a> and walk through it room by room.',
        ],
      },
    ],
    steps: [
      ['Add rooms', 'Place ready-made rooms or draw the outline; generate a first plan with AI if you like.'],
      ['Add doors and furniture', 'Doors, windows, stairs and 130+ symbols, all measured.'],
      ['Export or save', 'PNG, PDF, SVG or DXF, or save the plan to your account.'],
    ],
    faq: [
      ['Is the floor plan maker really free?', 'Yes. Drawing, the 3D view and every export are free, and you can draw without an account. An account is only needed to save plans and to use the AI generator.'],
      ['Can I export my plan to AutoCAD?', 'Yes. Export as DXF and open it in AutoCAD or any CAD program that reads DXF.'],
      ['Can the AI draw the plan for me?', 'Yes. Describe the home in a sentence or two (rooms, sizes, floors) and it draws a first plan you can edit. A free account can use its one free try on it; paid plans include more.'],
      ['Can I draw a house with several floors?', 'Yes. Add as many floors as you need; each one shows the floor below as a guide.'],
      ['Metric or imperial?', 'Both. Switch units in the settings; sizes typed in feet and inches are understood too.'],
    ],
    related: ['3d-home-tour', 'architects', 'ai-interior-design', 'furniture-arrangement'],
    audience: 'Homeowners, renovators, agents and architects',
  },

  // ───────────────────────────────────────────────────────────── Flooring
  {
    slug: 'flooring-visualizer',
    group: 'tool',
    nav: 'Flooring visualizer',
    title: 'Flooring Visualizer: New Floors in Your Room | HomeSketch AI',
    description:
      'Upload a photo of your room and see it with oak, herringbone, marble, tile, concrete or carpet. Furniture, walls and light stay as they are. Free to start.',
    kicker: 'Flooring visualizer',
    h1: 'See the new floor <span class="em">in your own room.</span>',
    lede:
      'Upload a photo of the room and pick a floor. HomeSketch AI lays the new material across every visible part of the floor, in the right perspective, with the room&#39;s own light and the shadows of your furniture, and leaves everything else exactly as it was.',
    cta: { label: 'Try a new floor free', href: '/tabs/flooring' },
    hero: { img: 'floor', alt: 'A bedroom with a dark wood floor and a row of floor material swatches', caption: 'One room, many floors: compare materials before you choose a shop.' },
    facts: [
      ['Materials', '12 ready looks, or describe your own'],
      ['Keeps', 'Walls, furniture, rugs, light and camera angle'],
      ['Brand', 'Not tied to one shop or product range'],
    ],
    sections: [
      {
        kicker: 'Why a photo of your room',
        h2: 'Shop visualizers show their products. This shows your options.',
        body: [
          'Flooring shops offer visualizers for their own catalogue. HomeSketch AI is not tied to a brand: try light oak against dark walnut, herringbone against large-format tile, or describe exactly what you have in mind ("wide grey-washed oak planks, matt"). Decide on the look first, then find the product.',
        ],
        bullets: [
          '<b>Woods:</b> light oak, dark walnut, herringbone parquet, bamboo.',
          '<b>Stone and tile:</b> white marble, limestone, grey tile, terracotta, encaustic cement tile, checkerboard.',
          '<b>Other:</b> polished concrete, wall-to-wall carpet, or your own description.',
        ],
      },
      {
        kicker: 'Tips',
        h2: 'Getting a realistic result',
        body: [
          'Stand in the doorway and hold the phone level, so the floor fills a good part of the picture. Daylight gives the most natural reflections. Rugs and furniture stay in place, and the new floor runs underneath them with real contact shadows.',
          'Want to change the walls too? Do the floor first, then use the <a href="/wall-paint-visualizer">wall visualizer</a> on the result.',
        ],
      },
    ],
    steps: [
      ['Upload the room', 'A photo of the room whose floor you want to change.'],
      ['Pick the floor', 'Choose one of 12 looks or describe your own.'],
      ['Compare', 'Drag the before / after slider, then try another material.'],
    ],
    faq: [
      ['Will my furniture change?', 'No. The AI is told to change only the floor and to keep walls, furniture, rugs and the camera angle as they are.'],
      ['Can I describe a specific floor?', 'Yes. Add your own words, such as plank width, colour or finish, on their own or on top of a ready look.'],
      ['Is the colour exact?', 'It is a realistic preview, not a colour-matched sample. Check the real product in daylight before ordering.'],
      ['Does it work for kitchens and bathrooms?', 'Yes. Tile, stone and concrete work well in wet rooms.'],
    ],
    related: ['wall-paint-visualizer', 'ai-interior-design', 'remove-objects-from-room-photo', 'virtual-staging'],
    audience: 'Homeowners and renovators',
  },

  // ───────────────────────────────────────────────────────────── Walls
  {
    slug: 'wall-paint-visualizer',
    group: 'tool',
    nav: 'Wall paint visualizer',
    title: 'Wall Paint & Wallpaper Visualizer | HomeSketch AI',
    description:
      'See paint colours, wallpaper, stone, brick or wood panelling on the walls of your own room. Upload a photo, pick a finish, keep everything else. Free to start.',
    kicker: 'Wall visualizer',
    h1: 'Try a new wall <span class="em">before you open the tin.</span>',
    lede:
      'Upload a photo of the room and choose a finish. HomeSketch AI repaints or reclads every visible wall in the right perspective and light, and keeps the floor, the ceiling, the trim and all your furniture exactly as they were.',
    cta: { label: 'Try a wall free', href: '/tabs/walls' },
    hero: { img: 'wall', alt: 'A bright living room with warm white walls, a leather sofa and a marble coffee table', caption: 'New walls, same room: furniture, floor and light stay put.' },
    facts: [
      ['Finishes', 'Paint colours, wallpaper, brick, marble, wood, concrete, stone'],
      ['Palette', 'Optional colour palette, or keep it simple'],
      ['Keeps', 'Floor, ceiling, trim, furniture and camera angle'],
    ],
    sections: [
      {
        kicker: 'More than paint',
        h2: 'Paint, wallpaper or a feature wall',
        body: [
          'Paint-brand visualizers show their own colour cards. HomeSketch AI shows any finish on your own walls: a calm sage green, a deep navy, warm terracotta, a geometric or floral wallpaper, exposed brick, marble, wood panelling, raw concrete or natural stone. Or describe it in your own words.',
        ],
      },
      {
        kicker: 'Tips',
        h2: 'Choosing a colour with your own photo',
        bullets: [
          '<b>Use the room&#39;s real light.</b> Photograph at the time of day you use the room most.',
          '<b>Compare two or three.</b> The same green reads very differently next to your floor and sofa.',
          '<b>Then check a sample.</b> The render is a realistic preview, not a colour-matched chip, so paint a test patch before buying litres.',
        ],
      },
    ],
    steps: [
      ['Upload the room', 'A photo where the walls are clearly visible.'],
      ['Pick a finish', 'Choose a look, add a palette if you like, or describe it.'],
      ['Compare', 'Slide between before and after, then try another.'],
    ],
    faq: [
      ['Will it change my furniture or floor?', 'No. Only the wall surfaces change; floor, ceiling, trim, windows and furniture are kept.'],
      ['Can I match a specific paint brand colour?', 'You can describe it or give a colour, but the result is a preview. Check a real sample before buying.'],
      ['Can I do just one accent wall?', 'Describe it in your own words, for example "only the wall behind the sofa in deep green". For precise single-object changes, the <a href="/change-furniture-in-photo">style edit tool</a> lets you brush over the exact area.'],
    ],
    related: ['flooring-visualizer', 'ai-interior-design', 'change-furniture-in-photo', 'interior-designers'],
    audience: 'Homeowners and renovators',
  },

  // ───────────────────────────────────────────────────────────── Exterior
  {
    slug: 'ai-exterior-design',
    group: 'tool',
    nav: 'AI exterior design',
    title: 'AI Exterior Home Design From a Photo | HomeSketch AI',
    description:
      'Redesign your house exterior from one photo: facade, materials, colours, lighting and front garden. Keeps the shape of your home. Free to start.',
    kicker: 'AI exterior design',
    h1: 'New facade, <span class="em">same house.</span>',
    lede:
      'Upload a photo of the outside of your home, choose the kind of building and a style, and HomeSketch AI redesigns the facade, materials, lighting and landscaping, keeping the roof line, the windows and the camera angle of your photo.',
    cta: { label: 'Redesign my exterior free', href: '/tabs/exterior-design' },
    hero: { img: 'exterior', alt: 'A run-down house with a cracked yard next to the same house redesigned with fresh white walls, a lawn and a pool', caption: 'The same house and camera, a new exterior.' },
    facts: [
      ['Buildings', 'Villa, house, apartment, townhouse, commercial, modern complex'],
      ['Styles', '12 exterior looks, from modern to farmhouse and Mediterranean'],
      ['Palette', 'Optional colour palette for walls, roof and accents'],
    ],
    sections: [
      {
        kicker: 'Curb appeal',
        h2: 'See the renovation before you get quotes',
        body: [
          'Repainting, new cladding or a new front garden are big decisions to make from a colour chip. HomeSketch AI shows them on your own house: a crisp modern facade, a warm Mediterranean villa, a farmhouse with board-and-batten siding, a minimalist white volume. Pick a colour palette to steer the walls, roof and front door.',
        ],
      },
      {
        kicker: 'Good to know',
        h2: 'A concept, not a building permit',
        body: [
          'The AI keeps the shape of the house and changes surfaces, materials, lighting and planting. It is a design concept to help you decide and to brief an architect or contractor, not a construction drawing. Check what your local rules allow before changing a facade.',
          'Only want to redo the garden? <a href="/ai-landscape-design">Garden design</a> keeps the house exactly as it is.',
        ],
      },
    ],
    steps: [
      ['Upload the photo', 'A clear daytime photo, taken straight on, with the whole building in view.'],
      ['Choose the building and style', 'Villa, house, apartment… then one of 12 looks.'],
      ['Compare', 'Slide between before and after, try another style or palette.'],
    ],
    faq: [
      ['Will it change the shape of my house?', 'It is told to keep the roof line, windows and camera angle and to change finishes, materials, lighting and landscaping.'],
      ['Which photo works best?', 'A sharp daytime photo taken from the street, straight on, with the whole building visible.'],
      ['Can I use it for a shop or an apartment block?', 'Yes. Pick commercial, apartment or modern complex as the building type.'],
    ],
    related: ['ai-landscape-design', 'virtual-staging', 'architects', 'ai-interior-design'],
    audience: 'Homeowners, agents and architects',
  },

  // ───────────────────────────────────────────────────────────── Garden
  {
    slug: 'ai-landscape-design',
    group: 'tool',
    nav: 'AI garden design',
    title: 'AI Garden & Landscape Design From a Photo | HomeSketch AI',
    description:
      'Upload a photo of your garden or yard and see it redesigned: planting, lawn, paths, paving, water and outdoor furniture. The house stays as it is.',
    kicker: 'AI garden design',
    h1: 'Your garden, <span class="em">redesigned from one photo.</span>',
    lede:
      'Upload a photo of your garden, patio or yard and pick a style. HomeSketch AI redesigns only the outdoor space: planting, lawn, paths, paving, water and outdoor furniture. Every building in the photo keeps its walls, roof, windows and colour.',
    cta: { label: 'Redesign my garden free', href: '/tabs/exterior-design?mode=garden' },
    hero: { img: 'garden', alt: 'A bare paved courtyard next to the same courtyard as a lush garden with stepping stones and an outdoor sofa', caption: 'Same courtyard, same walls: only the garden changes.' },
    facts: [
      ['Changes', 'Planting, lawn, paths, paving, water, furniture, lighting'],
      ['Keeps', 'The house and every building in the photo'],
      ['Palette', 'Optional colours for paving, cushions and flowers'],
    ],
    sections: [
      {
        kicker: 'Ideas you can see',
        h2: 'From bare yard to a garden you want to sit in',
        body: [
          'Try a tropical courtyard, a Mediterranean terrace, a calm Japanese garden or a modern lawn with clean paving, on the photo of your own outdoor space. The tool keeps the house untouched, so you judge the garden itself, not a different building.',
        ],
      },
      {
        kicker: 'Before you buy plants',
        h2: 'Check the plan against your climate',
        body: [
          'An AI render shows a look, not a planting plan. Before buying, check that the plants suit your climate zone, your soil and the sun the garden gets, and keep drainage and access in mind for paving.',
        ],
      },
    ],
    steps: [
      ['Upload the garden', 'Stand where you can see most of the garden.'],
      ['Pick a style', 'Choose a look and, if you like, a colour palette.'],
      ['Compare', 'Slide between before and after and try another style.'],
    ],
    faq: [
      ['Will it change my house?', 'No. Garden mode tells the AI to keep every building exactly as it is and to redesign only the ground around it.'],
      ['Does it work for a small balcony or patio?', 'Yes, as long as the floor of the space is visible in the photo.'],
      ['Can I redesign the house as well?', 'Use <a href="/ai-exterior-design">exterior design</a> for the facade, then garden mode on the result.'],
    ],
    related: ['ai-exterior-design', 'airbnb-interior-design', 'virtual-staging', 'ai-interior-design'],
    audience: 'Homeowners and hosts',
  },

  // ───────────────────────────────────────────────────────────── Sketch & Place
  {
    slug: 'furniture-arrangement',
    group: 'tool',
    nav: 'Furniture arrangement',
    title: 'Arrange Your Own Furniture on a Room Photo | HomeSketch AI',
    description:
      'Paste photos of your own furniture onto a photo of your room, move and resize each piece, and get a realistic render with everything where you put it.',
    kicker: 'Sketch & Place',
    h1: 'Your furniture, <span class="em">exactly where you put it.</span>',
    lede:
      'Add a photo of your room and photos of the pieces you own or plan to buy. Drag each one into place, resize and rotate it, and HomeSketch AI renders the room with your layout, your pieces and the room&#39;s own light.',
    cta: { label: 'Arrange a room free', href: '/tabs/sketch' },
    hero: { img: 'sketch', w: 960, h: 644, alt: 'A marker sketch of an armchair drawn in an empty room next to the same room with the real leather armchair', caption: 'Placed by you, rendered for real.' },
    facts: [
      ['Pieces', 'Your own photos or the built-in catalogue'],
      ['Background', 'Removed from product photos automatically'],
      ['Control', 'Fidelity (exact, balanced, creative) and lighting'],
    ],
    sections: [
      {
        kicker: 'Why your own layout',
        h2: 'Style filters guess. This follows your plan.',
        body: [
          'One-click redesigns choose the furniture for you. Sketch &amp; Place is for when you already know the pieces: the sofa you own, the armchair in your basket, the table you saw in a shop. Place them where they will really go, check the walkway and the scale, and render.',
        ],
        bullets: [
          '<b>Exact, balanced or creative.</b> Choose how strictly the render follows your placement.',
          '<b>Lighting.</b> Keep the photo&#39;s light, or switch to daylight, golden hour or evening.',
          '<b>Clean cut-outs.</b> Product backgrounds are removed when you add a piece.',
        ],
      },
      {
        kicker: 'One piece only?',
        h2: 'Just checking one sofa?',
        body: [
          'The <a href="/furniture-visualizer">furniture visualizer</a> takes one product photo and places it for you. Use Sketch &amp; Place when you want several pieces, or a specific arrangement.',
        ],
      },
    ],
    steps: [
      ['Add the room', 'Upload a photo of the room as it is.'],
      ['Add and place pieces', 'Paste product photos, drag, resize and rotate each one.'],
      ['Render', 'Pick fidelity and lighting, then render the room.'],
    ],
    faq: [
      ['Can I use photos from a shop website?', 'Yes. Product photos on plain backgrounds work best, one piece per photo. Use them for your own planning.'],
      ['Will the pieces keep their look?', 'The AI is told to keep each piece&#39;s shape, colour and material. Results are realistic previews, not product photography.'],
      ['Does it work on an empty room?', 'Yes. Empty rooms are ideal for planning a full layout.'],
    ],
    related: ['furniture-visualizer', 'ai-interior-design', 'virtual-staging', 'interior-designers'],
    audience: 'Homeowners, furniture shoppers and designers',
  },

  // ───────────────────────────────────────────────────────────── Cleanup
  {
    slug: 'remove-objects-from-room-photo',
    group: 'tool',
    nav: 'Remove objects',
    title: 'Remove Objects From a Room Photo With AI | HomeSketch AI',
    description:
      'Brush over clutter, cables or old furniture in a room photo and the AI removes it, rebuilding the floor and walls behind. Made for interiors and listings.',
    kicker: 'Object eraser',
    h1: 'Brush it away. <span class="em">The room fills itself in.</span>',
    lede:
      'Paint over what you want gone: a pile of boxes, cables, a dated chair, a bin in the corner. HomeSketch AI removes it and rebuilds what was behind, continuing the floor, the walls and the light so the edit does not show.',
    cta: { label: 'Clean up a photo free', href: '/tabs/cleanup' },
    hero: { img: 'cleanup', alt: 'A tidy living room with art on a blue wall, a fur sofa and round wooden tables', caption: 'Clutter gone, room intact.' },
    facts: [
      ['How', 'Paint over the objects with an adjustable brush'],
      ['Rebuilds', 'Floor, walls, rugs and light behind the object'],
      ['Made for', 'Room photos, listing photos, before a redesign'],
    ],
    sections: [
      {
        kicker: 'Uses',
        h2: 'A clean room in a few strokes',
        bullets: [
          '<b>Before a redesign.</b> Clear the old furniture, then redesign or <a href="/virtual-staging">stage</a> the empty room.',
          '<b>Listing photos.</b> Remove personal items and everyday clutter.',
          '<b>Planning.</b> See the room without the piece you are thinking of getting rid of.',
        ],
      },
      {
        kicker: 'Honest listings',
        h2: 'Tidy, not misleading',
        body: [
          'Removing clutter is normal. Removing defects is not: never hide damp, cracks or anything a buyer or guest would need to know. When a listing photo has been edited, say so where your market or platform asks for it.',
        ],
      },
    ],
    steps: [
      ['Upload the photo', 'Any room photo.'],
      ['Paint over objects', 'Brush over everything you want removed; adjust the brush size.'],
      ['Remove', 'The AI rebuilds the background. Compare before and after.'],
    ],
    faq: [
      ['Can it empty a whole room?', 'It removes whatever you brush over. The larger the area, the more the AI has to rebuild behind it, so for a fully furnished room, clearing it in a few passes usually looks cleaner.'],
      ['What if part of the object is left?', 'Paint a little beyond its edges, including its shadow, and run it again on the result.'],
      ['Can I then add new furniture?', 'Yes. Take the cleaned photo into <a href="/furniture-arrangement">Sketch &amp; Place</a> or <a href="/ai-interior-design">Interior Design</a>.'],
    ],
    related: ['virtual-staging', 'change-furniture-in-photo', 'airbnb-interior-design', 'furniture-arrangement'],
    audience: 'Agents, hosts and homeowners',
  },

  // ───────────────────────────────────────────────────────────── Style Edit
  {
    slug: 'change-furniture-in-photo',
    group: 'tool',
    nav: 'Change one object',
    title: 'Change One Object in a Room Photo With AI | HomeSketch AI',
    description:
      'Brush over one object in your room photo, like a sofa, table or rug, and describe what it should become. Everything else in the photo stays the same.',
    kicker: 'Style edit',
    h1: 'Change one thing. <span class="em">Keep everything else.</span>',
    lede:
      'Brush over a single object in the photo, such as the sofa, the coffee table or the rug, and say what it should become: "a round travertine coffee table", "the same sofa in rust velvet". Or upload a photo of the piece you want. Only the painted area changes.',
    cta: { label: 'Edit a photo free', href: '/tabs/style-transfer' },
    hero: { img: 'replace', alt: 'A green velvet two-seat sofa in a softly lit living room', caption: 'One piece changed; the room around it untouched.' },
    facts: [
      ['Select', 'Brush over the object to change'],
      ['Describe', 'Words, a reference photo, or both'],
      ['Keeps', 'Everything outside the painted area'],
    ],
    sections: [
      {
        kicker: 'Precise edits',
        h2: 'When a full redesign is too much',
        body: [
          'A whole-room restyle is great for new ideas, but often you only want to answer one question: what if the sofa were green? What if the table were stone? Style edit changes exactly the area you paint and leaves the rest of the photo alone, so you compare like with like.',
        ],
        bullets: [
          '<b>Colour and material.</b> "The same armchair in caramel leather."',
          '<b>A different piece.</b> "A round oak dining table for four."',
          '<b>From a photo.</b> Upload the product you are considering as the reference.',
        ],
      },
    ],
    steps: [
      ['Upload the room', 'A photo of the room as it is.'],
      ['Paint the object', 'Brush over the piece you want to change.'],
      ['Describe and render', 'Type what it should become or add a reference photo.'],
    ],
    faq: [
      ['How is this different from removing an object?', 'The <a href="/remove-objects-from-room-photo">object eraser</a> removes the object and fills in the background; style edit replaces it with something new.'],
      ['Can I change walls or floors this way?', 'For whole surfaces use the <a href="/wall-paint-visualizer">wall</a> or <a href="/flooring-visualizer">flooring</a> visualizer; style edit is for objects and small areas.'],
      ['Will the new piece match the light?', 'Yes. The AI renders it with the light, perspective and shadows of the original photo.'],
    ],
    related: ['remove-objects-from-room-photo', 'furniture-visualizer', 'wall-paint-visualizer', 'ai-interior-design'],
    audience: 'Homeowners, designers and furniture shoppers',
  },
];
