import { stock } from './stock-images';

export type RoomType = 'living' | 'bedroom' | 'kitchen' | 'office' | 'dining' | 'outdoor' | 'bathroom' | 'entryway' | 'laundry' | 'home-office' | 'study' | 'gaming' | 'coffee-shop' | 'attic' | 'other';

export interface RoomTypeOption {
  id: RoomType;
  label: string;
  icon: string;
}

export interface RoomStyle {
  id: string;
  name: string;
  emoji: string;
  description: string;
  colorHint: string; // tailwind bg class for visual swatch
  prompt: string;
  previewImgUrl: string;
}

export interface PresetFurniture {
  id: string;
  name: string;
  thumbnailUrl: string;
  /** Higher-resolution source sent to the AI (falls back to thumbnailUrl). */
  fullUrl?: string;
  style: string; // e.g. 'Modern', 'Scandinavian' - used for filtering
  category: 'seating' | 'tables' | 'storage' | 'beds' | 'lighting' | 'decor';
}

export interface SelectedFurnitureItem {
  id: string;
  name: string;
  file: File;
  previewUrl: string;
  isPreset: boolean;
}

export interface BuildRoomRequest {
  roomImage?: File;
  furnitureItems: File[];
  roomType: RoomType;
  styleId: string;
  styleName: string;
  stylePrompt: string;
  autoComplete: boolean;
  prompt?: string;
  userId: string;
}

/** `icon` is an ionicons name (registered by the page that renders it). */
export const ROOM_TYPE_OPTIONS: RoomTypeOption[] = [
  { id: 'living', label: 'Living Room', icon: 'tv-outline' },
  { id: 'bedroom', label: 'Bedroom', icon: 'bed-outline' },
  { id: 'kitchen', label: 'Kitchen', icon: 'flame-outline' },
  { id: 'bathroom', label: 'Bathroom', icon: 'water-outline' },
  { id: 'dining', label: 'Dining Room', icon: 'restaurant-outline' },
  { id: 'entryway', label: 'Entryway', icon: 'enter-outline' },
  { id: 'laundry', label: 'Laundry Room', icon: 'shirt-outline' },
  { id: 'office', label: 'Office', icon: 'briefcase-outline' },
  { id: 'home-office', label: 'Home Office', icon: 'laptop-outline' },
  { id: 'study', label: 'Study Room', icon: 'library-outline' },
  { id: 'gaming', label: 'Gaming Room', icon: 'game-controller-outline' },
  { id: 'coffee-shop', label: 'Coffee Shop', icon: 'cafe-outline' },
  { id: 'attic', label: 'Attic', icon: 'home-outline' },
  { id: 'other', label: 'Other', icon: 'ellipsis-horizontal-outline' },
];

export const ROOM_STYLES: RoomStyle[] = [
  {
    id: 'modern',
    name: 'Modern',
    emoji: '◻️',
    description: 'Sleek, high-contrast, and gallery-inspired',
    colorHint: 'bg-gray-200',
    prompt: 'Ultra-modern high-end interior, bold geometric architectural forms, high-contrast palette of charcoal and soft white, low-profile Italian designer furniture, floor-to-ceiling windows, polished concrete floors, indirect LED cove lighting, oversized abstract canvas art, 8k resolution, cinematic lighting.',
    previewImgUrl: 'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'cozy',
    name: 'Cozy',
    emoji: '☕',
    description: 'Warm layers, soft textures, and glow',
    colorHint: 'bg-orange-100',
    prompt: 'High-end cozy sanctuary, layered heavy-knit boucle and cashmere textiles, oversized plush cloud-style sectional, warm ambient glowing light from designer floor lamps, crackling modern linear fireplace, light oak wood accents, thick wool area rug, amber-toned photography, 8k ultra-detailed.',
    previewImgUrl: 'https://images.pexels.com/photos/19473771/pexels-photo-19473771.jpeg?auto=compress&cs=tinysrgb&w=400'
  },
  {
    id: 'christmas',
    name: 'Christmas',
    emoji: '🎄',
    description: 'Magical, nostalgic holiday glow',
    colorHint: 'bg-red-100',
    prompt: 'Magical luxury Christmas interior, 12-foot Balsam Fir tree with thousands of tiny warm-white fairy lights, gold and champagne glass ornaments, velvet stockings on a stone mantel, pine-scented garlands with eucalyptus, warm flickering candlelight, snowy window view, soft bokeh photography, 8k.',
    previewImgUrl: 'https://images.unsplash.com/photo-1543589077-47d81606c1bf?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'luxury',
    name: 'Luxury',
    emoji: '✨',
    description: 'High-end, elegant and opulent',
    colorHint: 'bg-yellow-100',
    prompt: 'Bespoke luxury penthouse design, book-matched Calacatta marble walls, brushed champagne gold hardware, velvet curved furniture, massive tiered crystal chandelier, inset silk rugs, Architectural Digest photography, opulent textures, grand scale, 8k.',
    previewImgUrl: 'https://images.unsplash.com/photo-1598928506311-c55ded91a20c?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'minimalist',
    name: 'Minimalist',
    emoji: '🤍',
    description: 'Zen-like, architectural purity',
    colorHint: 'bg-slate-100',
    prompt: 'High-end minimalist sanctuary, museum-quality negative space, seamless handle-less cabinetry, single statement designer lounge chair, limestone flooring, architectural soft shadows, strictly monochromatic warm-whites, hidden lighting, ultra-clean and serene, 8k.',
    previewImgUrl: 'https://images.unsplash.com/photo-1600573472592-401b489a3cdc?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'scandinavian',
    name: 'Scandinavian',
    emoji: '🦌',
    description: 'Nordic Hygge, light woods, and air',
    colorHint: 'bg-stone-100',
    prompt: 'Premium Scandinavian Hygge, pale ash wood furniture, Hans Wegner inspired chairs, white linen curtains, minimalist ceramic vase with dried branches, soft natural northern light, muted sage and cream palette, clean functional aesthetics, bright airy photography, 8k.',
    previewImgUrl: 'https://images.unsplash.com/photo-1556020685-ae41abfc9365?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'farmhouse',
    name: 'Farmhouse',
    emoji: '🌾',
    description: 'Modern rustic, shiplap, and charm',
    colorHint: 'bg-amber-100',
    prompt: 'Modern luxury farmhouse, soaring vaulted ceilings with reclaimed oak beams, white shiplap walls, oversized black-framed windows, large apron-front sink, linen-upholstered dining chairs, matte black iron hardware, cozy sophisticated rural aesthetic, 8k photorealistic.',
    previewImgUrl: 'https://images.unsplash.com/photo-1768486143865-342d8cc12c90?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'mid-century',
    name: 'Mid Century',
    emoji: '🕰️',
    description: 'Iconic 60s design, walnut and brass',
    colorHint: 'bg-orange-200',
    prompt: 'Authentic mid-century modern luxury, rich walnut wood paneling, Eames lounge chair, atomic-age brass Sputnik chandelier, geometric wool rug in burnt orange and teal, tapered furniture legs, sun-drenched 1960s Palm Springs vibe, iconic designer furniture, 8k.',
    previewImgUrl: 'https://images.unsplash.com/photo-1554995207-c18c203602cb?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'airbnb',
    name: 'Airbnb',
    emoji: '🧳',
    description: 'Trendy, photogenic, and boutique',
    colorHint: 'bg-teal-100',
    prompt: 'Boutique Airbnb style, highly curated photogenic corners, neon "good vibes" sign, gallery wall with abstract art, mix of velvet and rattan textures, trendy indoor fiddle leaf fig trees, bright "Instagrammable" professional photography, vibrant and welcoming, 8k.',
    previewImgUrl: 'https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'mediterranean',
    name: 'Mediterranean',
    emoji: '🌊',
    description: 'Ibiza villa, white stucco, sea tones',
    colorHint: 'bg-blue-100',
    prompt: 'Luxury Ibiza villa interior, hand-applied white lime-plaster walls, soft organic arched niches, terracotta Zellige tiles, heavy rustic wooden ceiling beams, woven esparto grass decor, azure blue accents, sun-drenched sunroom, Mediterranean high-end resort feel, 8k.',
    previewImgUrl: 'https://images.unsplash.com/photo-1532323544230-7191fd51bc1b?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'biophilic',
    name: 'Biophilic',
    emoji: '🌿',
    description: 'Nature-infused, jungle luxury',
    colorHint: 'bg-green-100',
    prompt: 'High-end biophilic architecture, indoor vertical living moss walls, integrated planters with tropical ferns, natural stone water feature, skylights pouring natural light, raw edge wood furniture, organic shapes, seamless connection to nature, fresh and oxygenated atmosphere, 8k.',
    previewImgUrl: 'https://images.pexels.com/photos/29236104/pexels-photo-29236104.jpeg?auto=compress&cs=tinysrgb&w=400'
  },
  {
    id: 'rustic',
    name: 'Rustic',
    emoji: '🪵',
    description: 'Mountain lodge, raw wood and stone',
    colorHint: 'bg-yellow-900',
    prompt: 'Modern luxury mountain lodge, massive dry-stack river stone fireplace, hand-hewn cedar log beams, thick faux-fur throws, heavy leather armchairs, wrought iron chandeliers, warm wood-fire glow, panoramic mountain views through glass, 8k ultra-realistic.',
    previewImgUrl: 'https://images.pexels.com/photos/8113036/pexels-photo-8113036.jpeg?auto=compress&cs=tinysrgb&w=400'
  },
  {
    id: 'zen',
    name: 'Zen',
    emoji: '🧘',
    description: 'Tranquil, balanced, and meditative',
    colorHint: 'bg-stone-200',
    prompt: 'Meditative Zen interior, low-profile black slate furniture, sand-colored walls, bamboo privacy screens, indoor bonsai focal point, soft diffused paper-filtered light, harmonious empty space, pebbles and water element, tranquil sanctuary, 8k resolution.',
    previewImgUrl: 'https://images.pexels.com/photos/11061867/pexels-photo-11061867.jpeg?auto=compress&cs=tinysrgb&w=400'
  },
  {
    id: 'japandi',
    name: 'Japandi',
    emoji: '🍵',
    description: 'Minimalist soul meets Nordic warmth',
    colorHint: 'bg-orange-50',
    prompt: 'Sophisticated Japandi aesthetic, raw unfinished light oak, Wabi-sabi principles, low-profile black ash furniture, textured plaster walls (Limewash), paper lantern pendant lights (Noguchi style), minimalist ceramic decor, soft natural daylight, serene and balanced, 8k.',
    previewImgUrl: 'https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'coastal',
    name: 'Coastal',
    emoji: '🐚',
    description: 'Hamptons breezy beach house',
    colorHint: 'bg-cyan-100',
    prompt: 'Hamptons luxury coastal style, crisp white linen slipcovered sofas, driftwood coffee table, jute and sisal rugs, coral and seashell decor, nautical navy blue pinstripe accents, bright breezy ocean air, sun-bleached wood floors, high-end beach house photography, 8k.',
    previewImgUrl: 'https://images.unsplash.com/photo-1505691938895-1758d7feb511?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'vintage',
    name: 'Vintage',
    emoji: '📻',
    description: 'Nostalgic charm and heirloom decor',
    colorHint: 'bg-rose-100',
    prompt: 'Elegant vintage revival, curated antique furniture with patina, floral silk wallpaper, ornate gilded mirrors, lace curtains, rich mahogany wood, nostalgic warm color palette, heirloom decor, beautifully layered and lived-in Victorian-inspired look, 8k.',
    previewImgUrl: 'https://images.pexels.com/photos/38768998/pexels-photo-38768998.jpeg?auto=compress&cs=tinysrgb&w=400'
  },
  {
    id: 'tropical',
    name: 'Tropical',
    emoji: '🌴',
    description: 'Bali resort, lush and exotic',
    colorHint: 'bg-lime-100',
    prompt: 'Ultra-luxury Bali resort interior, thatched Alang-Alang roofing, dark volcanic stone walls, lush exotic jungle indoor landscaping, oversized monsteras and palms, sunken floor lounge, glowing warm outdoor lanterns, exotic paradise vibe, 8k resolution.',
    previewImgUrl: 'https://images.unsplash.com/photo-1615529182904-14819c35db37?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'industrial',
    name: 'Industrial',
    emoji: '🏗️',
    description: 'New York loft, raw and edgy',
    colorHint: 'bg-zinc-300',
    prompt: 'Luxury New York loft industrial style, double-height ceilings, weathered red brick, matte black steel beams, cognac distressed leather sofa, reclaimed wood dining table, Edison bulb statement lighting, polished concrete floors, gritty yet high-end, 8k photorealistic.',
    previewImgUrl: 'https://images.unsplash.com/photo-1538688525198-9b88f6f53126?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'halloween',
    name: 'Halloween',
    emoji: '🎃',
    description: 'Spooky, festive, and eerie',
    colorHint: 'bg-orange-600',
    prompt: 'Sophisticated Halloween haunted manor, hundreds of glowing floating candles, real carved pumpkins with intricate faces, black lace textiles, gothic candelabras, mist and low-lying fog on the floor, eerie orange and purple ambient light, dark Victorian mystery, 8k.',
    previewImgUrl: 'https://images.pexels.com/photos/5435182/pexels-photo-5435182.jpeg?auto=compress&cs=tinysrgb&w=400'
  },
  {
    id: 'cartoon',
    name: 'Cartoon',
    emoji: '🎨',
    description: '3D Pixar-style, vibrant and playful',
    colorHint: 'bg-yellow-300',
    prompt: 'Stylized 3D cartoon interior, Pixar-style animation render, chunky rounded furniture proportions, vibrant saturated colors, soft plastic textures, glowing toy-like appearance, whimsical and high-quality 3D illustration, volumetric lighting, 8k.',
    previewImgUrl: 'https://images.unsplash.com/photo-1509909756405-be0199881695?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'medieval',
    name: 'Medieval',
    emoji: '🛡️',
    description: 'Gothic castle, stone and iron',
    colorHint: 'bg-stone-400',
    prompt: 'Epic Medieval castle hall, massive vaulted stone arches, roaring walk-in fireplace, long solid oak banquet table, wrought iron chandeliers with dripping wax candles, wall-hung tapestries, fur rugs, mysterious torchlight, Game of Thrones aesthetic, 8k.',
    previewImgUrl: 'https://images.pexels.com/photos/9899846/pexels-photo-9899846.jpeg?auto=compress&cs=tinysrgb&w=400'
  },
  {
    id: 'concrete',
    name: 'Concrete',
    emoji: '🧱',
    description: 'Brutalist, raw, and structural',
    colorHint: 'bg-gray-400',
    prompt: 'Architectural Brutalist interior, raw board-formed concrete walls, structural concrete beams, minimalist modular furniture in slate grey, massive glass windows, stark sunlight and deep shadows, industrial monochromatic masterpiece, 8k photorealistic.',
    previewImgUrl: 'https://images.unsplash.com/photo-1504384308090-c894fdcc538d?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'bohemian',
    name: 'Bohemian',
    emoji: '🧶',
    description: 'Artistic, botanical, and free-spirited',
    colorHint: 'bg-fuchsia-100',
    prompt: 'Luxury boho-chic interior, eclectic curated treasures, hand-woven Moroccan rugs, abundant indoor jungle of tropical plants, rattan hanging egg chair, colorful velvet floor cushions, warm sun-drenched photography, macrame art, artistic and vibrant, 8k.',
    previewImgUrl: 'https://images.unsplash.com/photo-1631679706909-1844bbd07221?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'baroque',
    name: 'Baroque',
    emoji: '👑',
    description: 'Gilded, dramatic, and royal',
    colorHint: 'bg-purple-200',
    prompt: 'Grand Baroque palace interior, 24k gold leaf ornate moldings, ceiling fresco paintings, deep crimson velvet upholstery, intricate marquetry furniture, dramatic chiaroscuro lighting, Versailles-inspired opulence, royal and theatrical, 8k.',
    previewImgUrl: 'https://images.unsplash.com/photo-1601392740426-907c7b028119?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'rainbow',
    name: 'Rainbow',
    emoji: '🌈',
    description: 'Pop-art, maximalist, and neon',
    colorHint: 'bg-pink-100',
    prompt: 'Vibrant Rainbow maximalist interior, Pop-art aesthetic, multicolored acrylic furniture, neon-lit bookshelves, bold clashing patterns, joyful energetic atmosphere, saturated candy colors, highly artistic and avant-garde, 8k.',
    previewImgUrl: 'https://images.unsplash.com/photo-1618220179428-22790b461013?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'cyberpunk',
    name: 'Cyberpunk',
    emoji: '🤖',
    description: 'Futuristic neon and tech-noir',
    colorHint: 'bg-indigo-900',
    prompt: 'High-tech Cyberpunk apartment, futuristic carbon fiber furniture, neon pink and cyan recessed LED strips, dark chrome surfaces, holographic decor elements, rain-streaked window view with city lights, cinematic sci-fi atmosphere, Unreal Engine 5 render style, 8k.',
    previewImgUrl: 'https://images.unsplash.com/photo-1616588589676-62b3bd4ff6d2?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'gothic',
    name: 'Gothic',
    emoji: '🦇',
    description: 'Moody Victorian Noir',
    colorHint: 'bg-black',
    prompt: 'Modern Gothic luxury, matte black walls with ornate molding, deep purple velvet wingback chairs, silver candelabras, ravens-wing black decor, mysterious atmospheric lighting, Victorian noir elegance, dramatic and sophisticated, 8k.',
    previewImgUrl: 'https://images.unsplash.com/photo-1617104678098-de229db51175?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'techno',
    name: 'Techno',
    emoji: '🎛️',
    description: 'Industrial club, lasers, and steel',
    colorHint: 'bg-blue-900',
    prompt: 'Berlin techno club aesthetic, industrial raw steel surfaces, strobing blue and white laser lights, minimalist black modular seating, Funktion-One speaker stacks, dark moody warehouse vibe, smoke and haze effect, underground nightlife vibe, 8k.',
    previewImgUrl: 'https://images.unsplash.com/photo-1563841930606-67e2bce48b78?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'creepy',
    name: 'Creepy',
    emoji: '🕸️',
    description: 'Abandoned, haunted, and chilling',
    colorHint: 'bg-slate-800',
    prompt: 'Chilling abandoned mansion interior, peeling lead paint, rotting floorboards, dust-covered grand piano, cobwebs over antique mirrors, unsettling long shadows, cold moonlight through broken windows, terrifying horror movie atmosphere, 8k.',
    previewImgUrl: 'https://images.pexels.com/photos/5422695/pexels-photo-5422695.jpeg?auto=compress&cs=tinysrgb&w=400'
  },
  {
    id: 'japanese',
    name: 'Japanese',
    emoji: '🏯',
    description: 'Traditional Washitsu and Tatami',
    colorHint: 'bg-red-50',
    prompt: 'Traditional Japanese Washitsu room, premium woven tatami flooring, handmade shoji sliding paper doors, low solid cedar wood table, zabuton floor cushions, tokonoma alcove with single scroll and flower, soft diffused paper lighting, extremely serene, 8k.',
    previewImgUrl: 'https://images.unsplash.com/photo-1490312278390-ab64016e0aa9?auto=format&fit=crop&w=400&q=80'
  },
{
    id: 'moroccan-style',
    name: 'Moroccan',
    emoji: '🇲🇦',
    description: 'Authentic Moroccan furniture and room design',
    colorHint: 'bg-orange-800',
    prompt: 'Professional Moroccan interior design. Transform this space into an authentic Moroccan room using traditional Moroccan furniture, carved wood tables, authentic seating, and Moroccan architectural influences. Every piece of furniture must be Moroccan style. Photorealistic, 8k.',
    previewImgUrl: 'https://images.pexels.com/photos/4906453/pexels-photo-4906453.jpeg?auto=compress&cs=tinysrgb&w=400'
  },
];

export const OUTDOOR_STYLES: RoomStyle[] = [
  {
    id: 'outdoor-modern',
    name: 'Modern',
    emoji: '◻️',
    description: 'Architectural, glass-heavy, and sharp',
    colorHint: 'bg-gray-200',
    prompt: 'Contemporary architectural masterpiece, cantilevered rooflines, floor-to-ceiling glass pivot doors, black basalt stone cladding, white smooth stucco, infinity edge pool with turquoise water, minimalist fire pit lounge, professional architectural evening photography, 8k.',
    previewImgUrl: 'https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'outdoor-retro',
    name: 'Retro',
    emoji: '📻',
    description: '1950s Americana, pastel and neon',
    colorHint: 'bg-yellow-100',
    prompt: 'Mid-century American Googie architecture, pastel pink and mint green facade, boomerang-shaped roof overhang, retro neon signage, classic 1950s vintage cars in driveway, desert palms, nostalgic retro-future aesthetic, Kodachrome photography style, 8k.',
    previewImgUrl: 'https://images.unsplash.com/photo-1570129477492-45c003edd2be?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'outdoor-christmas',
    name: 'Christmas',
    emoji: '🎄',
    description: 'Holiday magic and winter snow',
    colorHint: 'bg-red-100',
    prompt: 'Magical luxury Christmas exterior, thousands of warm-white LEDs tracing the roofline, professional outdoor light show, giant lit wreaths, snow-covered landscape, glowing interior lights through windows, festive holiday curb appeal, 8k cinematic.',
    previewImgUrl: 'https://images.pexels.com/photos/19544859/pexels-photo-19544859.jpeg?auto=compress&cs=tinysrgb&w=400'
  },
  {
    id: 'outdoor-cozy',
    name: 'Cozy',
    emoji: '☕',
    description: 'Storybook cottage and English garden',
    colorHint: 'bg-orange-100',
    prompt: 'Charming English storybook cottage, Cotswold stone walls, thatched roof, climbing pink roses and ivy, cobblestone path, warm glowing windows at dusk, lush perennial garden, inviting porch with wooden swings, 8k ultra-romantic.',
    previewImgUrl: 'https://images.unsplash.com/photo-1518780664697-55e3ad937233?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'outdoor-rustic',
    name: 'Rustic',
    emoji: '🪵',
    description: 'Timber-frame ranch and wilderness',
    colorHint: 'bg-amber-100',
    prompt: 'Luxury rustic ranch exterior, heavy timber-frame construction, rough-cut stone foundation, wrap-around porch, outdoor stone fireplace, rugged wilderness setting with pine trees, warm lantern lighting, high-end mountain architecture, 8k.',
    previewImgUrl: 'https://images.unsplash.com/photo-1449158743715-0a90ebb6d2d8?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'outdoor-farmhouse',
    name: 'Farmhouse',
    emoji: '🏡',
    description: 'Modern white farmhouse estate',
    colorHint: 'bg-stone-100',
    prompt: 'Modern luxury farmhouse exterior, crisp white board-and-batten siding, black metal standing seam roof, massive wrap-around porch with rocking chairs, symmetrical barn-style windows, manicured lawn with lavender, high-end rural estate, 8k.',
    previewImgUrl: 'https://images.unsplash.com/photo-1560184897-ae75f418493e?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'outdoor-minimalist',
    name: 'Minimalist',
    emoji: '⬜',
    description: 'Sculptural, pure, and desert-cool',
    colorHint: 'bg-neutral-100',
    prompt: 'Architectural minimalist exterior, pure white monolithic forms, flat roof, hidden gutters, single desert tree in a courtyard, gravel landscape with sculptural rocks, shadow-play on blank walls, ultra-modern and peaceful, 8k.',
    previewImgUrl: 'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'outdoor-tropical',
    name: 'Tropical',
    emoji: '🌴',
    description: 'Bali resort, lush and exotic',
    colorHint: 'bg-green-100',
    prompt: 'Ultra-luxury Bali resort exterior, thatched Alang-Alang roofing, dark volcanic stone walls, lush exotic jungle landscaping, oversized monsteras and palms, sunken poolside lounge, glowing warm outdoor lanterns, exotic paradise vibe, 8k resolution.',
    previewImgUrl: 'https://images.unsplash.com/photo-1540541338287-41700207dee6?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'outdoor-luxury',
    name: 'Luxury',
    emoji: '💎',
    description: 'Grand estate, manicured and elite',
    colorHint: 'bg-yellow-50',
    prompt: 'Grand European estate facade, limestone walls, symmetrical formal gardens, white marble fountain, dramatic architectural uplighting, high-end designer outdoor kitchen, Bentley-level luxury, crisp sunset lighting, 8k ultra-detailed.',
    previewImgUrl: 'https://images.unsplash.com/photo-1613977257363-707ba9348227?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'outdoor-mediterranean',
    name: 'Mediterranean',
    emoji: '🏛️',
    description: 'Tuscan villa, olive trees, and sun',
    colorHint: 'bg-orange-50',
    prompt: 'Luxury Tuscan villa facade, warm ochre stucco walls, terracotta tile roof, arched stone loggias, climbing purple bougainvillea, century-old olive trees, wrought iron balconies, sun-drenched Italian countryside, 8k photorealistic.',
    previewImgUrl: 'https://images.unsplash.com/photo-1533104816931-20fa691ff6ca?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'outdoor-midcentury',
    name: 'Midcentury',
    emoji: '🕰️',
    description: 'Palm Springs chic, desert and glass',
    colorHint: 'bg-teal-50',
    prompt: 'Iconic Palm Springs mid-century exterior, low-slung roofline, decorative breeze blocks, bright orange front door, desert xeriscaping with cacti, swimming pool reflecting the sunset, retro-luxury aesthetic, 8k.',
    previewImgUrl: 'https://images.unsplash.com/photo-1416331108676-a22ccb276e35?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'outdoor-zen',
    name: 'Zen',
    emoji: '🪨',
    description: 'Japanese garden, moss and serenity',
    colorHint: 'bg-stone-50',
    prompt: 'Traditional Japanese garden exterior, raked white sand (Karesansui), aged bonsai trees, moss-covered granite lanterns, dark Shou Sugi Ban wood facade, koi pond with wooden bridge, extremely peaceful and balanced, 8k.',
    previewImgUrl: 'https://images.pexels.com/photos/33560418/pexels-photo-33560418.jpeg?auto=compress&cs=tinysrgb&w=400'
  }
];

// Preset furniture catalogue. Every photo was verified (HTTP 200 + shows the
// named piece). Strings are Unsplash ids, numbers are Pexels ids.
const f = (id: string, name: string, category: PresetFurniture['category'], style: string, src: string | number): PresetFurniture =>
  ({ id, name, category, style, ...stock(src, 400, 1200) });

export const PRESET_FURNITURE: PresetFurniture[] = [
  // --- SEATING ---
  f('sofa-velvet', 'Velvet Modern Sofa', 'seating', 'Modern', '1555041469-a586c61ea9bc'),
  f('sofa-leather', 'Tan Leather Sofa', 'seating', 'Mid-Century', '1540574163026-643ea20ade25'),
  f('sofa-blue', 'Dusty Blue Sofa', 'seating', 'Scandinavian', '1484101403633-562f891dc89a'),
  f('sofa-chesterfield', 'Chesterfield Sofa', 'seating', 'Classic', '1573866926487-a1865558a9cf'),
  f('sofa-orange', 'Retro Orange Sofa', 'seating', 'Retro', '1567016432779-094069958ea5'),
  f('chair-tufted', 'Tufted Accent Chair', 'seating', 'Vintage', '1567538096630-e0c55bd6374c'),
  f('chair-mustard', 'Mustard Slipper Chair', 'seating', 'Mid-Century', '1616627547584-bf28cee262db'),
  f('chair-bergere', 'Carved Bergère Armchair', 'seating', 'Classic', '1601392740426-907c7b028119'),
  f('chair-swivel', 'Swivel Lounge Chair', 'seating', 'Minimalist', '1580480055273-228ff5388ef8'),
  f('chair-shell', 'White Shell Armchair', 'seating', 'Mid-Century', '1505843490538-5133c6c7d0e1'),
  f('chair-black', 'Black Dining Chair', 'seating', 'Scandinavian', '1592078615290-033ee584e267'),
  f('chair-upholstered', 'Upholstered Dining Chair', 'seating', 'Modern', '1598300042247-d088f8ab3a91'),
  f('stool-bar', 'Shell Bar Stool', 'seating', 'Mid-Century', '1581539250439-c96689b516dd'),
  f('stool-wood', 'Wooden Counter Stool', 'seating', 'Scandinavian', '1503602642458-232111445657'),

  // --- TABLES ---
  f('table-tray-pair', 'Round Tray Side Tables', 'tables', 'Scandinavian', 11507948),
  f('table-coffee-oak', 'Round Oak Coffee Table', 'tables', 'Japandi', 7607454),
  f('table-side-low', 'Low Wood Side Table', 'tables', 'Japandi', 7607464),
  f('table-dining-oak', 'Oak Dining Table', 'tables', 'Scandinavian', '1577140917170-285929fb55b7'),
  f('table-dining-round', 'Round Dining Set', 'tables', 'Modern', 6969827),
  f('table-console', 'Live-Edge Console', 'tables', 'Rustic', '1532372320572-cda25653a26d'),
  f('desk-oak', 'Oak Writing Desk', 'tables', 'Minimalist', '1611269154421-4e27233ac5c7'),
  f('desk-trestle', 'White Trestle Desk', 'tables', 'Scandinavian', 6000854),
  f('desk-hairpin', 'Hairpin Leg Desk', 'tables', 'Mid-Century', 11438347),

  // --- BEDS ---
  f('bed-oak-platform', 'Oak Platform Bed', 'beds', 'Japandi', '1617325247661-675ab4b64ae2'),
  f('bed-slatted', 'Slatted Wood Bed', 'beds', 'Scandinavian', 17219683),
  f('bed-pine-storage', 'Pine Storage Bed', 'beds', 'Rustic', 35430089),
  f('bed-low-platform', 'Low Platform Bed', 'beds', 'Minimalist', 11061867),
  f('bed-birch', 'Birch Frame Bed', 'beds', 'Scandinavian', 4499868),
  f('bed-linen', 'Linen Bed & Nightstand', 'beds', 'Cozy', 13327415),
  f('bed-hotel', 'Upholstered Headboard Bed', 'beds', 'Luxury', '1631049307264-da0ec9d70304'),
  f('bed-dark', 'Dark Upholstered Bed', 'beds', 'Luxury', '1617104678098-de229db51175'),

  // --- STORAGE ---
  f('shelf-wall', 'Wall-to-Wall Bookshelf', 'storage', 'Scandinavian', '1594620302200-9a762244a156'),
  f('wardrobe-walnut', 'Walnut Wardrobe', 'storage', 'Mid-Century', '1558997519-83ea9252edf8'),
  f('cabinet-floating', 'Floating Wall Cabinet', 'storage', 'Scandinavian', '1595428774223-ef52624120d2'),
  f('cabinet-rattan', 'Rattan Drawer Cabinet', 'storage', 'Bohemian', 11112749),
  f('sideboard-acacia', 'Acacia Sideboard', 'storage', 'Rustic', 11643074),
  f('dresser-vintage', 'Painted Vintage Dresser', 'storage', 'Vintage', 38768998),
  f('commode-carved', 'Carved Wood Commode', 'storage', 'Classic', 9899846),
  f('console-media', 'Walnut Media Console', 'storage', 'Modern', 12277013),
  f('wardrobe-built-in', 'Built-in Wardrobe', 'storage', 'Minimalist', 7005283),
  f('sideboard-white', 'White Sideboard', 'storage', 'Modern', '1618220048045-10a6dbdf83e0'),

  // --- LIGHTING ---
  f('lamp-floor-industrial', 'Industrial Floor Lamp', 'lighting', 'Industrial', '1507473885765-e6ed057f782c'),
  f('lamp-task', 'Black Task Lamp', 'lighting', 'Industrial', '1534105615256-13940a56ff44'),
  f('pendant-dome', 'Enamel Dome Pendant', 'lighting', 'Industrial', '1565814329452-e1efa11c5b89'),
  f('pendant-copper', 'Copper Pendant Cluster', 'lighting', 'Luxury', '1540932239986-30128078f3c5'),
  f('pendant-white', 'White Metal Pendant', 'lighting', 'Scandinavian', '1513506003901-1e6a229e2d15'),
  f('pendant-rattan', 'Rattan Drum Pendant', 'lighting', 'Bohemian', 3554241),
  f('lamp-floor-cone', 'Black Cone Floor Lamp', 'lighting', 'Modern', 19934344),
  f('lamp-floor-linen', 'Wood & Linen Floor Lamp', 'lighting', 'Japandi', 6633445),
  f('pendant-globe', 'Globe Linear Pendant', 'lighting', 'Mid-Century', 15029042),
  f('lamp-floor-multi', 'Multi-Arm Floor Lamp', 'lighting', 'Mid-Century', 8082674),
  f('lamp-floor-drum', 'Black Drum Floor Lamp', 'lighting', 'Modern', 41274515),

  // --- DECOR ---
  f('plant-monstera', 'Monstera Plant', 'decor', 'Biophilic', '1614594975525-e45190c55d0b'),
  f('plant-monstera-white', 'Monstera in White Pot', 'decor', 'Biophilic', 27022471),
  f('plant-fiddle', 'Fiddle Leaf Fig', 'decor', 'Biophilic', 11299541),
  f('mirror-strap', 'Leather Strap Mirror', 'decor', 'Scandinavian', 16237939),
  f('mirror-black', 'Black Round Mirror', 'decor', 'Modern', 5984747),
  f('mirror-cluster', 'Mirror Dot Cluster', 'decor', 'Modern', 6327533),
  f('mirror-rattan', 'Rattan Round Mirror', 'decor', 'Bohemian', 35798588),
  f('art-still-life', 'Still-Life Canvas', 'decor', 'Classic', '1579783902614-a3fb3927b6a5'),
];

export interface SurfaceEditRequest {
  roomImage: File;
  type: 'walls' | 'flooring';
  styleId: string;
  styleName: string;
  stylePrompt: string;
  customStyle?: string;
  palettePrompt?: string;
  userId: string;
}

export const WALL_STYLES: RoomStyle[] = [
  {
    id: 'wall-white',
    name: 'Pure White',
    emoji: '🤍',
    description: 'Crisp bright white paint finish',
    colorHint: 'bg-white',
    prompt: 'pure white smooth painted walls, bright and clean finish, timeless minimal look',
    previewImgUrl: 'https://images.unsplash.com/photo-1583847268964-b28dc8f51f92?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'wall-beige',
    name: 'Warm Beige',
    emoji: '🟤',
    description: 'Soft warm neutral paint',
    colorHint: 'bg-amber-100',
    prompt: 'warm beige painted walls, soft neutral earthy tone, cozy and welcoming atmosphere',
    previewImgUrl: 'https://images.unsplash.com/photo-1586023492125-27b2c045efd7?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'wall-sage',
    name: 'Sage Green',
    emoji: '🌿',
    description: 'Muted earthy green tone',
    colorHint: 'bg-green-200',
    prompt: 'sage green painted walls, muted earthy green, calming and nature-inspired tone',
    previewImgUrl: 'https://images.unsplash.com/photo-1616046229478-9901c5536a45?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'wall-navy',
    name: 'Navy Blue',
    emoji: '🔵',
    description: 'Deep rich blue statement wall',
    colorHint: 'bg-blue-900',
    prompt: 'deep navy blue painted walls, bold and dramatic statement color, sophisticated and moody',
    previewImgUrl: 'https://images.unsplash.com/photo-1615066390971-03e4e1c36ddf?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'wall-terracotta',
    name: 'Terracotta',
    emoji: '🏺',
    description: 'Warm earthy clay tones',
    colorHint: 'bg-orange-300',
    prompt: 'terracotta painted walls, warm earthy clay orange tone, Mediterranean and bohemian feel',
    previewImgUrl: 'https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'wall-brick',
    name: 'Exposed Brick',
    emoji: '🧱',
    description: 'Raw industrial red brick',
    colorHint: 'bg-red-400',
    prompt: 'exposed raw red brick walls, industrial loft aesthetic, rustic and textured surface',
    previewImgUrl: 'https://images.pexels.com/photos/7045322/pexels-photo-7045322.jpeg?auto=compress&cs=tinysrgb&w=400'
  },
  {
    id: 'wall-marble',
    name: 'Marble Cladding',
    emoji: '🏛️',
    description: 'Luxurious white marble panels',
    colorHint: 'bg-gray-100',
    prompt: 'luxury white marble cladding on walls, elegant veined marble panels, high-end and opulent finish',
    previewImgUrl: 'https://images.unsplash.com/photo-1758448755927-e5c5ae14790c?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'wall-wood',
    name: 'Wood Paneling',
    emoji: '🪵',
    description: 'Warm natural wood slats',
    colorHint: 'bg-amber-700',
    prompt: 'natural wood wall paneling, warm vertical wood slats, organic and Scandinavian inspired texture',
    previewImgUrl: 'https://images.unsplash.com/photo-1604014237800-1c9102c219da?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'wall-concrete',
    name: 'Raw Concrete',
    emoji: '🪨',
    description: 'Brutalist polished concrete',
    colorHint: 'bg-gray-400',
    prompt: 'raw polished concrete walls, brutalist industrial aesthetic, smooth grey textured finish',
    previewImgUrl: 'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'wall-geometric',
    name: 'Geometric Wallpaper',
    emoji: '🔷',
    description: 'Bold geometric patterned wallpaper',
    colorHint: 'bg-indigo-100',
    prompt: 'geometric patterned wallpaper on walls, bold modern shapes, contemporary designer wallcovering',
    previewImgUrl: 'https://images.unsplash.com/photo-1558591710-4b4a1ae0f04d?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'wall-floral',
    name: 'Floral Wallpaper',
    emoji: '🌸',
    description: 'Vintage botanical print wallpaper',
    colorHint: 'bg-rose-100',
    prompt: 'vintage floral botanical wallpaper, delicate botanical print pattern, romantic and classic wallcovering',
    previewImgUrl: 'https://images.unsplash.com/photo-1579783902614-a3fb3927b6a5?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'wall-stone',
    name: 'Stone Cladding',
    emoji: '🪨',
    description: 'Natural stacked stone texture',
    colorHint: 'bg-stone-400',
    prompt: 'natural stacked stone wall cladding, rustic textured stone finish, earthy and substantial look',
    previewImgUrl: 'https://images.unsplash.com/photo-1510798831971-661eb04b3739?auto=format&fit=crop&w=400&q=80'
  },
];

export const FLOOR_STYLES: RoomStyle[] = [
  {
    id: 'floor-oak',
    name: 'Light Oak',
    emoji: '🪵',
    description: 'Bright Scandinavian oak wood',
    colorHint: 'bg-amber-200',
    prompt: 'light oak hardwood flooring, bright natural wood grain, Scandinavian minimalist style',
    previewImgUrl: 'https://images.pexels.com/photos/7865621/pexels-photo-7865621.jpeg?auto=compress&cs=tinysrgb&w=400'
  },
  {
    id: 'floor-walnut',
    name: 'Dark Walnut',
    emoji: '🟫',
    description: 'Rich deep walnut hardwood',
    colorHint: 'bg-amber-900',
    prompt: 'dark rich walnut hardwood flooring, deep brown wood grain, luxurious and classic look',
    previewImgUrl: 'https://images.pexels.com/photos/9826455/pexels-photo-9826455.jpeg?auto=compress&cs=tinysrgb&w=400'
  },
  {
    id: 'floor-herringbone',
    name: 'Herringbone',
    emoji: '〽️',
    description: 'Classic herringbone parquet pattern',
    colorHint: 'bg-amber-300',
    prompt: 'herringbone parquet wood flooring, classic chevron pattern, sophisticated and timeless design',
    previewImgUrl: 'https://images.unsplash.com/photo-1616047006789-b7af5afb8c20?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'floor-marble',
    name: 'White Marble',
    emoji: '🏛️',
    description: 'Polished white Carrara marble',
    colorHint: 'bg-gray-50',
    prompt: 'polished white Carrara marble floor tiles, elegant veined marble surface, luxury and high-end finish',
    previewImgUrl: 'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'floor-terracotta',
    name: 'Terracotta Tile',
    emoji: '🟧',
    description: 'Warm Mediterranean clay tiles',
    colorHint: 'bg-orange-300',
    prompt: 'terracotta clay floor tiles, warm Mediterranean aesthetic, rustic handmade tile texture',
    previewImgUrl: 'https://images.unsplash.com/photo-1532323544230-7191fd51bc1b?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'floor-concrete',
    name: 'Polished Concrete',
    emoji: '🪨',
    description: 'Smooth industrial concrete',
    colorHint: 'bg-gray-400',
    prompt: 'polished smooth concrete flooring, industrial minimalist aesthetic, seamless grey surface',
    previewImgUrl: 'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'floor-grey-tile',
    name: 'Grey Porcelain',
    emoji: '⬜',
    description: 'Large format grey porcelain tiles',
    colorHint: 'bg-gray-300',
    prompt: 'large format grey porcelain floor tiles, clean and modern, matte grey finish with thin grout lines',
    previewImgUrl: 'https://images.pexels.com/photos/33197285/pexels-photo-33197285.jpeg?auto=compress&cs=tinysrgb&w=400'
  },
  {
    id: 'floor-carpet',
    name: 'Plush Carpet',
    emoji: '🟩',
    description: 'Soft thick pile carpet',
    colorHint: 'bg-stone-300',
    prompt: 'plush thick pile carpet flooring, soft and comfortable, cozy and luxurious texture',
    previewImgUrl: 'https://images.unsplash.com/photo-1598928636135-d146006ff4be?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'floor-limestone',
    name: 'Limestone',
    emoji: '🌕',
    description: 'Natural beige limestone tiles',
    colorHint: 'bg-yellow-100',
    prompt: 'natural limestone floor tiles, warm beige stone surface, Mediterranean villa aesthetic',
    previewImgUrl: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=400&q=80'
  },
  {
    id: 'floor-checkerboard',
    name: 'Checkerboard',
    emoji: '♟️',
    description: 'Classic black and white tiles',
    colorHint: 'bg-gray-900',
    prompt: 'classic black and white checkerboard floor tiles, retro vintage pattern, bold and graphic design',
    previewImgUrl: 'https://images.pexels.com/photos/36003289/pexels-photo-36003289.jpeg?auto=compress&cs=tinysrgb&w=400'
  },
  {
    id: 'floor-bamboo',
    name: 'Bamboo',
    emoji: '🎋',
    description: 'Eco-friendly bamboo flooring',
    colorHint: 'bg-lime-200',
    prompt: 'natural bamboo hardwood flooring, eco-friendly sustainable material, light warm green-tan tone',
    previewImgUrl: 'https://images.pexels.com/photos/8146213/pexels-photo-8146213.jpeg?auto=compress&cs=tinysrgb&w=400'
  },
  {
    id: 'floor-encaustic',
    name: 'Encaustic Tile',
    emoji: '🔶',
    description: 'Decorative patterned cement tiles',
    colorHint: 'bg-teal-200',
    prompt: 'decorative encaustic cement floor tiles, colorful geometric pattern, Moroccan-inspired artistic design',
    previewImgUrl: 'https://images.pexels.com/photos/29125650/pexels-photo-29125650.jpeg?auto=compress&cs=tinysrgb&w=400'
  },
];

// ── Colour palettes ─────────────────────────────────────────────────────────
// Each palette is four named colours with an interior-design role, so the AI
// gets an unambiguous brief (60 / 30 / 10 rule plus a trim/material tone).

export type PaletteRole = 'walls' | 'furniture' | 'accent' | 'trim';
export const PALETTE_ROLES: PaletteRole[] = ['walls', 'furniture', 'accent', 'trim'];
/** Share of the room each role should cover, shown on the swatch strip. */
export const PALETTE_ROLE_SHARE: Record<PaletteRole, number> = { walls: 60, furniture: 25, accent: 10, trim: 5 };

export interface PaletteColor { hex: string; name: string; }

export type PaletteFamily = 'neutral' | 'warm' | 'cool' | 'earthy' | 'pastel' | 'bold' | 'dark';

export interface ColorPalette {
  id: string;
  name: string;
  family: PaletteFamily;
  /** Exactly 4 colours, in PALETTE_ROLES order. */
  colors: PaletteColor[];
  /** Mood words added to the AI brief. */
  mood: string;
}

export const PALETTE_FAMILIES: { id: PaletteFamily | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'neutral', label: 'Neutral' },
  { id: 'warm', label: 'Warm' },
  { id: 'earthy', label: 'Earthy' },
  { id: 'cool', label: 'Cool' },
  { id: 'pastel', label: 'Pastel' },
  { id: 'bold', label: 'Bold' },
  { id: 'dark', label: 'Dark' },
];

const c = (hex: string, name: string): PaletteColor => ({ hex, name });

export const COLOR_PALETTES: ColorPalette[] = [
  // neutral
  { id: 'warm-linen', name: 'Warm Linen', family: 'neutral', mood: 'soft, calm, hotel-like',
    colors: [c('#EDE6DA', 'Linen'), c('#CDBBA0', 'Oat'), c('#8A6F55', 'Toffee'), c('#3B332B', 'Espresso')] },
  { id: 'gallery-white', name: 'Gallery White', family: 'neutral', mood: 'crisp, airy, minimal',
    colors: [c('#F6F5F1', 'Chalk'), c('#D9D6CF', 'Pebble'), c('#1F1F1F', 'Ink'), c('#B08D57', 'Brass')] },
  { id: 'nordic-light', name: 'Nordic Light', family: 'neutral', mood: 'bright Scandinavian, pale woods',
    colors: [c('#F3F1EC', 'Snow'), c('#C9C4BA', 'Fog'), c('#7A8B83', 'Lichen'), c('#C8A97E', 'Ash wood')] },
  { id: 'greige-stone', name: 'Greige Stone', family: 'neutral', mood: 'quiet luxury, layered tonal',
    colors: [c('#D8D2C8', 'Greige'), c('#A79E92', 'Stone'), c('#5E5850', 'Taupe'), c('#2B2A28', 'Graphite')] },

  // warm
  { id: 'terracotta-sun', name: 'Terracotta Sun', family: 'warm', mood: 'sun-baked Mediterranean',
    colors: [c('#F1E4D3', 'Plaster'), c('#C8794E', 'Terracotta'), c('#E3A63C', 'Saffron'), c('#5B3A29', 'Walnut')] },
  { id: 'golden-hour', name: 'Golden Hour', family: 'warm', mood: 'glowing, cosy evening light',
    colors: [c('#F4E6CC', 'Cream'), c('#D9A55B', 'Honey'), c('#B4532A', 'Rust'), c('#6B4A2E', 'Teak')] },
  { id: 'blush-clay', name: 'Blush Clay', family: 'warm', mood: 'soft romantic, modern boho',
    colors: [c('#F2E1D9', 'Blush'), c('#D4A391', 'Clay'), c('#9E5C4A', 'Cinnamon'), c('#D8C3A5', 'Rattan')] },

  // earthy
  { id: 'olive-grove', name: 'Olive Grove', family: 'earthy', mood: 'organic, grounded, natural',
    colors: [c('#E7E2D3', 'Parchment'), c('#8C8A5E', 'Olive'), c('#B98B5E', 'Cognac'), c('#4A3F33', 'Bark')] },
  { id: 'japandi-wood', name: 'Japandi Wood', family: 'earthy', mood: 'serene, wabi-sabi, natural oak',
    colors: [c('#ECE7DF', 'Rice paper'), c('#B9A487', 'Oak'), c('#4E5B4F', 'Moss'), c('#22201E', 'Charred wood')] },
  { id: 'desert-sand', name: 'Desert Sand', family: 'earthy', mood: 'warm minimal, adobe textures',
    colors: [c('#E9DCC7', 'Sand'), c('#C3A27C', 'Dune'), c('#8E5B3D', 'Canyon'), c('#2F2A25', 'Iron')] },

  // cool
  { id: 'coastal-blue', name: 'Coastal Blue', family: 'cool', mood: 'breezy seaside, washed linen',
    colors: [c('#F1F2EE', 'Seafoam white'), c('#9DB4C0', 'Harbour'), c('#2F5D7C', 'Deep sea'), c('#D9C7A7', 'Driftwood')] },
  { id: 'sage-calm', name: 'Sage Calm', family: 'cool', mood: 'fresh, restful, botanical',
    colors: [c('#E6E8DF', 'Mist'), c('#A9B59A', 'Sage'), c('#53684F', 'Fern'), c('#C9B79C', 'Natural oak')] },
  { id: 'arctic-slate', name: 'Arctic Slate', family: 'cool', mood: 'cool contemporary, crisp',
    colors: [c('#E9ECEE', 'Frost'), c('#A7B1B8', 'Slate'), c('#3E4C59', 'Storm'), c('#B7B9BB', 'Brushed steel')] },

  // pastel
  { id: 'candy-sky', name: 'Candy Sky', family: 'pastel', mood: 'playful, light, cheerful',
    colors: [c('#F7EFEA', 'Marshmallow'), c('#F2C6C2', 'Rose'), c('#AFCFC3', 'Mint'), c('#C7C2E0', 'Lilac')] },
  { id: 'lavender-haze', name: 'Lavender Haze', family: 'pastel', mood: 'dreamy, soft, romantic',
    colors: [c('#EFEAF2', 'Haze'), c('#CBBFD9', 'Lavender'), c('#8A7AA8', 'Iris'), c('#D9C8A9', 'Champagne')] },

  // bold
  { id: 'emerald-brass', name: 'Emerald & Brass', family: 'bold', mood: 'rich, art-deco, glamorous',
    colors: [c('#EFE9DD', 'Ivory'), c('#1E5B4A', 'Emerald'), c('#B8893B', 'Brass'), c('#2A2421', 'Ebony')] },
  { id: 'crimson-luxury', name: 'Crimson Luxury', family: 'bold', mood: 'dramatic, opulent',
    colors: [c('#EDE3D8', 'Silk'), c('#7E1F23', 'Crimson'), c('#C9A15A', 'Gold'), c('#2A1E1C', 'Mahogany')] },
  { id: 'cobalt-pop', name: 'Cobalt Pop', family: 'bold', mood: 'graphic, energetic, modern',
    colors: [c('#F4F3EF', 'Bright white'), c('#1F4FA3', 'Cobalt'), c('#F0A202', 'Marigold'), c('#151515', 'Jet')] },

  // dark
  { id: 'midnight-navy', name: 'Midnight Navy', family: 'dark', mood: 'moody, tailored, cocooning',
    colors: [c('#1E2A3A', 'Midnight'), c('#4A5A6E', 'Dusk'), c('#C58B4E', 'Copper'), c('#E7E1D6', 'Bone')] },
  { id: 'charcoal-ember', name: 'Charcoal Ember', family: 'dark', mood: 'dark, warm, intimate',
    colors: [c('#2B2928', 'Charcoal'), c('#5C4A3F', 'Smoked oak'), c('#C2562F', 'Ember'), c('#BFA98A', 'Suede')] },
];

/** Palette selection as stored by the pickers. */
export type PaletteChoice =
  | { kind: 'none' }
  | { kind: 'keep' }
  | { kind: 'surprise' }
  | { kind: 'preset'; id: string }
  | { kind: 'custom'; colors: string[] };

export const NO_PALETTE: PaletteChoice = { kind: 'none' };
export const DEFAULT_CUSTOM_PALETTE = ['#EDE6DA', '#A9B59A', '#C8794E', '#3B332B'];

const EXTERIOR_ROLE_BRIEF: Record<PaletteRole, string> = {
  walls: 'facade and main wall surfaces (about 60%)',
  furniture: 'roof, secondary cladding and outdoor furniture (about 25-30%)',
  accent: 'front door, shutters, planters and accents (about 10%)',
  trim: 'window frames, railings, gutters and trims',
};

/** A garden job keeps the building as it is, so the palette goes on the garden. */
const GARDEN_ROLE_BRIEF: Record<PaletteRole, string> = {
  walls: 'paving, paths and other large hard surfaces of the garden (about 60%)',
  furniture: 'outdoor furniture, cushions and parasols (about 25-30%)',
  accent: 'flowers, planters and garden accents (about 10%)',
  trim: 'garden lighting, edging and small details',
};

const ROLE_BRIEF: Record<PaletteRole, string> = {
  walls: 'walls, ceiling and other large surfaces (about 60%)',
  furniture: 'main furniture, upholstery and rugs (about 25-30%)',
  accent: 'accent pieces — cushions, art, decor, a single statement item (about 10%)',
  trim: 'trims, frames, legs, metal and wood details (small touches)',
};

/** Turns a palette choice into an explicit colour brief for the image model. */
export function buildPalettePrompt(choice: PaletteChoice, context: 'interior' | 'exterior' | 'garden' = 'interior'): string | undefined {
  const brief = context === 'garden' ? GARDEN_ROLE_BRIEF : context === 'exterior' ? EXTERIOR_ROLE_BRIEF : ROLE_BRIEF;
  switch (choice.kind) {
    case 'none':
    case 'keep':
      return choice.kind === 'keep'
        ? (context === 'garden'
          ? 'COLOUR PALETTE: keep the existing colours of the building and the garden as they are; only apply the chosen style through planting, materials and details.'
          : context === 'exterior'
          ? 'COLOUR PALETTE: keep the existing colours of the building as they are; only apply the chosen style through materials, landscaping and details.'
          : 'COLOUR PALETTE: keep the existing colours of the room surfaces as they are; only apply the chosen style through furniture, materials and decor.')
        : undefined;
    case 'surprise':
      return 'COLOUR PALETTE: choose an unexpected but harmonious designer palette (one dominant neutral, one supporting colour, one bold accent) that suits the chosen style.';
    case 'preset': {
      const p = COLOR_PALETTES.find((x) => x.id === choice.id);
      if (!p) return undefined;
      const lines = p.colors.map((col, i) => `${col.name} ${col.hex} for ${brief[PALETTE_ROLES[i]]}`);
      return `COLOUR PALETTE "${p.name}" (${p.mood}). Use these exact colours: ${lines.join('; ')}. Keep the hues faithful to the hex values and do not introduce other strong colours.`;
    }
    case 'custom': {
      const lines = choice.colors.slice(0, 4).map((hex, i) => `${hex.toUpperCase()} for ${brief[PALETTE_ROLES[i]]}`);
      return `COLOUR PALETTE (user defined). Use these exact colours: ${lines.join('; ')}. Keep the hues faithful to the hex values and do not introduce other strong colours.`;
    }
  }
}
