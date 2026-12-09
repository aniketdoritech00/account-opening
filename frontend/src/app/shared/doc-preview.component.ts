import { Component, Input, OnChanges, OnDestroy, inject, signal } from '@angular/core';
import { ApiService, openBlob } from '../core/api.service';
import { DocVersion } from '../core/models';
import { IconComponent } from './icon.component';

/**
 * The file already on record for a document: an image thumbnail (or a PDF tile) with View. The file is fetched with
 * the session token as a blob, so it never needs a public URL.
 */
@Component({
  selector: 'ao-doc-preview',
  imports: [IconComponent],
  template: `
    <div class="prev">
      @if (isImage() && src()) {
        <button type="button" class="thumb" (click)="view()" [attr.aria-label]="'View ' + file.originalName"><img [src]="src()" alt="" /></button>
      } @else {
        <span class="thumb icon" aria-hidden="true"><ao-icon [name]="isImage() ? 'doc' : 'pdf'" [size]="26" /></span>
      }
      <div class="meta">
        <strong>{{ file.originalName }}</strong>
        <span class="small muted">Uploaded · v{{ file.version }} · {{ size() }}
          @if (file.qualityStatus === 'LOW') { · <span class="warn">{{ file.qualityNote || 'Low quality' }}</span> }</span>
      </div>
      <button type="button" class="ao-btn ghost sm" (click)="view()" [disabled]="!blob()"><ao-icon name="search" [size]="16" /> View</button>
    </div>`,
  styles: [`
    .prev { display: flex; align-items: center; gap: 12px; padding: 10px; border: 1px solid var(--ao-line-soft); border-radius: 10px; background: var(--ao-surface-2); }
    .thumb { width: 64px; height: 64px; flex: none; border-radius: 8px; overflow: hidden; border: 1px solid var(--ao-line); background: #fff; padding: 0; cursor: pointer; display: grid; place-items: center; }
    .thumb img { width: 100%; height: 100%; object-fit: contain; display: block; }
    .thumb.icon { cursor: default; background: var(--ao-brand-soft); color: var(--ao-brand); border-color: transparent; }
    .meta { display: flex; flex-direction: column; min-width: 0; flex: 1; }
    .meta strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: .875rem; }
    .warn { color: var(--ao-warning-text); }
  `],
})
export class DocPreviewComponent implements OnChanges, OnDestroy {
  private readonly api = inject(ApiService);
  /** e.g. /applications/{id}/documents/{docId}/content */
  @Input({ required: true }) contentUrl!: string;
  @Input({ required: true }) file!: DocVersion;
  readonly blob = signal<Blob | null>(null);
  readonly src = signal<string | null>(null);

  isImage(): boolean {
    return this.file.mimeType.startsWith('image/');
  }

  size(): string {
    const b = this.file.sizeBytes;
    return b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;
  }

  ngOnChanges(): void {
    this.release();
    this.api.blob(this.contentUrl, { version: this.file.version }).subscribe({
      next: b => {
        this.blob.set(b);
        if (this.isImage()) this.src.set(URL.createObjectURL(b));
      },
      error: () => this.blob.set(null),
    });
  }

  view(): void {
    const b = this.blob();
    if (b) openBlob(b, this.file.originalName);
  }

  ngOnDestroy(): void {
    this.release();
  }

  private release(): void {
    const s = this.src();
    if (s) URL.revokeObjectURL(s);
    this.src.set(null);
    this.blob.set(null);
  }
}
