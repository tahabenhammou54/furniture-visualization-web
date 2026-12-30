import { Component, ViewChild, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { IonContent, IonIcon } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  layersOutline,
  flashOutline,
  homeOutline,
  businessOutline,
  leafOutline,
  swapHorizontalOutline,
  colorPaletteOutline,
  constructOutline,
  gridOutline,
  sparklesOutline,
  arrowForwardOutline,
  timeOutline,
  lockClosedOutline,
  cubeOutline,
  mapOutline,
  flaskOutline,
} from 'ionicons/icons';
import { AuthService } from '../services/auth.service';
import { FurnitureLabService } from '../services/furniture-lab.service';
import { TranslatePipe } from '../pipes/translate.pipe';
import { UpgradeNoteComponent } from '../components/upgrade-note/upgrade-note.component';
import { FreeFeature } from '../models/user.model';
import { CAN_UPGRADE } from '../home-tour/platform';

/** The shelves of the studio: what each tool is for. */
export type FeatureGroup = 'plan' | 'design' | 'edit' | 'surface' | 'team';

export interface StudioFeature {
  id: string;
  group: FeatureGroup;
  nameKey: string;
  descKey: string;
  highlights: string[];
  tagKey: string;
  icon: string;
  gradientFrom: string;
  gradientTo: string;
  image: string;
  route: string | null;
  /** Query parameters for the route (Garden opens the exterior page in garden mode). */
  query?: Record<string, string>;
  available: boolean;
}

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, IonContent, IonIcon, TranslatePipe, RouterLink, UpgradeNoteComponent],
  templateUrl: './home.page.html',
  styleUrls: ['./home.page.scss'],
})
export class HomePage {
  @ViewChild(IonContent, { static: false }) private content!: IonContent;

  /** The menu: one shelf of tools at a time, or all of them. */
  readonly groups: { id: FeatureGroup; icon: string }[] = [
    { id: 'plan', icon: 'cube-outline' },
    { id: 'design', icon: 'home-outline' },
    { id: 'edit', icon: 'sparkles-outline' },
    { id: 'surface', icon: 'color-palette-outline' },
    { id: 'team', icon: 'flask-outline' },
  ];
  activeGroup = signal<FeatureGroup | 'all'>('all');

  /** The team's test bench: listed only for accounts the server lets into it. */
  private static readonly LAB: StudioFeature = {
    id: 'lab',
    group: 'team',
    nameKey: 'studio.lab.name',
    descKey: 'studio.lab.desc',
    highlights: ['studio.lab.h1', 'studio.lab.h2', 'studio.lab.h3'],
    tagKey: 'studio.tag.lab',
    icon: 'flask-outline',
    gradientFrom: '#0b1f33',
    gradientTo: '#57697a',
    image: 'assets/features/furniture-lab.svg',
    route: '/tabs/furniture-lab',
    available: true,
  };

  features: StudioFeature[] = [
    {
      id: 'hometour',
      group: 'plan',
      nameKey: 'studio.hometour.name',
      descKey: 'studio.hometour.desc',
      highlights: ['studio.hometour.h1', 'studio.hometour.h2', 'studio.hometour.h3'],
      tagKey: 'studio.tag.hometour',
      icon: 'cube-outline',
      gradientFrom: '#2E6B55',
      gradientTo: '#174D3C',
      image: 'assets/features/home-tour.webp',
      route: '/tabs/home-tour',
      available: true,
    },
    {
      id: 'floorplan',
      group: 'plan',
      nameKey: 'studio.floorplan.name',
      descKey: 'studio.floorplan.desc',
      highlights: ['studio.floorplan.h1', 'studio.floorplan.h2', 'studio.floorplan.h3'],
      tagKey: 'studio.tag.architecture',
      icon: 'map-outline',
      gradientFrom: '#0b1f33',
      gradientTo: '#174D3C',
      image: 'assets/features/floor-plan.webp',
      route: '/tabs/floor-plan',
      available: true,
    },
    {
      id: 'interior',
      group: 'design',
      nameKey: 'studio.interior.name',
      descKey: 'studio.interior.desc',
      highlights: ['studio.interior.h1', 'studio.interior.h2', 'studio.interior.h3'],
      tagKey: 'studio.tag.design',
      icon: 'home-outline',
      gradientFrom: '#2D9B6E',
      gradientTo: '#1A5C40',
      image: 'assets/features/interior.webp',
      route: '/tabs/build-room',
      available: true,
    },
    {
      id: 'sketch',
      group: 'design',
      nameKey: 'studio.sketch.name',
      descKey: 'studio.sketch.desc',
      highlights: ['studio.sketch.h1', 'studio.sketch.h2', 'studio.sketch.h3'],
      tagKey: 'studio.tag.sketch',
      icon: 'layers-outline',
      gradientFrom: '#e8480c',
      gradientTo: '#0b1f33',
      image: 'assets/features/sketch.webp',
      route: '/tabs/sketch',
      available: true,
    },
    {
      id: 'exterior',
      group: 'design',
      nameKey: 'studio.exterior.name',
      descKey: 'studio.exterior.desc',
      highlights: ['studio.exterior.h1', 'studio.exterior.h2', 'studio.exterior.h3'],
      tagKey: 'studio.tag.design',
      icon: 'business-outline',
      gradientFrom: '#3B82F6',
      gradientTo: '#1D4ED8',
      image: 'assets/features/exterior.webp',
      route: '/tabs/exterior-design',
      available: true,
    },
    {
      id: 'garden',
      group: 'design',
      nameKey: 'studio.garden.name',
      descKey: 'studio.garden.desc',
      highlights: ['studio.garden.h1', 'studio.garden.h2', 'studio.garden.h3'],
      tagKey: 'studio.tag.design',
      icon: 'leaf-outline',
      gradientFrom: '#16A34A',
      gradientTo: '#14532D',
      image: 'assets/features/garden.webp',
      route: '/tabs/exterior-design',
      query: { mode: 'garden' },
      available: true,
    },
    {
      id: 'replace',
      group: 'edit',
      nameKey: 'studio.replace.name',
      descKey: 'studio.replace.desc',
      highlights: ['studio.replace.h1', 'studio.replace.h2', 'studio.replace.h3'],
      tagKey: 'studio.tag.item',
      icon: 'swap-horizontal-outline',
      gradientFrom: '#e8480c',
      gradientTo: '#B8680A',
      image: 'assets/features/preview.gif',
      route: '/tabs/replace',
      available: true,
    },
    {
      id: 'cleanup',
      group: 'edit',
      nameKey: 'studio.cleanup.name',
      descKey: 'studio.cleanup.desc',
      highlights: ['studio.cleanup.h1', 'studio.cleanup.h2', 'studio.cleanup.h3'],
      tagKey: 'studio.tag.ai_edit',
      icon: 'sparkles-outline',
      gradientFrom: '#E85D8A',
      gradientTo: '#9F1239',
      image: 'assets/features/cleanup.webp',
      route: '/tabs/cleanup',
      available: true,
    },
    {
      id: 'style',
      group: 'edit',
      nameKey: 'studio.style.name',
      descKey: 'studio.style.desc',
      highlights: ['studio.style.h1', 'studio.style.h2', 'studio.style.h3'],
      tagKey: 'studio.tag.style',
      icon: 'color-palette-outline',
      gradientFrom: '#9B72CF',
      gradientTo: '#5B21B6',
      image: 'assets/features/replace.webp',
      route: '/tabs/style-transfer',
      available: true,
    },

    {
      id: 'walls',
      group: 'surface',
      nameKey: 'studio.walls.name',
      descKey: 'studio.walls.desc',
      highlights: ['studio.walls.h1', 'studio.walls.h2', 'studio.walls.h3'],
      tagKey: 'studio.tag.surface',
      icon: 'construct-outline',
      gradientFrom: '#64748B',
      gradientTo: '#334155',
      image: 'assets/features/wall.webp',
      route: '/tabs/walls',
      available: true,
    },
    {
      id: 'flooring',
      group: 'surface',
      nameKey: 'studio.flooring.name',
      descKey: 'studio.flooring.desc',
      highlights: ['studio.flooring.h1', 'studio.flooring.h2', 'studio.flooring.h3'],
      tagKey: 'studio.tag.surface',
      icon: 'grid-outline',
      gradientFrom: '#B45309',
      gradientTo: '#78350F',
      image: 'assets/features/floor.webp',
      route: '/tabs/flooring',
      available: true,
    },
  ];

  readonly canUpgrade = CAN_UPGRADE;

  /** The AI feature behind a card, where it is not named the same. */
  private static readonly USES: Record<string, FreeFeature> = {
    hometour: 'tour', interior: 'build-room', garden: 'exterior', style: 'style-transfer',
  };

  /** A free account cannot use this tool (any more), or nobody is signed in and it is not one to try. */
  needsPlan(f: StudioFeature): boolean {
    if (f.id === 'lab' || f.id === 'floorplan') return false; // drawing a plan is free, only its AI is not
    return this.auth.token ? this.auth.tryUsed(HomePage.USES[f.id] ?? (f.id as FreeFeature)) : f.id === 'hometour';
  }

  get userInitials(): string {
    const name = this.auth.currentUser?.name || '';
    return name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2);
  }

  get userAvatar(): string | undefined {
    return this.auth.currentUser?.avatar;
  }

  constructor(public auth: AuthService, private router: Router, private lab: FurnitureLabService) {
    addIcons({
      layersOutline, flashOutline, homeOutline, businessOutline, leafOutline,
      swapHorizontalOutline, colorPaletteOutline, constructOutline, gridOutline,
      sparklesOutline, arrowForwardOutline, timeOutline, lockClosedOutline, cubeOutline, mapOutline, flaskOutline,
    });
  }

  /** Each time the studio is shown: the lab card is there only for a signed-in account the server lets in. */
  ionViewWillEnter(): void {
    if (!this.auth.token) { this.showLab(false); return; }
    this.lab.access().subscribe({ next: (a) => this.showLab(a.allowed), error: () => this.showLab(false) });
  }

  private showLab(on: boolean): void {
    const has = this.features.some((f) => f.id === 'lab');
    if (on && !has) this.features = [...this.features, HomePage.LAB];
    else if (!on && has) {
      this.features = this.features.filter((f) => f.id !== 'lab');
      if (this.activeGroup() === 'team') this.activeGroup.set('all');
    }
  }

  /** The shelves that have a tool on them, each with how many. */
  menu(): { id: FeatureGroup; icon: string; count: number }[] {
    return this.groups.map((g) => ({ ...g, count: this.features.filter((f) => f.group === g.id).length })).filter((g) => g.count > 0);
  }

  /** What the page shows: every shelf, or the chosen one. Tools keep their sheet number whatever is shown. */
  sections(): { id: FeatureGroup; icon: string; tools: { feature: StudioFeature; no: string }[] }[] {
    const on = this.activeGroup();
    return this.menu()
      .filter((g) => on === 'all' || g.id === on)
      .map((g) => ({
        id: g.id, icon: g.icon,
        tools: this.features.filter((f) => f.group === g.id).map((feature) => ({ feature, no: String(this.features.indexOf(feature) + 1).padStart(2, '0') })),
      }));
  }

  showGroup(id: FeatureGroup | 'all'): void {
    this.activeGroup.set(id);
    this.content?.scrollToTop(260);
  }

  get hasCredits(): boolean {
    const user = this.auth.currentUser as any;
    if (user?.subscription && user.subscription !== 'free') {
      if (user.subscription === 'lifetime') return true;
      if (user.subscriptionExpiresAt && new Date() < new Date(user.subscriptionExpiresAt)) return true;
    }
    return (user?.credits ?? 0) > 0;
  }

  navigate(feature: StudioFeature): void {
    if (!feature.available || !feature.route) return;
    this.router.navigate([feature.route], feature.query ? { queryParams: feature.query } : {});
  }

  goToProfile(): void {
    this.router.navigate(['/tabs/profile']);
  }

  gradient(feature: StudioFeature): string {
    return `linear-gradient(135deg, ${feature.gradientFrom}, ${feature.gradientTo})`;
  }
}
