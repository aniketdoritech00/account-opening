import { DecimalPipe } from '@angular/common';
import { Component, HostListener, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { switchMap } from 'rxjs';
import { ApiService, apiError, openBlob } from '../core/api.service';
import { SessionService } from '../core/session.service';
import { ToastService } from '../core/ui';
import { DOC_LABEL, TemplateRow } from './pdf-templates.component';

interface Page { no: number; width: number; height: number; cropX: number; cropY: number; rotate: number; }
interface CatField { key: string; label: string; group: string; type: string; choices: string[]; subjects: string[]; }
interface Catalogue { docType: string; fields: CatField[]; mandatory: string[]; }
interface Problem { severity: string; code: string; message: string; pageNo?: number; fieldKey?: string; }
/** A mapped field in PDF points, origin bottom-left of the page (as stored). */
interface Box { uid: number; fieldKey: string; subject?: string | null; pageNo: number; x: number; y: number; width: number; height: number;
  renderAs: string; fontFamily: string; fontSize: number; align: string; textCase: string; dateFormat?: string | null; charSpacing?: number | null;
  matchValue?: string | null; cond?: { field: string; subject?: string | null; op: string; value: string } | null; }
/** A signature box in PDF points (stored as JSON per template version, sent to Digio as llx/lly/urx/ury). */
interface SigBox { uid: number; kind: 'sig'; fieldId: string; signerRole: string; pageNo: number; x: number; y: number; width: number; height: number;
  mandatory: boolean; displayOrder: number; active: boolean; }
interface SigField { fieldId: string; signerRole: string; signatureType: string; pageNumber: number; pageWidth: number; pageHeight: number; x: number; y: number;
  width: number; height: number; mandatory: boolean; displayOrder: number; active: boolean; }
interface Detail { template: TemplateRow; pages: Page[]; fields: (Omit<Box, 'uid' | 'cond'> & { conditionJson?: string | null })[];
  signatures: { signatureFields: SigField[] }; attachments?: Att[]; problems: Problem[]; editable: boolean; }
interface Att { docType: string; label?: string; subject: string; mandatory: boolean; conditionJson?: string | null; }
interface Attachable { documents: { docType: string; label: string }[]; subjects: string[]; }
const ATT_SUBJECT: Record<string, string> = { SELF: 'The holder of this form', APPLICATION: 'The application', ALL_HOLDERS: 'Every holder',
  H1: 'Holder 1', H2: 'Holder 2', H3: 'Holder 3' };

const ROLE_LABEL: Record<string, string> = { PRIMARY: 'Primary holder', JOINT_2: 'Holder 2', JOINT_3: 'Holder 3', HOLDER: 'The holder' };

const SUBJECT_LABEL: Record<string, string> = { SELF: 'This person', H1: 'Holder 1', H2: 'Holder 2', H3: 'Holder 3', N1: 'Nominee 1', N2: 'Nominee 2', N3: 'Nominee 3' };

/**
 * The PDF designer. Pages are shown as images rendered by the server; boxes are kept in PDF points (origin bottom-left
 * of the page) and converted with s = displayed pixels per point: left = x*s, top = (pageHeight - y - height)*s. Zoom only
 * changes s, so what is drawn is what is filled, on every page size.
 */
@Component({
  selector: 'ao-pdf-designer',
  imports: [FormsModule, RouterLink, DecimalPipe],
  template: `
  @if (detail(); as d) {
    <div class="ao-row between wrap">
      <div><a routerLink="/admin/pdf-templates" class="small">← PDF templates</a>
        <h1 class="mb-0">{{ docLabel(d.template.docType) }} · v{{ d.template.versionNo }} <span class="muted" style="font-size:1rem">{{ d.template.name }}</span></h1></div>
      <div class="ao-row wrap">
        @if (!editable()) { <span class="chip outline">Read only ({{ d.template.status === 'DRAFT' ? 'no permission' : d.template.status.toLowerCase().replace('_', ' ') }})</span> }
        @if (dirty()) { <span class="chip warning">Unsaved changes</span> }
        <button class="ao-btn ghost sm" type="button" (click)="preview()">Preview with sample data</button>
        @if (editable()) { <button class="ao-btn sm" type="button" (click)="save()" [disabled]="busy() || !dirty()">Save</button> }
      </div>
    </div>

    <div class="designer mt-8">
      <!-- pages -->
      <nav class="pages" aria-label="Pages">
        @for (p of d.pages; track p.no) {
          <button type="button" class="pg" [class.on]="p.no === page()" (click)="go(p.no)">
            <strong>{{ p.no }}</strong><span class="small muted">{{ p.width | number:'1.0-0' }}×{{ p.height | number:'1.0-0' }}</span>
            @if (countOn(p.no)) { <span class="chip info">{{ countOn(p.no) }}</span> }</button>
        }
      </nav>

      <!-- canvas -->
      <section class="canvas-wrap" aria-label="Page">
        <div class="ao-row wrap small toolbar">
          <span>Page {{ page() }} of {{ d.pages.length }} · {{ cur()?.width | number:'1.0-1' }} × {{ cur()?.height | number:'1.0-1' }} pt</span>
          <span class="spacer"></span>
          <button class="ao-btn ghost sm" type="button" (click)="zoomBy(-0.1)" aria-label="Zoom out">−</button>
          <span>{{ (zoom() * 100) | number:'1.0-0' }}%</span>
          <button class="ao-btn ghost sm" type="button" (click)="zoomBy(0.1)" aria-label="Zoom in">+</button>
          <button class="ao-btn ghost sm" type="button" (click)="zoom.set(1)">Fit width</button>
        </div>
        @if (placing(); as pl) { <p class="small place-hint">Draw a box on the page for <strong>{{ pl.label }}</strong> (or click to drop a default size). <button class="ao-btn ghost sm" type="button" (click)="placing.set(null)">Cancel</button></p> }
        @if (placingSig(); as ps) { <p class="small place-hint">Draw the signature box for <strong>{{ role(ps) }}</strong> where the e-Sign stamp must go (or click to drop 150 × 45 pt). <button class="ao-btn ghost sm" type="button" (click)="placingSig.set(null)">Cancel</button></p> }
        <div class="canvas" [style.width.px]="(cur()?.width ?? 0) * s()" [style.height.px]="(cur()?.height ?? 0) * s()"
             (pointerdown)="downOnPage($event)" [class.crosshair]="!!placing() || !!placingSig()">
          @if (img()) { <img [src]="img()" alt="" draggable="false" /> } @else { <div class="loading small muted">Loading page…</div> }
          @for (b of onPage(); track b.uid) {
            <div class="box" [class.sel]="b.uid === selected()" [class.check]="b.renderAs === 'CHECK'" [class.image]="b.renderAs === 'IMAGE'"
                 [style.left.px]="b.x * s()" [style.top.px]="(cur()!.height - b.y - b.height) * s()"
                 [style.width.px]="b.width * s()" [style.height.px]="b.height * s()"
                 (pointerdown)="downOnBox($event, b)" [attr.title]="title(b)">
              <span class="lbl">{{ short(b) }}</span>
              @if (b.uid === selected() && editable()) { <span class="handle" (pointerdown)="downOnHandle($event, b)"></span> }
            </div>
          }
          @for (g of sigsOnPage(); track g.uid) {
            <div class="box sig" [class.sel]="g.uid === selected()" [class.inactive]="!g.active"
                 [style.left.px]="g.x * s()" [style.top.px]="(cur()!.height - g.y - g.height) * s()"
                 [style.width.px]="g.width * s()" [style.height.px]="g.height * s()"
                 (pointerdown)="downOnBox($event, g)" [attr.title]="g.fieldId + ' · ' + role(g.signerRole) + ' · x ' + g.x + ' y ' + g.y + ' · ' + g.width + '×' + g.height + ' pt'">
              <span class="lbl sig-lbl">✍ {{ g.fieldId }} · {{ role(g.signerRole) }}{{ g.mandatory ? '' : ' (optional)' }}</span>
              @if (g.uid === selected() && editable()) { <span class="handle" (pointerdown)="downOnHandle($event, g)"></span> }
            </div>
          }
          @if (draft(); as r) { <div class="box drawing" [style.left.px]="r.l" [style.top.px]="r.t" [style.width.px]="r.w" [style.height.px]="r.h"></div> }
        </div>
      </section>

      <!-- side panel -->
      <aside class="side">
        <div class="ao-row tabs" role="tablist">
          <button type="button" role="tab" class="ao-btn sm" [class.secondary]="tab() !== 'fields'" (click)="tab.set('fields')">Fields</button>
          <button type="button" role="tab" class="ao-btn sm" [class.secondary]="tab() !== 'sigs'" (click)="tab.set('sigs')">Signatures ({{ sigs().length }})</button>
          <button type="button" role="tab" class="ao-btn sm" [class.secondary]="tab() !== 'atts'" (click)="tab.set('atts')">Attachments ({{ atts().length }})</button>
          <button type="button" role="tab" class="ao-btn sm" [class.secondary]="tab() !== 'box'" (click)="tab.set('box')" [disabled]="!sel() && !selSig()">Selected</button>
          <button type="button" role="tab" class="ao-btn sm" [class.secondary]="tab() !== 'problems'" (click)="tab.set('problems')">Checks ({{ errors().length }})</button>
        </div>

        @if (tab() === 'fields') {
          <input class="ao-input mt-8" placeholder="Search fields" aria-label="Search fields" [(ngModel)]="q" />
          <p class="small muted">@if (editable()) { Pick a field, then draw its box on the page. } @else { Fields of this form. }</p>
          <div class="cat">
            @for (g of groups(); track g) {
              <h3 class="small grp">{{ g }}</h3>
              @for (f of inGroup(g); track f.key) {
                <div class="cf">
                  <span>{{ f.label }} <span class="muted small">{{ f.type.toLowerCase() }}</span>
                    @if (isMandatory(f.key)) { <span class="chip warning" title="Mandatory on this form">req</span> }</span>
                  @if (editable()) {
                    <span class="ao-row">
                      @if (f.subjects.length > 1) {
                        <select class="ao-input mini" [attr.aria-label]="'Person for ' + f.label" [(ngModel)]="subjectChoice[f.key]">
                          @for (s of f.subjects; track s) { <option [value]="s">{{ subj(s) }}</option> }</select>
                      }
                      <button type="button" class="ao-btn ghost sm" (click)="startPlacing(f)">Place</button>
                    </span>
                  }
                </div>
              }
            }
          </div>
        }

        @if (tab() === 'atts') {
          <p class="small muted mt-8">Customer documents added after the form's pages, in this order. A mandatory document that is missing stops the form
            from being generated; an optional one is skipped.</p>
          <ul class="plain small mt-8">
            @for (a of atts(); track $index; let i = $index) {
              <li class="att-row">
                <span>{{ i + 1 }}. {{ attLabel(a.docType) }} · {{ attSubject(a.subject) }}</span>
                @if (editable()) {
                  <label class="small"><input type="checkbox" [checked]="a.mandatory" (change)="toggleAtt(i)"> mandatory</label>
                  <button type="button" class="linkish" (click)="moveAtt(i, -1)" [disabled]="i === 0" aria-label="Move up">↑</button>
                  <button type="button" class="linkish" (click)="moveAtt(i, 1)" [disabled]="i === atts().length - 1" aria-label="Move down">↓</button>
                  <button type="button" class="linkish" (click)="removeAtt(i)">Remove</button>
                } @else if (a.mandatory) { <span class="chip outline">mandatory</span> }
              </li>
            } @empty { <li class="muted">No attachments: the generated PDF is the form only.</li> }
          </ul>
          @if (editable() && attachable(); as ab) {
            <div class="ao-stack tight mt-8">
              <select class="ao-input" [(ngModel)]="newAttDoc" aria-label="Document">
                @for (d of ab.documents; track d.docType) { <option [value]="d.docType">{{ d.label }}</option> }
              </select>
              <select class="ao-input" [(ngModel)]="newAttSubject" aria-label="Whose document">
                @for (x of ab.subjects; track x) { <option [value]="x">{{ attSubject(x) }}</option> }
              </select>
              <button type="button" class="ao-btn sm" (click)="addAtt()">+ Add attachment</button>
            </div>
          }
        }

        @if (tab() === 'sigs') {
          <p class="small muted mt-8">Where the client signs. Each box is sent to Digio with its page and corners, so the e-Sign stamp lands exactly there.
            Add as many boxes as the form needs, on any page.</p>
          @if (editable()) {
            <div class="ao-stack tight">
              @for (r of roles(); track r) { <button type="button" class="ao-btn sm" (click)="startSig(r)">+ Add signature field · {{ role(r) }}</button> }
            </div>
          }
          <ul class="plain small mt-8">
            @for (g of sigs(); track g.uid) {
              <li><button type="button" class="linkish" (click)="pick(g)">✍ {{ g.fieldId }} · {{ role(g.signerRole) }} · page {{ g.pageNo }}</button>
                @if (!g.mandatory) { <span class="chip outline">optional</span> } @if (!g.active) { <span class="chip outline">inactive</span> }</li>
            } @empty { <li class="muted">No signature box yet. The form cannot be published without one for {{ role(roles()[0]) }}.</li> }
          </ul>
          <button type="button" class="ao-btn ghost sm mt-8" (click)="showDigio()">Show the Digio payload (saved version)</button>
          @if (digio(); as dj) { <pre class="digio small">{{ dj }}</pre> }
        }

        @if (tab() === 'box' && selSig(); as g) {
          <div class="ao-stack tight mt-8 small">
            <div><strong>Signature {{ g.fieldId }}</strong> · page {{ g.pageNo }}</div>
            <div class="grid2">
              <label class="ao-field">Field ID<input class="ao-input mono" maxlength="20" [disabled]="!editable()" [ngModel]="g.fieldId" (ngModelChange)="setSig(g, 'fieldId', ($event || '').toUpperCase())" /></label>
              <label class="ao-field">Signer<select class="ao-input" [disabled]="!editable()" [ngModel]="g.signerRole" (ngModelChange)="setSig(g, 'signerRole', $event)">
                @for (r of roles(); track r) { <option [value]="r">{{ role(r) }}</option> }</select></label>
            </div>
            <div class="grid4">
              <label class="ao-field">X (pt)<input class="ao-input" type="number" step="0.5" [disabled]="!editable()" [ngModel]="g.x" (ngModelChange)="setSig(g, 'x', +$event)" /></label>
              <label class="ao-field">Y (pt)<input class="ao-input" type="number" step="0.5" [disabled]="!editable()" [ngModel]="g.y" (ngModelChange)="setSig(g, 'y', +$event)" /></label>
              <label class="ao-field">Width<input class="ao-input" type="number" step="0.5" [disabled]="!editable()" [ngModel]="g.width" (ngModelChange)="setSig(g, 'width', +$event)" /></label>
              <label class="ao-field">Height<input class="ao-input" type="number" step="0.5" [disabled]="!editable()" [ngModel]="g.height" (ngModelChange)="setSig(g, 'height', +$event)" /></label>
            </div>
            <p class="muted mb-0">Digio corners: llx {{ g.x + (cur()?.cropX ?? 0) }}, lly {{ g.y + (cur()?.cropY ?? 0) }}, urx {{ g.x + g.width + (cur()?.cropX ?? 0) }},
              ury {{ g.y + g.height + (cur()?.cropY ?? 0) }} (points, page {{ g.pageNo }}). Signature type: Aadhaar e-Sign.</p>
            <div class="ao-row wrap">
              <label class="ao-check"><input type="checkbox" [disabled]="!editable()" [ngModel]="g.mandatory" (ngModelChange)="setSig(g, 'mandatory', $event)" /> Mandatory</label>
              <label class="ao-check"><input type="checkbox" [disabled]="!editable()" [ngModel]="g.active" (ngModelChange)="setSig(g, 'active', $event)" /> Active</label>
              <label class="ao-field" style="width:110px">Order<input class="ao-input" type="number" min="1" [disabled]="!editable()" [ngModel]="g.displayOrder" (ngModelChange)="setSig(g, 'displayOrder', +$event)" /></label>
            </div>
            @if (editable()) { <div class="ao-row"><button type="button" class="ao-btn ghost sm danger" (click)="removeSig(g)">Remove</button></div> }
          </div>
        }

        @if (tab() === 'box' && sel(); as b) {
          <div class="ao-stack tight mt-8 small">
            <div><strong>{{ fieldLabel(b.fieldKey) }}</strong>@if (b.subject) { · {{ subj(b.subject) }} } · page {{ b.pageNo }}</div>
            @if (catField(b.fieldKey)?.subjects?.length) {
              <label class="ao-field">Person<select class="ao-input" [disabled]="!editable()" [ngModel]="b.subject" (ngModelChange)="set(b, 'subject', $event)">
                @for (s of catField(b.fieldKey)!.subjects; track s) { <option [value]="s">{{ subj(s) }}</option> }</select></label>
            }
            <div class="grid4">
              <label class="ao-field">X (pt)<input class="ao-input" type="number" step="0.5" [disabled]="!editable()" [ngModel]="b.x" (ngModelChange)="set(b, 'x', +$event)" /></label>
              <label class="ao-field">Y (pt)<input class="ao-input" type="number" step="0.5" [disabled]="!editable()" [ngModel]="b.y" (ngModelChange)="set(b, 'y', +$event)" /></label>
              <label class="ao-field">Width<input class="ao-input" type="number" step="0.5" [disabled]="!editable()" [ngModel]="b.width" (ngModelChange)="set(b, 'width', +$event)" /></label>
              <label class="ao-field">Height<input class="ao-input" type="number" step="0.5" [disabled]="!editable()" [ngModel]="b.height" (ngModelChange)="set(b, 'height', +$event)" /></label>
            </div>
            <p class="muted mb-0">Points from the page's bottom-left corner. Arrow keys move the box by 1 pt (Shift: 10 pt).</p>
            @if (catField(b.fieldKey)?.type !== 'IMAGE') {
              <label class="ao-field">Show as<select class="ao-input" [disabled]="!editable()" [ngModel]="b.renderAs" (ngModelChange)="set(b, 'renderAs', $event)">
                <option value="TEXT">Text</option>
                @if (catField(b.fieldKey)?.type === 'CHOICE' || catField(b.fieldKey)?.type === 'MULTI') { <option value="CHECK">Tick when…</option> }</select></label>
            }
            @if (b.renderAs === 'CHECK') {
              <label class="ao-field">Tick when the value is<select class="ao-input" [disabled]="!editable()" [ngModel]="b.matchValue" (ngModelChange)="set(b, 'matchValue', $event)">
                @for (c of catField(b.fieldKey)?.choices ?? []; track c) { <option [value]="c">{{ c }}</option> }</select></label>
            }
            @if (b.renderAs === 'TEXT') {
              <div class="grid2">
                <label class="ao-field">Font<select class="ao-input" [disabled]="!editable()" [ngModel]="b.fontFamily" (ngModelChange)="set(b, 'fontFamily', $event)">
                  <option value="HELVETICA">Helvetica</option><option value="HELVETICA_BOLD">Helvetica bold</option><option value="TIMES">Times</option><option value="COURIER">Courier</option></select></label>
                <label class="ao-field">Size (pt)<input class="ao-input" type="number" min="4" max="36" step="0.5" [disabled]="!editable()" [ngModel]="b.fontSize" (ngModelChange)="set(b, 'fontSize', +$event)" /></label>
                <label class="ao-field">Align<select class="ao-input" [disabled]="!editable()" [ngModel]="b.align" (ngModelChange)="set(b, 'align', $event)">
                  <option value="LEFT">Left</option><option value="CENTER">Centre</option><option value="RIGHT">Right</option></select></label>
                <label class="ao-field">Case<select class="ao-input" [disabled]="!editable()" [ngModel]="b.textCase" (ngModelChange)="set(b, 'textCase', $event)">
                  <option value="AS_IS">As stored</option><option value="UPPER">UPPER</option><option value="LOWER">lower</option></select></label>
              </div>
              @if (catField(b.fieldKey)?.type === 'DATE') {
                <label class="ao-field">Date format<input class="ao-input mono" [disabled]="!editable()" [ngModel]="b.dateFormat" (ngModelChange)="set(b, 'dateFormat', $event)" placeholder="dd/MM/yyyy" /></label>
              }
              <label class="ao-field">Character boxes: width of one box in pt (blank = normal text)
                <input class="ao-input" type="number" min="0" step="0.5" [disabled]="!editable()" [ngModel]="b.charSpacing" (ngModelChange)="set(b, 'charSpacing', $event === '' || $event === null ? null : +$event)" /></label>
            }
            <details [open]="!!b.cond"><summary>Show only when…</summary>
              <div class="ao-stack tight mt-8">
                <select class="ao-input" aria-label="Condition field" [disabled]="!editable()" [ngModel]="b.cond?.field ?? ''" (ngModelChange)="setCond(b, 'field', $event)">
                  <option value="">Always show</option>
                  @for (f of catalogue()?.fields ?? []; track f.key) { @if (f.type !== 'IMAGE') { <option [value]="f.key">{{ f.label }}</option> } }</select>
                @if (b.cond?.field) {
                  @if (catField(b.cond!.field)?.subjects?.length) {
                    <select class="ao-input" aria-label="Condition person" [disabled]="!editable()" [ngModel]="b.cond!.subject" (ngModelChange)="setCond(b, 'subject', $event)">
                      @for (s of catField(b.cond!.field)!.subjects; track s) { <option [value]="s">{{ subj(s) }}</option> }</select>
                  }
                  <select class="ao-input" aria-label="Condition operator" [disabled]="!editable()" [ngModel]="b.cond!.op" (ngModelChange)="setCond(b, 'op', $event)">
                    <option value="eq">is</option><option value="ne">is not</option><option value="in">is one of (comma separated)</option>
                    <option value="contains">contains (segments)</option><option value="notEmpty">is filled</option><option value="empty">is empty</option></select>
                  @if (b.cond!.op !== 'empty' && b.cond!.op !== 'notEmpty') {
                    @if (catField(b.cond!.field)?.choices?.length && b.cond!.op !== 'in') {
                      <select class="ao-input" aria-label="Condition value" [disabled]="!editable()" [ngModel]="b.cond!.value" (ngModelChange)="setCond(b, 'value', $event)">
                        @for (c of catField(b.cond!.field)!.choices; track c) { <option [value]="c">{{ c }}</option> }</select>
                    } @else {
                      <input class="ao-input" aria-label="Condition value" [disabled]="!editable()" [ngModel]="b.cond!.value" (ngModelChange)="setCond(b, 'value', $event)" />
                    }
                  }
                }
              </div>
            </details>
            @if (editable()) { <div class="ao-row"><button type="button" class="ao-btn ghost sm" (click)="duplicate(b)">Duplicate</button>
              <button type="button" class="ao-btn ghost sm danger" (click)="removeBox(b)">Remove</button></div> }
          </div>
        }

        @if (tab() === 'problems') {
          <ul class="plain small mt-8">
            @for (p of d.problems; track $index) { <li [class.err]="p.severity === 'ERROR'">{{ p.message }}@if (p.pageNo) { · page {{ p.pageNo }} }</li> }
            @empty { <li class="muted">No problems. Save first to re-check after changes.</li> }
          </ul>
          <p class="small muted">Publishing needs every check above to pass, including a mandatory signature box.</p>
        }
      </aside>
    </div>
  } @else { <p class="muted">Loading…</p> }`,
  styles: [`
    .designer { display: grid; grid-template-columns: 110px minmax(0, 1fr) 320px; gap: 12px; align-items: start; }
    @media (max-width: 1000px) { .designer { grid-template-columns: 1fr; } .pages { flex-direction: row; overflow-x: auto; max-height: none; } }
    .pages { display: flex; flex-direction: column; gap: 4px; max-height: 78vh; overflow-y: auto; }
    .pg { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: 6px 8px; border: 1px solid var(--ao-line); border-radius: 6px; background: var(--ao-surface, #fff); cursor: pointer; text-align: left; }
    .pg.on { border-color: var(--ao-brand); background: var(--ao-brand-soft); }
    .canvas-wrap { min-width: 0; }
    .toolbar { align-items: center; gap: 6px; margin-bottom: 6px; } .spacer { flex: 1; }
    .canvas { position: relative; border: 1px solid var(--ao-line); background: #fff; user-select: none; touch-action: none; margin: 0 auto; }
    .canvas-wrap { overflow: auto; max-height: 80vh; }
    .canvas.crosshair { cursor: crosshair; }
    .canvas img { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
    .loading { position: absolute; inset: 0; display: grid; place-items: center; }
    .box { position: absolute; border: 1.5px solid #0b6e70; background: rgba(11,110,112,0.10); cursor: move; box-sizing: border-box; }
    .box.check { border-color: #7a4cc2; background: rgba(122,76,194,0.12); }
    .box.image { border-color: #b26a00; background: rgba(178,106,0,0.10); }
    .box.sel { outline: 2px solid #f0a500; z-index: 2; }
    .box.drawing { border-style: dashed; background: rgba(240,165,0,0.15); pointer-events: none; }
    .lbl { position: absolute; left: 1px; top: -13px; font-size: 10px; line-height: 12px; white-space: nowrap; background: rgba(255,255,255,0.85); color: #0b4d4f; padding: 0 2px; pointer-events: none; }
    .handle { position: absolute; right: -5px; bottom: -5px; width: 10px; height: 10px; background: #f0a500; border: 1px solid #fff; cursor: nwse-resize; }
    .side { border: 1px solid var(--ao-line); border-radius: 8px; padding: 8px; max-height: 82vh; overflow-y: auto; background: var(--ao-surface, #fff); }
    .cat .grp { margin: 10px 0 2px; color: var(--ao-muted, #5b6b70); }
    .cf { display: flex; justify-content: space-between; align-items: center; gap: 6px; padding: 3px 0; border-bottom: 1px solid var(--ao-line); font-size: 0.85rem; }
    .mini { width: auto; min-height: 30px; padding: 2px 4px; font-size: 0.8rem; }
    .grid4 { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; } .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .plain { list-style: none; padding: 0; margin: 0; } .plain li { padding: 3px 0; } .plain li.err { color: #b42318; }
    .place-hint { background: #fff6e0; padding: 4px 8px; border-radius: 6px; }
    .danger { color: #b42318; }
    .box.sig { border: 2px dashed #c0392b; background: rgba(192,57,43,0.10); }
    .box.sig.inactive { opacity: 0.45; }
    .sig-lbl { color: #8e2a1f; }
    .linkish { background: none; border: 0; padding: 0; color: var(--ao-brand); cursor: pointer; text-align: left; font: inherit; }
    .digio { background: #f4f6f7; border: 1px solid var(--ao-line); border-radius: 6px; padding: 6px; max-height: 260px; overflow: auto; white-space: pre-wrap; word-break: break-all; }
    .att-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 3px 0; }
  `],
})
export class PdfDesignerComponent implements OnInit, OnDestroy {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly session = inject(SessionService);
  private readonly route = inject(ActivatedRoute);
  readonly detail = signal<Detail | null>(null);
  readonly catalogue = signal<Catalogue | null>(null);
  readonly boxes = signal<Box[]>([]);
  readonly page = signal(1);
  readonly zoom = signal(1);
  readonly img = signal<string | null>(null);
  readonly selected = signal<number | null>(null);
  readonly dirty = signal(false);
  readonly busy = signal(false);
  readonly tab = signal<'fields' | 'sigs' | 'atts' | 'box' | 'problems'>('fields');
  readonly atts = signal<Att[]>([]);
  readonly attachable = signal<Attachable | null>(null);
  newAttDoc = '';
  newAttSubject = '';
  readonly sigs = signal<SigBox[]>([]);
  readonly placingSig = signal<string | null>(null);
  readonly digio = signal<string | null>(null);
  readonly placing = signal<CatField & { subject?: string } | null>(null);
  readonly draft = signal<{ l: number; t: number; w: number; h: number } | null>(null);
  readonly containerWidth = signal(800);
  subjectChoice: Record<string, string> = {};
  q = '';
  private id = '';
  private uid = 1;
  private imgUrl: string | null = null;
  private drag: { kind: 'move' | 'resize' | 'draw'; box?: Box | SigBox; sx: number; sy: number; ox: number; oy: number; ow: number; oh: number } | null = null;

  readonly cur = computed(() => this.detail()?.pages.find(p => p.no === this.page()) ?? null);
  /** Pixels per point: the page fits the canvas width at 100% zoom. */
  readonly s = computed(() => { const p = this.cur(); return p ? (this.containerWidth() / p.width) * this.zoom() : 1; });
  readonly onPage = computed(() => this.boxes().filter(b => b.pageNo === this.page()));
  readonly sel = computed(() => this.boxes().find(b => b.uid === this.selected()) ?? null);
  readonly sigsOnPage = computed(() => this.sigs().filter(g => g.pageNo === this.page()));
  readonly selSig = computed(() => this.sigs().find(g => g.uid === this.selected()) ?? null);
  readonly roles = computed(() => this.detail()?.template.docType === 'KRA_KYC' ? ['HOLDER'] : ['PRIMARY', 'JOINT_2', 'JOINT_3']);
  readonly errors = computed(() => (this.detail()?.problems ?? []).filter(p => p.severity === 'ERROR'));
  readonly editable = computed(() => !!this.detail()?.editable && this.session.hasPermission('PDF_TEMPLATE_MANAGE'));

  docLabel(d: string): string { return DOC_LABEL[d] ?? d; }
  subj(s: string): string { return SUBJECT_LABEL[s] ?? s; }
  catField(key: string): CatField | undefined { return this.catalogue()?.fields.find(f => f.key === key); }
  fieldLabel(key: string): string { return this.catField(key)?.label ?? key; }
  isMandatory(key: string): boolean { return (this.catalogue()?.mandatory ?? []).some(m => m === key || m.startsWith(key + '@')); }
  countOn(p: number): number { return this.boxes().filter(b => b.pageNo === p).length + this.sigs().filter(g => g.pageNo === p).length; }
  role(r: string): string { return ROLE_LABEL[r] ?? r; }
  short(b: Box): string { return this.fieldLabel(b.fieldKey) + (b.subject && b.subject !== 'SELF' ? ' · ' + b.subject : '') + (b.renderAs === 'CHECK' ? ' = ' + b.matchValue : ''); }
  title(b: Box): string { return `${this.short(b)} · x ${b.x} y ${b.y} · ${b.width}×${b.height} pt`; }
  groups(): string[] { return [...new Set(this.filtered().map(f => f.group))]; }
  inGroup(g: string): CatField[] { return this.filtered().filter(f => f.group === g); }
  private filtered(): CatField[] {
    const q = this.q.trim().toLowerCase();
    return (this.catalogue()?.fields ?? []).filter(f => !q || f.label.toLowerCase().includes(q) || f.key.toLowerCase().includes(q));
  }

  ngOnInit(): void {
    this.id = this.route.snapshot.paramMap.get('id') ?? '';
    this.measure();
    this.api.get<Detail>(`/admin/pdf-templates/${this.id}`).subscribe({
      next: d => {
        this.apply(d);
        this.api.get<Catalogue>('/admin/pdf-templates/field-catalogue', { docType: d.template.docType }).subscribe({
          next: c => { this.catalogue.set(c); c.fields.forEach(f => { if (f.subjects.length) this.subjectChoice[f.key] = f.subjects[0]; }); },
          error: e => this.toast.error(apiError(e).message),
        });
        this.api.get<Attachable>('/admin/pdf-templates/attachable', { docType: d.template.docType }).subscribe({
          next: a => { this.attachable.set(a); this.newAttDoc = a.documents[0]?.docType ?? ''; this.newAttSubject = a.subjects[0] ?? ''; },
          error: e => this.toast.error(apiError(e).message),
        });
        this.loadImage();
      },
      error: e => this.toast.error(apiError(e).message),
    });
  }

  ngOnDestroy(): void { if (this.imgUrl) URL.revokeObjectURL(this.imgUrl); }

  @HostListener('window:resize') measure(): void {
    const w = Math.min(window.innerWidth - (window.innerWidth > 1000 ? 520 : 60), 1000);
    this.containerWidth.set(Math.max(320, w));
  }

  @HostListener('window:beforeunload', ['$event']) unsaved(ev: BeforeUnloadEvent): void { if (this.dirty()) ev.preventDefault(); }

  private apply(d: Detail): void {
    this.detail.set(d);
    this.boxes.set(d.fields.map(f => ({ ...f, uid: this.uid++, x: +f.x, y: +f.y, width: +f.width, height: +f.height, fontSize: +f.fontSize,
      charSpacing: f.charSpacing == null ? null : +f.charSpacing, cond: f.conditionJson ? JSON.parse(f.conditionJson) : null })));
    this.sigs.set((d.signatures?.signatureFields ?? []).map(g => ({ uid: this.uid++, kind: 'sig' as const, fieldId: g.fieldId, signerRole: g.signerRole,
      pageNo: g.pageNumber, x: +g.x, y: +g.y, width: +g.width, height: +g.height, mandatory: g.mandatory, displayOrder: g.displayOrder, active: g.active })));
    this.atts.set((d.attachments ?? []).map(a => ({ docType: a.docType, label: a.label, subject: a.subject, mandatory: a.mandatory, conditionJson: a.conditionJson ?? null })));
    this.digio.set(null);
    this.dirty.set(false);
  }

  attLabel(t: string): string { return this.attachable()?.documents.find(d => d.docType === t)?.label ?? this.atts().find(a => a.docType === t)?.label ?? t; }
  attSubject(x: string): string { return ATT_SUBJECT[x] ?? x; }
  addAtt(): void {
    if (!this.newAttDoc || !this.newAttSubject) return;
    if (this.atts().some(a => a.docType === this.newAttDoc && a.subject === this.newAttSubject)) { this.toast.error('That document is already listed'); return; }
    this.atts.update(l => [...l, { docType: this.newAttDoc, subject: this.newAttSubject, mandatory: false, conditionJson: null }]);
    this.dirty.set(true);
  }
  toggleAtt(i: number): void { this.atts.update(l => l.map((a, j) => j === i ? { ...a, mandatory: !a.mandatory } : a)); this.dirty.set(true); }
  removeAtt(i: number): void { this.atts.update(l => l.filter((_, j) => j !== i)); this.dirty.set(true); }
  moveAtt(i: number, d: number): void {
    this.atts.update(l => { const c = [...l]; const [x] = c.splice(i, 1); c.splice(i + d, 0, x); return c; });
    this.dirty.set(true);
  }

  go(p: number): void { this.page.set(p); this.selected.set(null); this.loadImage(); }
  zoomBy(d: number): void { this.zoom.set(Math.min(3, Math.max(0.4, Math.round((this.zoom() + d) * 10) / 10))); }

  private loadImage(): void {
    this.img.set(null);
    this.api.blob(`/admin/pdf-templates/${this.id}/pages/${this.page()}`).subscribe({
      next: b => { if (this.imgUrl) URL.revokeObjectURL(this.imgUrl); this.imgUrl = URL.createObjectURL(b); this.img.set(this.imgUrl); },
      error: e => this.toast.error(apiError(e).message),
    });
  }

  // ---- placing and dragging (pointer events; everything converted back to points) -----------------------------
  startPlacing(f: CatField): void {
    this.placing.set({ ...f, subject: f.subjects.length ? (this.subjectChoice[f.key] ?? f.subjects[0]) : undefined });
    this.selected.set(null);
  }

  startSig(r: string): void { this.placingSig.set(r); this.placing.set(null); this.selected.set(null); }

  pick(g: SigBox): void { if (g.pageNo !== this.page()) this.go(g.pageNo); this.selected.set(g.uid); this.tab.set('box'); }

  downOnPage(ev: PointerEvent): void {
    if ((!this.placing() && !this.placingSig()) || !this.editable()) { this.selected.set(null); return; }
    const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    this.drag = { kind: 'draw', sx: ev.clientX - r.left, sy: ev.clientY - r.top, ox: 0, oy: 0, ow: 0, oh: 0 };
    this.draft.set({ l: this.drag.sx, t: this.drag.sy, w: 0, h: 0 });
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
  }

  downOnBox(ev: PointerEvent, b: Box | SigBox): void {
    ev.stopPropagation();
    this.selected.set(b.uid);
    this.tab.set('box');
    if (!this.editable() || this.placing() || this.placingSig()) return;
    this.drag = { kind: 'move', box: b, sx: ev.clientX, sy: ev.clientY, ox: b.x, oy: b.y, ow: b.width, oh: b.height };
    (ev.target as HTMLElement).setPointerCapture(ev.pointerId);
  }

  downOnHandle(ev: PointerEvent, b: Box | SigBox): void {
    ev.stopPropagation();
    this.drag = { kind: 'resize', box: b, sx: ev.clientX, sy: ev.clientY, ox: b.x, oy: b.y, ow: b.width, oh: b.height };
    (ev.target as HTMLElement).setPointerCapture(ev.pointerId);
  }

  @HostListener('pointermove', ['$event']) move(ev: PointerEvent): void {
    const d = this.drag;
    const p = this.cur();
    if (!d || !p) return;
    const s = this.s();
    if (d.kind === 'draw') {
      const canvas = (ev.target as HTMLElement).closest('.canvas') as HTMLElement | null;
      if (!canvas) return;
      const r = canvas.getBoundingClientRect();
      const x = Math.min(Math.max(ev.clientX - r.left, 0), p.width * s);
      const y = Math.min(Math.max(ev.clientY - r.top, 0), p.height * s);
      this.draft.set({ l: Math.min(d.sx, x), t: Math.min(d.sy, y), w: Math.abs(x - d.sx), h: Math.abs(y - d.sy) });
      return;
    }
    const dx = (ev.clientX - d.sx) / s;
    const dy = (ev.clientY - d.sy) / s;
    const b = d.box!;
    const apply = (patch: { x?: number; y?: number; width?: number; height?: number }) =>
      'kind' in b ? this.updateSig(b, patch) : this.update(b, patch);
    const min = 'kind' in b ? 18 : 3;
    if (d.kind === 'move') {
      // screen y grows downwards, PDF y upwards
      apply({ x: this.clamp(d.ox + dx, 0, p.width - b.width), y: this.clamp(d.oy - dy, 0, p.height - b.height) });
    } else {
      const w = this.clamp(d.ow + dx, min, p.width - b.x);
      const h = this.clamp(d.oh + dy, min, d.oy + d.oh);
      apply({ width: w, height: h, y: d.oy + d.oh - h });
    }
  }

  @HostListener('pointerup') up(): void {
    const d = this.drag;
    this.drag = null;
    if (!d || d.kind !== 'draw') return;
    const pl = this.placing();
    const p = this.cur();
    const r = this.draft();
    this.draft.set(null);
    const sr = this.placingSig();
    if (sr && p && r) { this.addSig(sr, p, r); return; }
    if (!pl || !p || !r) return;
    const s = this.s();
    const def = pl.type === 'IMAGE' ? [80, 100] : pl.type === 'CHOICE' || pl.type === 'MULTI' ? [12, 12] : [160, 14];
    let w = r.w / s, h = r.h / s, x = r.l / s;
    if (w < 3 || h < 3) { w = def[0]; h = def[1]; }
    w = Math.min(w, p.width - x);
    let y = p.height - r.t / s - h;
    y = this.clamp(y, 0, p.height - h);
    const box: Box = { uid: this.uid++, fieldKey: pl.key, subject: pl.subject ?? null, pageNo: p.no, x: this.r2(x), y: this.r2(y), width: this.r2(w), height: this.r2(h),
      renderAs: pl.type === 'IMAGE' ? 'IMAGE' : (pl.type === 'CHOICE' || pl.type === 'MULTI') && w < 30 ? 'CHECK' : 'TEXT',
      fontFamily: 'HELVETICA', fontSize: 9, align: 'LEFT', textCase: 'AS_IS', dateFormat: pl.type === 'DATE' ? 'dd/MM/yyyy' : null, charSpacing: null,
      matchValue: (pl.type === 'CHOICE' || pl.type === 'MULTI') ? pl.choices[0] : null, cond: null };
    this.boxes.update(list => [...list, box]);
    this.selected.set(box.uid);
    this.tab.set('box');
    this.placing.set(null);
    this.dirty.set(true);
  }

  private addSig(roleCode: string, p: Page, r: { l: number; t: number; w: number; h: number }): void {
    const s = this.s();
    let w = r.w / s, h = r.h / s;
    if (w < 50 || h < 18) { w = 150; h = 45; }
    const x = this.clamp(r.l / s, 0, p.width - w);
    const y = this.clamp(p.height - r.t / s - h, 0, p.height - h);
    const used = new Set(this.sigs().map(g => g.fieldId));
    let n = 1;
    while (used.has('SIGN_' + String(n).padStart(2, '0'))) n++;
    const g: SigBox = { uid: this.uid++, kind: 'sig', fieldId: 'SIGN_' + String(n).padStart(2, '0'), signerRole: roleCode, pageNo: p.no,
      x: this.r2(x), y: this.r2(y), width: this.r2(Math.min(w, p.width)), height: this.r2(Math.min(h, p.height)), mandatory: true,
      displayOrder: this.sigs().length + 1, active: true };
    this.sigs.update(list => [...list, g]);
    this.selected.set(g.uid);
    this.tab.set('box');
    this.placingSig.set(null);
    this.dirty.set(true);
  }

  private updateSig(g: SigBox, patch: Partial<SigBox>): void {
    const rounded: Partial<SigBox> = {};
    for (const [k, v] of Object.entries(patch)) (rounded as Record<string, unknown>)[k] = typeof v === 'number' ? this.r2(v) : v;
    this.sigs.update(list => list.map(x => x.uid === g.uid ? { ...x, ...rounded } : x));
    this.dirty.set(true);
  }

  setSig(g: SigBox, k: keyof SigBox, v: unknown): void {
    if (typeof v === 'number' && Number.isNaN(v)) return;
    this.updateSig(g, { [k]: v } as Partial<SigBox>);
  }

  removeSig(g: SigBox): void {
    this.sigs.update(list => list.filter(x => x.uid !== g.uid));
    this.selected.set(null);
    this.tab.set('sigs');
    this.dirty.set(true);
  }

  showDigio(): void {
    this.api.get<unknown>(`/admin/pdf-templates/${this.id}/signatures/digio`).subscribe({
      next: j => this.digio.set(JSON.stringify(j, null, 2)), error: e => this.toast.error(apiError(e).message),
    });
  }

  @HostListener('window:keydown', ['$event']) key(ev: KeyboardEvent): void {
    const g = this.selSig();
    const pg = this.cur();
    if (g && pg && this.editable()) {
      const t0 = ev.target as HTMLElement;
      if (t0 && ['INPUT', 'SELECT', 'TEXTAREA'].includes(t0.tagName)) return;
      const st = ev.shiftKey ? 10 : 1;
      const mv: Record<string, [number, number]> = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, st], ArrowDown: [0, -st] };
      if (mv[ev.key]) {
        ev.preventDefault();
        this.updateSig(g, { x: this.clamp(g.x + mv[ev.key][0], 0, pg.width - g.width), y: this.clamp(g.y + mv[ev.key][1], 0, pg.height - g.height) });
      } else if (ev.key === 'Delete') {
        this.removeSig(g);
      } else if (ev.key === 'Escape') {
        this.placingSig.set(null);
        this.selected.set(null);
      }
      return;
    }
    const b = this.sel();
    const p = this.cur();
    if (!b || !p || !this.editable()) return;
    const t = ev.target as HTMLElement;
    if (t && ['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName)) return;
    const step = ev.shiftKey ? 10 : 1;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[ev.key]) {
      ev.preventDefault();
      this.update(b, { x: this.clamp(b.x + moves[ev.key][0], 0, p.width - b.width), y: this.clamp(b.y + moves[ev.key][1], 0, p.height - b.height) });
    } else if (ev.key === 'Delete') {
      this.removeBox(b);
    } else if (ev.key === 'Escape') {
      this.placing.set(null);
      this.placingSig.set(null);
      this.selected.set(null);
    }
  }

  private update(b: Box, patch: Partial<Box>): void {
    const rounded: Partial<Box> = {};
    for (const [k, v] of Object.entries(patch)) (rounded as Record<string, unknown>)[k] = typeof v === 'number' ? this.r2(v) : v;
    this.boxes.update(list => list.map(x => x.uid === b.uid ? { ...x, ...rounded } : x));
    this.dirty.set(true);
  }

  set(b: Box, k: keyof Box, v: unknown): void {
    if (typeof v === 'number' && Number.isNaN(v)) return;
    const patch = { [k]: v } as Partial<Box>;
    if (k === 'renderAs' && v === 'CHECK' && !b.matchValue) patch.matchValue = this.catField(b.fieldKey)?.choices[0] ?? null;
    this.update(b, patch);
  }

  setCond(b: Box, k: 'field' | 'subject' | 'op' | 'value', v: string): void {
    if (k === 'field' && !v) { this.update(b, { cond: null }); return; }
    const c = { ...(b.cond ?? { field: '', op: 'eq', value: '' }) } as NonNullable<Box['cond']>;
    (c as Record<string, unknown>)[k] = v;
    if (k === 'field') {
      const f = this.catField(v);
      c.subject = f?.subjects.length ? f.subjects[0] : null;
      c.value = f?.choices.length ? f.choices[0] : '';
    }
    this.update(b, { cond: c });
  }

  duplicate(b: Box): void {
    const p = this.cur()!;
    const copy: Box = { ...b, uid: this.uid++, y: this.clamp(b.y - b.height - 4, 0, p.height - b.height) };
    this.boxes.update(list => [...list, copy]);
    this.selected.set(copy.uid);
    this.dirty.set(true);
  }

  removeBox(b: Box): void {
    this.boxes.update(list => list.filter(x => x.uid !== b.uid));
    this.selected.set(null);
    this.tab.set('fields');
    this.dirty.set(true);
  }

  private clamp(v: number, lo: number, hi: number): number { return Math.min(Math.max(v, lo), Math.max(lo, hi)); }
  private r2(v: number): number { return Math.round(v * 100) / 100; }

  // ---- save / preview -----------------------------------------------------------------------------------------------
  save(): void {
    const body = this.boxes().map(b => ({ fieldKey: b.fieldKey, subject: b.subject ?? null, pageNo: b.pageNo, x: b.x, y: b.y, width: b.width, height: b.height,
      renderAs: b.renderAs, fontFamily: b.fontFamily, fontSize: b.fontSize, align: b.align, textCase: b.textCase, dateFormat: b.dateFormat || null,
      charSpacing: b.charSpacing || null, matchValue: b.renderAs === 'CHECK' ? b.matchValue : null,
      conditionJson: b.cond?.field ? JSON.stringify(b.cond) : null }));
    const sigBody = this.sigs().map(g => ({ fieldId: g.fieldId, signerRole: g.signerRole, signatureType: 'AADHAAR_ESIGN', pageNumber: g.pageNo,
      pageWidth: 0, pageHeight: 0, x: g.x, y: g.y, width: g.width, height: g.height, mandatory: g.mandatory, displayOrder: g.displayOrder, active: g.active }));
    const attBody = this.atts().map(a => ({ docType: a.docType, subject: a.subject, mandatory: a.mandatory, conditionJson: a.conditionJson ?? null }));
    this.busy.set(true);
    this.api.put<Detail>(`/admin/pdf-templates/${this.id}/fields`, body).pipe(
      switchMap(() => this.api.put<Detail>(`/admin/pdf-templates/${this.id}/signatures`, sigBody)),
      switchMap(() => this.api.put<Detail>(`/admin/pdf-templates/${this.id}/attachments`, attBody)),
    ).subscribe({
      next: d => {
        this.busy.set(false);
        const sel = this.sel();
        this.apply(d);
        if (sel) this.selected.set(this.boxes().find(b => b.fieldKey === sel.fieldKey && b.pageNo === sel.pageNo && b.x === sel.x && b.y === sel.y)?.uid ?? null);
        this.toast.show(d.problems.some(p => p.severity === 'ERROR') ? `Saved · ${d.problems.filter(p => p.severity === 'ERROR').length} check(s) still open` : 'Saved · all checks pass');
      },
      error: e => {
        this.busy.set(false);
        const err = apiError(e) as { message: string; details?: { problems?: string[] } };
        this.toast.error(err.details?.problems?.length ? `${err.message}: ${err.details.problems.slice(0, 3).join('; ')}` : err.message);
      },
    });
  }

  preview(): void {
    if (this.dirty()) this.toast.show('The preview shows the saved version; save first to include your changes');
    this.api.blob(`/admin/pdf-templates/${this.id}/preview`).subscribe({
      next: b => openBlob(b, 'template-preview.pdf'), error: e => this.toast.error(apiError(e).message),
    });
  }
}
