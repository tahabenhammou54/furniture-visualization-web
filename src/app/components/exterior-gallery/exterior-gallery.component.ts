import { Component, EventEmitter, Input, Output, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PresetRoom } from '../../models/generation.model';
import { stock } from '../../models/stock-images';
import { IonIcon } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { checkmark } from 'ionicons/icons';

// Preset exteriors. Every photo was verified (HTTP 200 + matches its category).
// Strings are Unsplash ids, numbers are Pexels ids — see models/stock-images.ts.
const x = (id: string, name: string, category: PresetRoom['category'], src: string | number): PresetRoom =>
  ({ id, name, category, ...stock(src) });

export const PRESET_EXTERIORS: PresetRoom[] = [
  // --- BUILDINGS ---
  x('building-1', 'White Modern House', 'buildings', '1523217582562-09d0def993a6'),
  x('building-2', 'Pool Villa', 'buildings', '1613490493576-7fde63acd811'),
  x('building-3', 'Contemporary Villa', 'buildings', '1600596542815-ffad4c1539a9'),
  x('building-4', 'Modern House at Dusk', 'buildings', '1600585154340-be6161a56a0c'),
  x('building-5', 'Timber Modern House', 'buildings', '1600607688969-a5bfcd646154'),
  x('building-6', 'Dark Facade House', 'buildings', '1600585154526-990dced4db0d'),
  x('building-7', 'Porch Farmhouse', 'buildings', '1570129477492-45c003edd2be'),
  x('building-8', 'Craftsman Home', 'buildings', '1568605114967-8130f3a36994'),
  x('building-9', 'Classic Gable House', 'buildings', '1583608205776-bfd35f0d9f83'),
  x('building-10', 'Suburban Home', 'buildings', '1592595896551-12b371d546d5'),
  x('building-11', 'Apartment Block', 'buildings', '1545324418-cc1a3fa10c00'),
  x('building-12', 'Townhouses', 'buildings', '1464082354059-27db6ce50048'),
  x('building-13', 'White Apartment Facade', 'buildings', 37177848),
  x('building-14', 'Balcony Apartments', 'buildings', 28470532),

  // --- GARDENS ---
  x('garden-1', 'Backyard Lawn', 'gardens', 17240696),
  x('garden-2', 'Garden Patio', 'gardens', 8288955),
  x('garden-3', 'Covered Terrace', 'gardens', 7546775),
  x('garden-4', 'Round Patio', 'gardens', 15369750),
  x('garden-5', 'Deck & Garden', 'gardens', 39863610),
  x('garden-6', 'Paved Courtyard', 'gardens', 25972319),
  x('garden-7', 'Zen Gravel Garden', 'gardens', 35145768),
  x('garden-8', 'Stone Garden', 'gardens', 17158016),
  x('garden-9', 'Temple Rock Garden', 'gardens', 33560418),
  x('garden-10', 'Pool Garden', 'gardens', '1576013551627-0cc20b96c2a7'),
  x('garden-11', 'Rose Path', 'gardens', '1585320806297-9794b3e4eeae'),
  x('garden-12', 'Mediterranean Patio', 'gardens', '1532323544230-7191fd51bc1b'),
];

@Component({
  selector: 'app-exterior-gallery',
  standalone: true,
  imports: [CommonModule, IonIcon],
  templateUrl: './exterior-gallery.component.html',
})
export class ExteriorGalleryComponent implements OnInit {
  @Input() selectedPhotoId: string | null = null;
  @Output() photoSelected = new EventEmitter<PresetRoom>();

  items = signal<PresetRoom[]>([]);
  activeFilter = signal<string>('all');

  readonly filters = [
    { id: 'all',      label: 'All'       },
    { id: 'buildings', label: 'Buildings' },
    { id: 'gardens',  label: 'Gardens'   },
  ];

  constructor() {
    addIcons({ checkmark });
  }

  ngOnInit(): void {
    this.items.set(PRESET_EXTERIORS);
  }

  countFor(id: string): number {
    return id === 'all' ? this.items().length : this.items().filter((i) => i.category === id).length;
  }

  get filteredItems(): PresetRoom[] {
    const filter = this.activeFilter();
    if (filter === 'all') return this.items();
    return this.items().filter(i => i.category === filter);
  }

  selectItem(item: PresetRoom): void {
    this.photoSelected.emit(item);
  }

  setFilter(filterId: string): void {
    this.activeFilter.set(filterId);
  }
}
