import {
  Component,
  EventEmitter,
  Input,
  Output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonIcon } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  addCircleOutline,
  closeCircle,
  sparklesOutline,
  imagesOutline,
  checkmark,
  cloudUploadOutline,
} from 'ionicons/icons';
import { SelectedFurnitureItem, PresetFurniture, PRESET_FURNITURE } from '../../models/build-room.model';
import { PhotoPickerComponent } from '../photo-picker/photo-picker.component';
import { TranslatePipe } from '../../pipes/translate.pipe';

type FurnitureMode = 'upload' | 'gallery';

@Component({
  selector: 'app-furniture-multi-upload',
  standalone: true,
  imports: [CommonModule, IonIcon, PhotoPickerComponent, TranslatePipe],
  templateUrl: './furniture-multi-upload.component.html',
  styleUrls: ['./furniture-multi-upload.component.scss'],
})
export class FurnitureMultiUploadComponent {
  @Input() autoComplete = true;
  /** Items the parent already holds, so the list survives going back a step. */
  @Input() set selected(list: SelectedFurnitureItem[] | null | undefined) {
    if (list && list !== this.items()) this.items.set(list);
  }
  @Input() maxItems = 5;
  @Output() itemsChanged = new EventEmitter<SelectedFurnitureItem[]>();
  @Output() autoCompleteChanged = new EventEmitter<boolean>();

  mode = signal<FurnitureMode>('gallery'); // catalogue first: most users browse before uploading
  items = signal<SelectedFurnitureItem[]>([]);
  galleryFilter = signal<string>('all');

  readonly presetFurniture = PRESET_FURNITURE;
  get MAX_ITEMS(): number { return this.maxItems; }

  readonly galleryFilters = ['all', 'seating', 'tables', 'beds', 'storage', 'lighting', 'decor'];
  loadingId = signal<string | null>(null);

  constructor() {
    addIcons({ addCircleOutline, closeCircle, sparklesOutline, imagesOutline, checkmark, cloudUploadOutline });
  }

  setMode(m: FurnitureMode): void {
    this.mode.set(m);
  }

  countFor(id: string): number {
    return id === 'all' ? this.presetFurniture.length : this.presetFurniture.filter((p) => p.category === id).length;
  }

  get filteredPresets(): PresetFurniture[] {
    const f = this.galleryFilter();
    return f === 'all' ? this.presetFurniture : this.presetFurniture.filter((p) => p.category === f);
  }

  isSelected(id: string): boolean {
    return this.items().some((i) => i.id === id);
  }

  async onPickerFileSelected(file: File): Promise<void> {
    if (this.items().length >= this.MAX_ITEMS) return;
    const item = await this.fileToItem(file, false);
    this.items.update((current) => {
      if (current.length >= this.MAX_ITEMS) return current;
      return [...current, item];
    });
    this.itemsChanged.emit(this.items());
  }

  async togglePreset(preset: PresetFurniture): Promise<void> {
    const current = this.items();
    const existing = current.findIndex((i) => i.id === preset.id);

    if (existing >= 0) {
      this.items.set(current.filter((_, idx) => idx !== existing));
    } else if (current.length < this.MAX_ITEMS && !this.loadingId()) {
      this.loadingId.set(preset.id);
      try {
        const res = await fetch(preset.fullUrl ?? preset.thumbnailUrl);
        const blob = await res.blob();
        const file = new File([blob], `${preset.id}.webp`, { type: blob.type });
        const item: SelectedFurnitureItem = {
          id: preset.id,
          name: preset.name,
          file,
          previewUrl: preset.thumbnailUrl,
          isPreset: true,
        };
        this.items.set([...this.items(), item]);
      } catch {
        // If preset image fails to load, skip silently
      } finally {
        this.loadingId.set(null);
      }
    }
    this.itemsChanged.emit(this.items());
  }

  removeItem(id: string): void {
    this.items.set(this.items().filter((i) => i.id !== id));
    this.itemsChanged.emit(this.items());
  }

  toggleAutoComplete(): void {
    this.autoCompleteChanged.emit(!this.autoComplete);
  }

  private fileToItem(file: File, isPreset: boolean): Promise<SelectedFurnitureItem> {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) =>
        resolve({
          id: `upload-${Date.now()}-${Math.random()}`,
          name: file.name.replace(/\.[^.]+$/, ''),
          file,
          previewUrl: e.target?.result as string,
          isPreset,
        });
      reader.readAsDataURL(file);
    });
  }
}
