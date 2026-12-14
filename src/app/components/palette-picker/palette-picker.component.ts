import { Component, EventEmitter, Input, Output, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonIcon } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { checkmark, colorFillOutline, shuffleOutline, eyedropOutline, refreshOutline } from 'ionicons/icons';
import {
  COLOR_PALETTES, ColorPalette, DEFAULT_CUSTOM_PALETTE, PALETTE_FAMILIES, PALETTE_ROLES,
  PaletteChoice, PaletteFamily, PaletteRole,
} from '../../models/build-room.model';
import { TranslatePipe } from '../../pipes/translate.pipe';

/**
 * Colour palette chooser shared by the interior and exterior wizards.
 * Shows curated palettes as paint-chip strips, a live elevation preview
 * painted with the current choice, and a 4-colour custom builder.
 */
@Component({
  selector: 'app-palette-picker',
  standalone: true,
  imports: [CommonModule, IonIcon, TranslatePipe],
  templateUrl: './palette-picker.component.html',
  styleUrls: ['./palette-picker.component.scss'],
})
export class PalettePickerComponent {
  @Input() set value(v: PaletteChoice | null) { this.choice.set(v ?? { kind: 'none' }); }
  @Input() context: 'interior' | 'exterior' = 'interior';
  @Output() valueChange = new EventEmitter<PaletteChoice>();

  readonly palettes = COLOR_PALETTES;
  readonly families = PALETTE_FAMILIES;
  readonly roles = PALETTE_ROLES;

  choice = signal<PaletteChoice>({ kind: 'none' });
  family = signal<PaletteFamily | 'all'>('all');
  /** Remembered custom colours, so toggling away and back keeps the edit. */
  customColors = signal<string[]>([...DEFAULT_CUSTOM_PALETTE]);

  filtered = computed(() => {
    const f = this.family();
    return f === 'all' ? this.palettes : this.palettes.filter((p) => p.family === f);
  });

  /** Colours driving the preview (null when nothing specific is chosen). */
  previewColors = computed<string[] | null>(() => {
    const c = this.choice();
    if (c.kind === 'preset') return this.palettes.find((p) => p.id === c.id)?.colors.map((x) => x.hex) ?? null;
    if (c.kind === 'custom') return c.colors;
    return null;
  });

  previewName = computed(() => {
    const c = this.choice();
    if (c.kind === 'preset') return this.palettes.find((p) => p.id === c.id)?.name ?? '';
    return '';
  });

  constructor() {
    addIcons({ checkmark, colorFillOutline, shuffleOutline, eyedropOutline, refreshOutline });
  }

  roleKey(role: PaletteRole): string {
    return `palette.${this.context === 'exterior' ? 'ext_' : ''}role_${role}`;
  }

  countFor(id: PaletteFamily | 'all'): number {
    return id === 'all' ? this.palettes.length : this.palettes.filter((p) => p.family === id).length;
  }

  isPreset(id: string): boolean {
    const c = this.choice();
    return c.kind === 'preset' && c.id === id;
  }

  pickSpecial(kind: 'keep' | 'surprise'): void {
    this.emit(this.choice().kind === kind ? { kind: 'none' } : { kind });
  }

  pickPreset(p: ColorPalette): void {
    this.emit(this.isPreset(p.id) ? { kind: 'none' } : { kind: 'preset', id: p.id });
  }

  openCustom(): void {
    const c = this.choice();
    if (c.kind === 'custom') { this.emit({ kind: 'none' }); return; }
    // Start the custom builder from the palette the user was looking at.
    if (c.kind === 'preset') {
      const p = this.palettes.find((x) => x.id === c.id);
      if (p) this.customColors.set(p.colors.map((x) => x.hex));
    }
    this.emit({ kind: 'custom', colors: [...this.customColors()] });
  }

  setCustomColor(i: number, raw: string): void {
    const hex = this.normalizeHex(raw);
    if (!hex) return;
    const next = [...this.customColors()];
    next[i] = hex;
    this.customColors.set(next);
    this.emit({ kind: 'custom', colors: next });
  }

  resetCustom(): void {
    this.customColors.set([...DEFAULT_CUSTOM_PALETTE]);
    this.emit({ kind: 'custom', colors: [...DEFAULT_CUSTOM_PALETTE] });
  }

  /** Readable text colour on top of a swatch. */
  inkOn(hex: string): string {
    const n = parseInt(hex.slice(1), 16);
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? '#1a1a1a' : '#ffffff';
  }

  /** Slightly darker shade, used for shadows in the elevation preview. */
  shade(hex: string, amt = 0.18): string {
    const n = parseInt(hex.slice(1), 16);
    const f = (v: number) => Math.max(0, Math.round(v * (1 - amt))).toString(16).padStart(2, '0');
    return `#${f((n >> 16) & 255)}${f((n >> 8) & 255)}${f(n & 255)}`;
  }

  private normalizeHex(raw: string): string | null {
    let v = raw.trim().replace(/^#/, '');
    if (/^[0-9a-f]{3}$/i.test(v)) v = v.split('').map((ch) => ch + ch).join('');
    return /^[0-9a-f]{6}$/i.test(v) ? `#${v.toUpperCase()}` : null;
  }

  private emit(c: PaletteChoice): void {
    this.choice.set(c);
    this.valueChange.emit(c);
  }
}
