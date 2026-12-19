import { AfterViewInit, Component, ElementRef, EventEmitter, NgZone, OnDestroy, Output, ViewChild } from '@angular/core';

/**
 * A thumb stick for walking a home on a touch screen. While it is held it emits [x, y], each −1…1: x to the
 * right, y forwards; [0, 0] when it is let go. It emits outside Angular's zone (many times a second: nothing
 * on the page needs redrawing for it).
 */
@Component({
  selector: 'app-walk-stick',
  standalone: true,
  template: `
    <div #pad class="pad" role="application" aria-label="Walk: push forwards or back, sideways to turn">
      <span class="mark up"></span><span class="mark down"></span><span class="mark left"></span><span class="mark right"></span>
      <span #knob class="knob"></span>
    </div>
  `,
  styles: [`
    :host {
      position: absolute; z-index: 3; left: var(--pad, 12px); bottom: calc(var(--bottom, 12px) + 84px);
      touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
    }
    @media (max-width: 760px) { :host { bottom: calc(var(--bottom, 12px) + 92px); } }
    @media (max-width: 600px) { :host { bottom: calc(var(--bottom, 12px) + 138px); } }
    /* phones, while the Redesign panel fills the lower half: just above it */
    @media (max-width: 760px) { :host-context(.viewer.editing) { bottom: calc(52% + 12px); } }
    .pad {
      position: relative; width: 116px; height: 116px; border-radius: 50%; touch-action: none;
      background: rgba(11, 31, 51, 0.42); box-shadow: inset 0 0 0 1.5px rgba(242, 241, 236, 0.55), 0 8px 24px rgba(7, 22, 36, 0.2);
      backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
    }
    .knob {
      position: absolute; left: 50%; top: 50%; width: 50px; height: 50px; margin: -25px 0 0 -25px; border-radius: 50%;
      background: rgba(251, 250, 247, 0.94); box-shadow: 0 3px 10px rgba(7, 22, 36, 0.35); will-change: transform;
      transition: transform 0.14s ease-out;
    }
    .pad.held .knob { transition: none; background: #fff; }
    .mark { position: absolute; width: 0; height: 0; border: 5px solid transparent; opacity: 0.75; }
    .up { left: 50%; top: 7px; margin-left: -5px; border-bottom-color: #f2f1ec; border-top-width: 0; }
    .down { left: 50%; bottom: 7px; margin-left: -5px; border-top-color: #f2f1ec; border-bottom-width: 0; }
    .left { top: 50%; left: 7px; margin-top: -5px; border-right-color: #f2f1ec; border-left-width: 0; }
    .right { top: 50%; right: 7px; margin-top: -5px; border-left-color: #f2f1ec; border-right-width: 0; }
  `],
})
export class WalkStickComponent implements AfterViewInit, OnDestroy {
  @Output() move = new EventEmitter<[number, number]>();
  @ViewChild('pad') private pad!: ElementRef<HTMLDivElement>;
  @ViewChild('knob') private knob!: ElementRef<HTMLSpanElement>;
  private pointer: number | null = null;

  constructor(private zone: NgZone) {}

  ngAfterViewInit(): void {
    const el = this.pad.nativeElement;
    this.zone.runOutsideAngular(() => {
      el.addEventListener('pointerdown', this.onDown);
      el.addEventListener('pointermove', this.onMove);
      el.addEventListener('pointerup', this.onEnd);
      el.addEventListener('pointercancel', this.onEnd);
      el.addEventListener('lostpointercapture', this.onEnd);
      el.addEventListener('contextmenu', this.noMenu);
    });
  }

  ngOnDestroy(): void {
    const el = this.pad?.nativeElement;
    if (el) {
      el.removeEventListener('pointerdown', this.onDown);
      el.removeEventListener('pointermove', this.onMove);
      el.removeEventListener('pointerup', this.onEnd);
      el.removeEventListener('pointercancel', this.onEnd);
      el.removeEventListener('lostpointercapture', this.onEnd);
      el.removeEventListener('contextmenu', this.noMenu);
    }
    if (this.pointer !== null) this.move.emit([0, 0]); // taken away while held: whoever walks stops
    this.pointer = null;
  }

  private noMenu = (e: Event) => e.preventDefault();

  private onDown = (e: PointerEvent) => {
    if (this.pointer !== null) return;
    e.preventDefault();
    this.pointer = e.pointerId;
    const el = this.pad.nativeElement;
    try { el.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    el.classList.add('held');
    this.place(e);
  };

  private onMove = (e: PointerEvent) => {
    if (e.pointerId !== this.pointer) return;
    e.preventDefault();
    this.place(e);
  };

  private onEnd = (e: PointerEvent) => {
    if (e.pointerId !== this.pointer) return;
    this.pointer = null;
    this.pad.nativeElement.classList.remove('held');
    this.knob.nativeElement.style.transform = '';
    this.move.emit([0, 0]);
  };

  /** Puts the knob under the finger, no further than the rim, and says how far it is pushed. */
  private place(e: PointerEvent): void {
    const r = this.pad.nativeElement.getBoundingClientRect();
    const reach = r.width / 2 - 25;
    let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const far = Math.hypot(dx, dy);
    if (far > reach) { dx *= reach / far; dy *= reach / far; }
    this.knob.nativeElement.style.transform = `translate(${dx}px, ${dy}px)`;
    // a small dead middle, so a resting thumb does not creep
    const x = dx / reach, y = -dy / reach, dead = 0.14;
    const ease = (v: number) => (Math.abs(v) < dead ? 0 : (Math.sign(v) * (Math.abs(v) - dead)) / (1 - dead));
    this.move.emit([ease(x), ease(y)]);
  }
}
