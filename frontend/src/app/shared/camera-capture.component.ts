import { IconComponent } from './icon.component';
import { Component, ElementRef, EventEmitter, Input, OnDestroy, Output, ViewChild, signal } from '@angular/core';

/**
 * Live camera with a face guide. Camera access is requested only after the user presses Start; if it is denied or
 * unavailable, a file picker with front-camera capture is offered instead.
 */
@Component({
  selector: 'ao-camera-capture',
  imports: [IconComponent],
  standalone: true,
  template: `
    @if (!streaming() && !denied()) {
      <button type="button" class="ao-btn block" (click)="start()"><ao-icon name="camera" [size]="18" /> Start camera</button>
      <p class="ao-hint mt-8">Your browser will ask for permission to use the camera. It is used only for this photo.</p>
    }
    <div class="frame" [hidden]="!streaming()">
      <video #video autoplay playsinline muted aria-label="Camera preview"></video>
      <div class="guide" aria-hidden="true"></div>
    </div>
    @if (streaming()) {
      <div class="ao-actions">
        <button type="button" class="ao-btn block" (click)="capture()">Capture photo</button>
        <button type="button" class="ao-btn secondary" (click)="stop()">Stop</button>
      </div>
    }
    @if (denied()) {
      <div class="ao-alert warning" role="alert"><span class="icon">!</span>
        <span>Camera not available ({{ denied() }}). You can take or choose a photo instead.</span></div>
    }
    <label class="ao-btn secondary block mt-8 pick">
      Take or choose a photo
      <input type="file" accept="image/jpeg,image/png" capture="user" class="sr-only" (change)="pick($event)" />
    </label>`,
  styles: [`
    .frame { position: relative; border-radius: var(--ao-radius); overflow: hidden; background: #0f172a; aspect-ratio: 3 / 4; max-height: 60vh; margin: 0 auto; }
    video { width: 100%; height: 100%; object-fit: cover; transform: scaleX(-1); }
    .guide { position: absolute; inset: 12% 18%; border: 3px dashed rgb(255 255 255 / 85%); border-radius: 50%; }
    .pick:focus-within { outline: 3px solid var(--ao-focus); outline-offset: 2px; }
  `],
})
export class CameraCaptureComponent implements OnDestroy {
  @ViewChild('video') video!: ElementRef<HTMLVideoElement>;
  @Input() facing: 'user' | 'environment' = 'user';
  @Output() captured = new EventEmitter<Blob>();
  readonly streaming = signal(false);
  readonly denied = signal<string | null>(null);
  private stream?: MediaStream;

  async start(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      // browsers allow the camera only on HTTPS (or localhost): the upload option stays available
      this.denied.set(window.isSecureContext ? 'no camera found' : 'camera needs a secure (https) connection');
      return;
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: this.facing, width: { ideal: 960 } }, audio: false });
      this.video.nativeElement.srcObject = this.stream;
      this.streaming.set(true);
    } catch (e) {
      this.denied.set(e instanceof Error && e.name === 'NotAllowedError' ? 'permission denied' : 'no camera found');
    }
  }

  capture(): void {
    const v = this.video.nativeElement;
    const c = document.createElement('canvas');
    c.width = v.videoWidth || 720;
    c.height = v.videoHeight || 960;
    c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
    c.toBlob(b => {
      if (b) this.captured.emit(b);
      this.stop();
    }, 'image/jpeg', 0.9);
  }

  pick(e: Event): void {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (f) this.captured.emit(f);
    (e.target as HTMLInputElement).value = '';
  }

  stop(): void {
    this.stream?.getTracks().forEach(t => t.stop());
    this.streaming.set(false);
  }

  ngOnDestroy(): void {
    this.stop();
  }
}
