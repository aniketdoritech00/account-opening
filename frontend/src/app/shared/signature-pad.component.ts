import { AfterViewInit, Component, ElementRef, EventEmitter, Output, ViewChild, signal } from '@angular/core';

/** Draw-your-signature canvas (pointer events: mouse, touch, pen) with undo and clear. Emits a PNG blob. */
@Component({
  selector: 'ao-signature-pad',
  standalone: true,
  template: `
    <div class="pad">
      <canvas #canvas width="600" height="200" role="img" aria-label="Signature drawing area. Use the photo option if you cannot draw."
              (pointerdown)="down($event)" (pointermove)="move($event)" (pointerup)="up()" (pointerleave)="up()"></canvas>
      <div class="line" aria-hidden="true"></div>
      <span class="hint small muted">Sign above the line, as on your PAN</span>
    </div>
    <div class="ao-row mt-8">
      <button type="button" class="ao-btn ghost sm" (click)="undo()" [disabled]="!strokes().length">↶ Undo</button>
      <button type="button" class="ao-btn ghost sm" (click)="clear()" [disabled]="!strokes().length">Clear</button>
      <span class="ao-spacer"></span>
      <button type="button" class="ao-btn sm" (click)="save()" [disabled]="!strokes().length">Use this signature</button>
    </div>`,
  styles: [`
    .pad { position: relative; border: 1px solid var(--ao-line); border-radius: var(--ao-radius-sm); background: #fff; touch-action: none; }
    canvas { width: 100%; height: auto; display: block; cursor: crosshair; }
    .line { position: absolute; left: 16px; right: 16px; bottom: 36px; border-bottom: 1px dashed #94a3b8; pointer-events: none; }
    .hint { position: absolute; left: 16px; bottom: 10px; pointer-events: none; color: #475569; }
  `],
})
export class SignaturePadComponent implements AfterViewInit {
  @ViewChild('canvas') canvasRef!: ElementRef<HTMLCanvasElement>;
  @Output() signed = new EventEmitter<Blob>();
  readonly strokes = signal<{ x: number; y: number }[][]>([]);
  private drawing = false;
  private ctx!: CanvasRenderingContext2D;

  ngAfterViewInit(): void {
    this.ctx = this.canvasRef.nativeElement.getContext('2d')!;
    this.redraw();
  }

  private point(e: PointerEvent) {
    const c = this.canvasRef.nativeElement;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height };
  }

  down(e: PointerEvent): void {
    this.drawing = true;
    this.canvasRef.nativeElement.setPointerCapture(e.pointerId);
    this.strokes.update(s => [...s, [this.point(e)]]);
  }

  move(e: PointerEvent): void {
    if (!this.drawing) return;
    const p = this.point(e);
    this.strokes.update(s => {
      s[s.length - 1].push(p);
      return [...s];
    });
    this.redraw();
  }

  up(): void {
    this.drawing = false;
  }

  undo(): void {
    this.strokes.update(s => s.slice(0, -1));
    this.redraw();
  }

  clear(): void {
    this.strokes.set([]);
    this.redraw();
  }

  private redraw(): void {
    const c = this.canvasRef.nativeElement;
    this.ctx.fillStyle = '#ffffff';
    this.ctx.fillRect(0, 0, c.width, c.height);
    this.ctx.strokeStyle = '#0f172a';
    this.ctx.lineWidth = 2.5;
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';
    for (const s of this.strokes()) {
      this.ctx.beginPath();
      s.forEach((p, i) => (i === 0 ? this.ctx.moveTo(p.x, p.y) : this.ctx.lineTo(p.x, p.y)));
      this.ctx.stroke();
    }
  }

  save(): void {
    this.canvasRef.nativeElement.toBlob(b => b && this.signed.emit(b), 'image/png');
  }
}
