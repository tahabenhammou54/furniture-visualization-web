import { Component, EventEmitter, Input, Output, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonIcon } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { checkmark } from 'ionicons/icons';
import { PresetRoom } from '../../models/generation.model';
import { stock } from '../../models/stock-images';

// Preset rooms. Every photo was verified (HTTP 200 + matches its category).
// Strings are Unsplash ids, numbers are Pexels ids — see models/stock-images.ts.
const r = (id: string, name: string, category: PresetRoom['category'], src: string | number): PresetRoom =>
  ({ id, name, category, ...stock(src) });

export const PRESET_ROOMS: PresetRoom[] = [
  // --- LIVING ---
  r('living-1', 'Bright Open Living', 'living', '1600210492486-724fe5c67fb0'),
  r('living-2', 'Soft Grey Lounge', 'living', '1618221195710-dd6b41faaea6'),
  r('living-3', 'Reading Corner', 'living', '1586023492125-27b2c045efd7'),
  r('living-4', 'Luxe Living', 'living', '1598928506311-c55ded91a20c'),
  r('living-5', 'Warm Modern Living', 'living', '1554995207-c18c203602cb'),
  r('living-6', 'Plant-Filled Living', 'living', '1616486338812-3dadae4b4ace'),
  r('living-7', 'Sage Boho Living', 'living', '1616046229478-9901c5536a45'),
  r('living-8', 'Dark Sectional Den', 'living', '1550581190-9c1c48d21d6c'),
  r('living-9', 'Neutral Living', 'living', '1583847268964-b28dc8f51f92'),
  r('living-10', 'Boho Living', 'living', '1631679706909-1844bbd07221'),

  // --- BEDROOM ---
  r('bedroom-1', 'Warm Bedroom', 'bedroom', '1540518614846-7eded433c457'),
  r('bedroom-2', 'Hotel Bedroom', 'bedroom', '1631049307264-da0ec9d70304'),
  r('bedroom-3', 'Oak Platform Bedroom', 'bedroom', '1617325247661-675ab4b64ae2'),
  r('bedroom-4', 'White Bedroom', 'bedroom', '1588046130717-0eb0c9a3ba15'),
  r('bedroom-5', 'Dark Luxe Bedroom', 'bedroom', '1617104678098-de229db51175'),
  r('bedroom-6', 'Soft Grey Bedroom', 'bedroom', '1616594039964-ae9021a400a0'),
  r('bedroom-7', 'Boho Bedroom', 'bedroom', '1615874959474-d609969a20ed'),

  // --- KITCHEN ---
  r('kitchen-1', 'Marble Island Kitchen', 'kitchen', '1769326541248-5e09a8ace25b'),
  r('kitchen-2', 'Light Wood Kitchen', 'kitchen', '1759239572496-4ec13e7643d6'),
  r('kitchen-3', 'Farmhouse Kitchen', 'kitchen', '1768486143865-342d8cc12c90'),
  r('kitchen-4', 'Green Island Kitchen', 'kitchen', '1758240689297-d8613ca753f3'),
  r('kitchen-5', 'Graphite Kitchen', 'kitchen', '1600489000022-c2086d79f9d4'),
  r('kitchen-6', 'Black Marble Kitchen', 'kitchen', '1793905228745-958077009bb2'),
  r('kitchen-7', 'Minimal White Kitchen', 'kitchen', 19889115),

  // --- OFFICE ---
  r('office-1', 'Studio Desk', 'office', '1518455027359-f3f8164ba6bd'),
  r('office-2', 'Minimal Workspace', 'office', '1611269154421-4e27233ac5c7'),
  r('office-3', 'Navy Study', 'office', 7014764),
  r('office-4', 'Wood Desk Office', 'office', 11438347),
  r('office-5', 'Scandi Home Office', 'office', 6000854),
  r('office-6', 'Sunlit Office', 'office', 39383502),

  // --- BATHROOM ---
  r('bathroom-1', 'Spa Bathroom', 'bathroom', '1507652313519-d4e9174996dd'),
  r('bathroom-2', 'Dark Stone Bathroom', 'bathroom', '1600566752355-35792bedcfea'),
  r('bathroom-3', 'Bright Bathroom', 'bathroom', '1552321554-5fefe8c9ef14'),
  r('bathroom-4', 'Walk-in Shower', 'bathroom', '1584622650111-993a426fbf0a'),
  r('bathroom-5', 'Freestanding Tub', 'bathroom', '1620626011761-996317b8d101'),
  r('bathroom-6', 'Floating Vanity', 'bathroom', '1595515106969-1ce29566ff1c'),

  // --- DINING ---
  r('dining-1', 'Emerald Dining', 'dining', '1617806118233-18e1de247200'),
  r('dining-2', 'Navy Dining', 'dining', '1615066390971-03e4e1c36ddf'),
  r('dining-3', 'Open Plan Dining', 'dining', '1604578762246-41134e37f9cc'),
  r('dining-4', 'Classic Dining', 'dining', '1616486701797-0f33f61038ec'),
  r('dining-5', 'Round Table Dining', 'dining', 6969827),
  r('dining-6', 'Scandi Dining', 'dining', 19846386),
  r('dining-7', 'Modern Dining', 'dining', 34165826),

  // --- GAMING ---
  r('gaming-1', 'Neon Purple Setup', 'gaming', 38498457),
  r('gaming-2', 'Anime Battlestation', 'gaming', 33050959),
  r('gaming-3', 'Pink Glow Setup', 'gaming', 7858743),
  r('gaming-4', 'Teal Gaming Room', 'gaming', 13071304),
  r('gaming-5', 'RGB Gaming Room', 'gaming', '1616588589676-62b3bd4ff6d2'),
  r('gaming-6', 'Fluid Wall Setup', 'gaming', '1603481546238-487240415921'),
  r('gaming-7', 'Console Lounge', 'gaming', '1593305841991-05c297ba4575'),

  // --- EMPTY ---
  r('empty-1', 'Empty Long Room', 'empty', 7031599),
  r('empty-2', 'Empty Oak Room', 'empty', 7865621),
  r('empty-3', 'Empty Tiled Room', 'empty', 33197285),
  r('empty-4', 'Empty Brick Room', 'empty', 7045322),
  r('empty-5', 'Empty Loft Room', 'empty', 8146213),
  r('empty-6', 'Empty Bright Room', 'empty', '1722942721219-e679311d24c0'),
  r('empty-7', 'Empty Apartment', 'empty', '1721901950690-90d2df5385bd'),
];
@Component({
  selector: 'app-room-gallery',
  standalone: true,
  imports: [CommonModule, IonIcon],
  templateUrl: './room-gallery.component.html',
})
export class RoomGalleryComponent implements OnInit {
  @Input() selectedRoomId: string | null = null;
  @Output() roomSelected = new EventEmitter<PresetRoom>();

  rooms = signal<PresetRoom[]>([]);
  activeFilter = signal<string>('all');

  readonly filters = [
    { id: 'all', label: 'All' },
    { id: 'living', label: 'Living' },
    { id: 'bedroom', label: 'Bedroom' },
    { id: 'kitchen', label: 'Kitchen' },
    { id: 'office', label: 'Office' },
    { id: 'bathroom', label: 'Bathroom' },
    { id: 'dining', label: 'Dining' },
    { id: 'gaming', label: 'Gaming' },
    { id: 'empty', label: 'Empty' },
  ];

  constructor() {
    addIcons({ checkmark });
  }

  ngOnInit(): void {
    this.rooms.set(PRESET_ROOMS);
  }

  countFor(id: string): number {
    return id === 'all' ? this.rooms().length : this.rooms().filter((r) => r.category === id).length;
  }

  get filteredRooms(): PresetRoom[] {
    const filter = this.activeFilter();
    if (filter === 'all') return this.rooms();
    return this.rooms().filter((r) => r.category === filter);
  }

  selectRoom(room: PresetRoom): void {
    this.roomSelected.emit(room);
  }

  setFilter(filterId: string): void {
    this.activeFilter.set(filterId);
  }
}
