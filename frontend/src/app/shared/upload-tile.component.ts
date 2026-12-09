import { HttpEventType } from '@angular/common/http';
import { IconComponent } from './icon.component';
import { Component, EventEmitter, Input, Output, inject, signal } from '@angular/core';
import { ApiService, apiError } from '../core/api.service';
import { UploadResult } from '../core/models';

/**
 * Drag-and-drop or browse (with camera capture on mobile) upload with progress and server-side quality feedback.
 * Drag and drop is optional: the browse button is the keyboard and screen-reader path.
 */
@Component({
  selector: 'ao-upload-tile',
  imports: [IconComponent],
  standalone: true,
  template: `
    <div class="upload-tile" [class.drag]="dragging()" (dragover)="$event.preventDefault(); dragging.set(true)"
         (dragleave)="dragging.set(false)" (drop)="onDrop($event)">
      <div class="up-ic" aria-hidden="true"><ao-icon name="upload" [size]="22" /></div>
      <p class="mb-0"><strong>Drag & drop</strong> or
        <label class="browse"><span>browse</span>
          <input type="file" class="sr-only" [attr.accept]="accept" [attr.capture]="capture" (change)="onPick($event)"
                 [attr.aria-label]="'Choose file for ' + label" [disabled]="busy()" />
        </label>
      </p>
      <p class="ao-hint">{{ hint }}</p>
    </div>
    <div aria-live="polite">
      @if (busy()) {
        <div class="file-row mt-8"><span style="flex:1">{{ fileName() }}</span><span class="small">{{ progress() }}%</span></div>
        <div class="progress mt-8" role="progressbar" [attr.aria-valuenow]="progress()" aria-valuemin="0" aria-valuemax="100"
             [attr.aria-label]="'Uploading ' + fileName()"><span [style.width.%]="progress()"></span></div>
      }
      @if (error()) {
        <div class="ao-alert error mt-8"><span class="icon">✕</span><span><strong>{{ fileName() }}</strong> · {{ error() }}</span></div>
      }
      @if (result(); as r) {
        <div class="file-row mt-8">
          <span style="flex:1">{{ fileName() }} <span class="muted small">v{{ r.version }}</span></span>
          @if (r.qualityStatus === 'LOW') { <span class="chip warning">⚠ {{ r.qualityNote }}</span> }
          @else if (r.qualityStatus === 'GOOD') { <span class="chip success">✓ {{ r.qualityNote }}</span> }
          @else { <span class="chip success">✓ Uploaded</span> }
        </div>
      }
    </div>`,
  styles: [`.up-ic { width: 44px; height: 44px; border-radius: 50%; background: var(--ao-brand-soft); color: var(--ao-brand); display: grid; place-items: center; margin: 0 auto 6px; } .browse { color: var(--ao-brand); text-decoration: underline; cursor: pointer; font-weight: 600; display: inline-flex; min-height: 44px; align-items: center; }
            .browse:focus-within { outline: 3px solid var(--ao-focus); outline-offset: 2px; border-radius: 4px; }`],
})
export class UploadTileComponent {
  private readonly api = inject(ApiService);
  @Input({ required: true }) url!: string;
  @Input({ required: true }) docType!: string;
  @Input() label = 'document';
  @Input() accept = '.pdf,.jpg,.jpeg,.png';
  @Input() hint = 'PDF, JPG, PNG · max 5 MB · camera on mobile';
  @Input() capture: string | null = null;
  @Input() field = 'file';
  @Output() uploaded = new EventEmitter<UploadResult>();
  readonly dragging = signal(false);
  readonly busy = signal(false);
  readonly progress = signal(0);
  readonly error = signal<string | null>(null);
  readonly result = signal<UploadResult | null>(null);
  readonly fileName = signal('');

  onDrop(e: DragEvent): void {
    e.preventDefault();
    this.dragging.set(false);
    const f = e.dataTransfer?.files?.[0];
    if (f) this.send(f);
  }

  onPick(e: Event): void {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    if (f) this.send(f);
    input.value = '';
  }

  send(file: File | Blob, name?: string): void {
    const fname = name ?? (file instanceof File ? file.name : 'upload');
    this.fileName.set(fname);
    this.error.set(null);
    this.result.set(null);
    if (file.size > 5 * 1024 * 1024) {
      this.error.set('Files can be up to 5 MB');
      return;
    }
    const form = new FormData();
    form.append(this.field, file, fname);
    if (this.docType) form.append('docType', this.docType);
    this.busy.set(true);
    this.progress.set(0);
    this.api.upload<UploadResult>(this.url, form).subscribe({
      next: ev => {
        if (ev.type === HttpEventType.UploadProgress && ev.total) this.progress.set(Math.round((ev.loaded / ev.total) * 100));
        if (ev.type === HttpEventType.Response && ev.body) {
          this.result.set(ev.body);
          this.uploaded.emit(ev.body);
        }
      },
      error: err => {
        this.busy.set(false);
        this.error.set(apiError(err).message);
      },
      complete: () => this.busy.set(false),
    });
  }
}
