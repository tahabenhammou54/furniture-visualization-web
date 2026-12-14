import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  Inject,
  NgZone,
  OnDestroy,
  PLATFORM_ID,
  signal,
  ViewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { SeoService } from '../services/seo.service';
import { AuthService } from '../services/auth.service';
import { HOUSE_STYLES, HouseScene, HouseStyle, HouseView } from './house-scene';

type Category = 'All' | 'Living Room' | 'Bedroom' | 'Kitchen' | 'Outdoor';

/**
 * Public landing page. Visual language: a drafting sheet — chalk ground with a hairline grid,
 * navy ink, one orange signal colour, mono uppercase labels and numbered sections.
 */
@Component({
  selector: 'app-landing',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './landing.page.html',
  styleUrls: ['./landing.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'ion-page' },
})
export class LandingPage implements AfterViewInit, OnDestroy {
  readonly currentUser = toSignal(this.auth.currentUser$);

  /* ── nav ── */
  menuOpen = signal(false);
  stuck = signal(false);
  active = signal('');
  readonly navLinks = [
    { id: 'studio', label: 'Studio' },
    { id: 'tour', label: '3D Tour' },
    { id: 'process', label: 'Process' },
    { id: 'styles', label: 'Styles' },
    { id: 'pricing', label: 'Pricing' },
    { id: 'app', label: 'App' },
    { id: 'questions', label: 'Questions' },
  ];

  /* ── hero: 3D house ── */
  @ViewChild('houseSvg') houseSvg?: ElementRef<SVGSVGElement>;
  readonly houseStyles = HOUSE_STYLES;
  readonly houseView = signal<HouseView>('exterior');
  readonly houseStyle = signal<HouseStyle>('modern');
  private house = new HouseScene();
  private raf = 0;
  private last = 0;
  private visible = true;
  private reduced = false;
  private drag: { x: number; y: number; id: number } | null = null;
  private idleUntil = 0;
  private houseIo: IntersectionObserver | null = null;

  /* ── record strip ── */
  readonly record = [
    { v: '50k+', k: 'Rooms redesigned' },
    { v: '20+', k: 'Design styles' },
    { v: '4.8', k: 'Google Play rating' },
    { v: '3', k: 'Languages · EN FR AR' },
  ];
  private readonly styleNames = [
    'Modern', 'Minimalist', 'Japandi', 'Luxury', 'Boho', 'Scandinavian', 'Industrial', 'Coastal',
    'Mediterranean', 'Farmhouse', 'Contemporary', 'Art Deco', 'Rustic', 'Mid-Century', 'Wabi-Sabi',
    'Neo-Classic', 'Tropical', 'Eclectic', 'French Country', 'Hollywood Regency',
  ];
  readonly ticker = [...this.styleNames, ...this.styleNames];

  /* ── 01 studio ── */
  readonly tools = [
    { code: 'T-01', title: 'Interior design', desc: 'Any room, any style: pick one of 20+ looks or describe it in your own words.', img: 'assets/features/interior.webp' },
    { code: 'T-02', title: 'Furniture preview', desc: 'Drop a product photo into your room and see it at the right scale before you buy.', img: 'assets/features/preview.webp' },
    { code: 'T-03', title: 'Object removal', desc: 'Brush over clutter, cables or old furniture and get a clean, empty room back.', img: 'assets/features/cleanup.webp' },
    { code: 'T-04', title: 'Walls & flooring', desc: 'Paint, plaster, tile, wood or marble: new surfaces on the room you already have.', img: 'assets/features/wall.webp' },
    { code: 'T-05', title: 'Exterior design', desc: 'Restyle a facade, its materials and its lighting from one street photo.', img: 'assets/features/exterior.webp' },
    { code: 'T-06', title: 'Garden design', desc: 'Plant beds, paths, decks and outdoor lounges laid onto your own garden.', img: 'assets/features/garden.webp' },
  ];

  /* ── 02 3D tour ── */
  readonly tourSpecs = [
    { k: 'Input', v: 'Floor plan + up to 12 room photos' },
    { k: 'Scale', v: 'Read from the printed dimensions' },
    { k: 'Grid', v: '2.5 cm' },
    { k: 'Views', v: '3D · Plan · Walk-in' },
    { k: 'Looks', v: '10 guest-ready styles' },
    { k: 'Repeatable', v: 'Same files, same home' },
  ];

  /* ── 03 process ── */
  readonly steps = [
    { n: '01', title: 'Upload your room', desc: 'Any photo works: living room, bedroom, kitchen, facade or garden.', img: 'assets/rooms/empty-room1.jpg' },
    { n: '02', title: 'Choose your style', desc: 'Pick from 20+ styles, add furniture, set a palette, or describe your vision.', img: 'assets/features/interior.webp' },
    { n: '03', title: 'Get your redesign', desc: 'Download it, share it, or generate more variations in one tap.', img: 'assets/rooms/living-modern.webp' },
  ];

  /* ── 04 styles ── */
  readonly categories: Category[] = ['All', 'Living Room', 'Bedroom', 'Kitchen', 'Outdoor'];
  category = signal<Category>('All');
  private readonly cards = [
    { name: 'Modern living', img: 'assets/rooms/living-modern.webp', tag: 'Modern', cat: 'Living Room' },
    { name: 'Cozy boho', img: 'assets/rooms/living-cozy.jpg', tag: 'Boho', cat: 'Living Room' },
    { name: 'Open concept', img: 'assets/rooms/empty-room1.jpg', tag: 'Luxury', cat: 'Living Room' },
    { name: 'Minimal bedroom', img: 'assets/rooms/bedroom-minimal.png', tag: 'Minimalist', cat: 'Bedroom' },
    { name: 'Home office', img: 'assets/rooms/office-home.jpg', tag: 'Scandinavian', cat: 'Bedroom' },
    { name: 'Bright kitchen', img: 'assets/rooms/kitchen-bright.jpg', tag: 'Scandinavian', cat: 'Kitchen' },
    { name: 'Villa facade', img: 'assets/features/exterior.webp', tag: 'Contemporary', cat: 'Outdoor' },
    { name: 'Lush garden', img: 'assets/features/garden.webp', tag: 'Natural', cat: 'Outdoor' },
  ];
  readonly shown = computed(() => this.cards.filter((c) => this.category() === 'All' || c.cat === this.category()));

  /* ── 05 pricing (mirrors the subscription page) ── */
  readonly plans = [
    { name: 'Free', price: '$0', billing: 'Free forever', redesigns: '1 a day', tours: '2 a month', note: '' },
    { name: 'Weekly', price: '$4.99', billing: 'Billed weekly', redesigns: 'Unlimited', tours: '10 a month', note: '' },
    { name: 'Monthly', price: '$13.99', billing: 'Billed monthly', redesigns: 'Unlimited', tours: '30 a month', note: '' },
    { name: 'Yearly', price: '$41.99', billing: '$3.50 / month, billed yearly', redesigns: 'Unlimited', tours: '30 a month', note: 'Most popular' },
    { name: 'Lifetime', price: '$139.99', billing: 'One-time payment', redesigns: 'Unlimited', tours: '30 a month', note: '' },
  ];

  /* ── 07 questions (same text as the FAQ structured data) ── */
  open = signal<number | null>(0);
  readonly faqs = [
    { q: 'Is HomeSketch AI free to use?', a: 'Yes, HomeSketch AI is free to start. You can redesign rooms, try different styles, and explore features at no cost. Premium plans are available for unlimited generations.' },
    { q: 'What types of rooms can HomeSketch AI redesign?', a: 'HomeSketch AI can redesign any room including living rooms, bedrooms, kitchens, bathrooms, home offices, exterior facades, and gardens.' },
    { q: 'How long does AI room redesign take?', a: 'AI room redesigns typically take only 20–40 seconds. Simply upload your photo, choose a style, and your redesign is ready in under a minute.' },
    { q: 'What design styles does HomeSketch AI support?', a: 'HomeSketch AI supports 20+ styles including Modern, Minimalist, Japandi, Luxury, Boho, Scandinavian, Industrial, Coastal, Mediterranean, Farmhouse, Art Deco, Rustic, Mid-Century, and more.' },
    { q: 'Can I use HomeSketch AI on my phone?', a: 'Yes, HomeSketch AI works on any device including smartphones, tablets, and desktops. It is available as a progressive web app and can be added to your home screen.' },
    { q: 'Does HomeSketch AI work for exterior home design?', a: 'Yes, HomeSketch AI includes an Exterior Design tool that lets you redesign your home facade, garage, driveway, and garden with AI.' },
  ];

  readonly year = new Date().getFullYear();

  private io: IntersectionObserver | null = null;
  private spy: IntersectionObserver | null = null;
  private onScroll = () => this.stuck.set(this.el.nativeElement.scrollTop > 8);

  constructor(
    @Inject(PLATFORM_ID) private pid: object,
    private router: Router,
    private seo: SeoService,
    public auth: AuthService,
    private el: ElementRef<HTMLElement>,
    private zone: NgZone,
  ) {}

  ngAfterViewInit() {
    if (!isPlatformBrowser(this.pid)) return;
    this.seo.injectLandingSchema();
    const host = this.el.nativeElement;
    host.addEventListener('scroll', this.onScroll, { passive: true });

    this.io = new IntersectionObserver(
      (entries) => entries.forEach((e) => {
        if (e.isIntersecting) { e.target.classList.add('in'); this.io?.unobserve(e.target); }
      }),
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' },
    );
    host.querySelectorAll('.rv').forEach((n) => this.io!.observe(n));

    this.spy = new IntersectionObserver(
      (entries) => entries.forEach((e) => { if (e.isIntersecting) this.active.set(e.target.id); }),
      { rootMargin: '-45% 0px -50% 0px' },
    );
    host.querySelectorAll('section[id]').forEach((n) => this.spy!.observe(n));
    this.startHouse();
  }

  ngOnDestroy() {
    cancelAnimationFrame(this.raf);
    this.houseIo?.disconnect();
    this.el.nativeElement.removeEventListener('scroll', this.onScroll);
    this.io?.disconnect();
    this.spy?.disconnect();
  }

  go(id: string, e?: Event) {
    e?.preventDefault();
    this.menuOpen.set(false);
    this.el.nativeElement.querySelector(`#${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  goToApp() {
    this.router.navigateByUrl('/tabs/home', { replaceUrl: true });
  }

  openTour() {
    this.router.navigateByUrl('/tabs/home-tour');
  }

  toggleFaq(i: number) {
    this.open.set(this.open() === i ? null : i);
  }

  /* ── hero house ── */
  setHouseView(v: HouseView) {
    this.houseView.set(v);
    this.wake();
  }

  setHouseStyle(s: HouseStyle) {
    this.houseStyle.set(s);
    this.house.style = s;
    if (this.houseView() !== 'interior') this.houseView.set('interior');
    this.wake();
  }

  onHouseDown(e: PointerEvent) {
    this.drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  }

  onHouseMove(e: PointerEvent) {
    if (!this.drag || e.pointerId !== this.drag.id) return;
    const h = this.house;
    h.yaw -= (e.clientX - this.drag.x) * 0.009;
    h.pitch = Math.min(1.05, Math.max(0.3, h.pitch + (e.clientY - this.drag.y) * 0.005));
    this.drag.x = e.clientX;
    this.drag.y = e.clientY;
    this.idleUntil = performance.now() + 3500;
    this.wake();
  }

  onHouseUp() {
    this.drag = null;
  }

  onHouseKey(e: KeyboardEvent) {
    const h = this.house;
    if (e.key === 'ArrowLeft') h.yaw += 0.12;
    else if (e.key === 'ArrowRight') h.yaw -= 0.12;
    else if (e.key === 'ArrowUp') h.pitch = Math.min(1.05, h.pitch + 0.06);
    else if (e.key === 'ArrowDown') h.pitch = Math.max(0.3, h.pitch - 0.06);
    else return;
    e.preventDefault();
    this.idleUntil = performance.now() + 5000;
    this.wake();
  }

  private startHouse() {
    const svg = this.houseSvg?.nativeElement;
    if (!svg) return;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (this.reduced) this.house.build = 1;
    this.houseIo = new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; if (this.visible) this.wake(); });
    this.houseIo.observe(svg);
    this.wake();
  }

  /** Runs the animation loop outside Angular until the scene settles. */
  private wake() {
    if (this.raf || !this.houseSvg) return;
    this.zone.runOutsideAngular(() => {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.tick);
    });
  }

  private tick = (now: number) => {
    this.raf = 0;
    const svg = this.houseSvg?.nativeElement;
    if (!svg || !this.visible || document.hidden) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const h = this.house;
    let moving = false;

    const step = (v: number, to: number, rate: number) => {
      const d = to - v;
      if (Math.abs(d) < 0.002) return to;
      moving = true;
      return v + d * Math.min(1, dt * rate);
    };
    h.build = this.reduced ? 1 : Math.min(1, h.build + dt / 1.6);
    if (h.build < 1) moving = true;
    const target = this.houseView() === 'interior' ? 1 : 0;
    h.cut = this.reduced ? target : step(h.cut, target, 3.2);
    if (!this.reduced && !this.drag && now > this.idleUntil) {
      h.yaw -= dt * 0.16;
      moving = true;
    }

    const { scene, labels } = h.render();
    svg.querySelector('.h3-grid')!.setAttribute('d', h.grid());
    svg.querySelector('.h3-scene')!.innerHTML = scene;
    svg.querySelector('.h3-labels')!.innerHTML = labels;
    svg.querySelector('.h3-needle')!.setAttribute('transform', `rotate(${h.northAngle().toFixed(1)})`);

    if (moving || this.drag) this.raf = requestAnimationFrame(this.tick);
  };
}
