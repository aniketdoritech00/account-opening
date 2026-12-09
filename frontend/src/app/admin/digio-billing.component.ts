import { HttpEventType } from '@angular/common/http';
import { Component, OnInit, Pipe, PipeTransform, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiService, apiError, openBlob } from '../core/api.service';
import { SessionService } from '../core/session.service';
import { IndianDatePipe, IndianDateTimePipe, LabelPipe, ToastService } from '../core/ui';

interface PriceLine { id?: number; serviceCode: string; description: string; sheetItem?: string; unitPrice: number; billingBasis: string; paymentMode: string; retryBillable: boolean; slabFrom?: number | null; slabTo?: number | null; active: boolean; }
interface PriceVersion { id: number; versionNo: number; name: string; effectiveFrom: string; gstRate: number; sourceNote?: string; status: string; mappingConfirmed: boolean; createdBy: string; createdAt: string; activatedBy?: string; activatedAt?: string; lines: PriceLine[]; }
interface ServiceRow { serviceCode: string; description: string; sheetItem?: string; calls: number; billable: number; unitPrice?: number; billingBasis?: string; paymentMode?: string; amount: number; gst: number; }
interface Summary {
  from: string; to: string; totalCalls: number; totalEvents: number; billable: number; nonBillable: number; amount: number; gst: number; total: number;
  postpaid: number; prepaid: number; accountsOpened: number; avgPerAccountOpened: number; submittedApplications: number; avgPerSubmitted: number;
  services: ServiceRow[]; outcomes: { outcome: string; applications: number; amount: number; average: number }[];
  fixedCharges: { serviceCode: string; description: string; amount: number }[]; activePrice?: PriceVersion; environmentNote: string;
}
interface UsageRow {
  id: string; appNo?: string; applicationId?: string; kind: string; serviceCode: string; endpoint?: string; digioTxnId?: string; requestAt: string;
  httpStatus?: number; success: boolean; retry: boolean; billable: boolean; units: number; unitPrice: number; amount: number; gstAmount: number;
  paymentMode: string; priceVersion?: number; environment: string; reconciliationStatus: string; note?: string;
}
interface AppCost { appNo: string; applicationId: string; status: string; byService: Record<string, number>; amount: number; gst: number; total: number; calls: number; rows: UsageRow[]; }
interface InvLine { id: number; rowNo: number; txnId?: string; serviceText?: string; serviceCode?: string; quantity: number; unitRate?: number; amount: number; matchStatus: string; appNo?: string; expectedRate?: number; remarks?: string; }
interface Invoice {
  id: string; invoiceNo: string; periodFrom: string; periodTo: string; environment: string; fileName: string; invoiceAmount: number; internalAmount: number; difference: number;
  matched: number; unmatched: number; duplicates: number; rateMismatches: number; unexpected: number; notInvoiced: number; disputed: number; status: string;
  uploadedBy: string; uploadedAt: string; remarks?: string; decidedBy?: string; decidedAt?: string; decisionNote?: string; lines: InvLine[]; notInvoicedRows: UsageRow[];
}

/** ₹ with paise: billing amounts such as 0.75 or 10.60 must not be rounded. */
@Pipe({ name: 'rs', standalone: true })
export class RupeePipe implements PipeTransform {
  transform(v?: number | null): string {
    if (v === null || v === undefined) return '—';
    return '₹' + Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
}

const SERVICE_LABELS: Record<string, string> = {
  PAN_VERIFICATION: 'PAN verification', PENNY_DROP: 'Penny drop (bank)', VIDEO_KYC: 'Video KYC', DIGILOCKER_FETCH: 'DigiLocker document fetch',
  SELFIE_LIVENESS: 'Selfie + liveness', ESIGN_AADHAAR: 'Aadhaar eSign', ESIGN_API: 'eSign API call', ESIGN_STATUS: 'eSign status poll',
  ESIGN_FAILED_AUTH: 'eSign failed auth', FACE_MATCH: 'Face match', GEO_ADDRESS: 'Reverse geocode (address)', DOC_OCR: 'Document OCR', KYC_REQUEST: 'KYC session created', KYC_STATUS: 'KYC status poll', KYC_MEDIA: 'KYC media download',
  INTEGRATION_FEE: 'Integration fee', OTHER: 'Other Digio call',
};

/** Service code → readable name. */
@Pipe({ name: 'svc', standalone: true })
export class ServicePipe implements PipeTransform {
  transform(v?: string | null): string { return v ? (SERVICE_LABELS[v] ?? v) : '—'; }
}

const SERVICES = ['PAN_VERIFICATION', 'PENNY_DROP', 'VIDEO_KYC', 'DIGILOCKER_FETCH', 'SELFIE_LIVENESS', 'FACE_MATCH', 'GEO_ADDRESS', 'DOC_OCR', 'ESIGN_AADHAAR', 'ESIGN_API', 'ESIGN_STATUS',
  'ESIGN_FAILED_AUTH', 'KYC_REQUEST', 'KYC_STATUS', 'KYC_MEDIA', 'OTHER'];
function matchChip(s: string): string {
  return ({ MATCHED: 'success', AGGREGATE_MATCHED: 'success', RATE_MISMATCH: 'error', QUANTITY_MISMATCH: 'warning', DUPLICATE: 'error', MISSING_INTERNALLY: 'warning',
    UNEXPECTED: 'error', DISPUTED: 'warning', APPROVED: 'success', REJECTED: 'error', RECONCILED: 'info', ACTIVE: 'success', DRAFT: 'warning', SUPERSEDED: 'outline',
    NOT_INVOICED: 'warning', UNRECONCILED: 'outline', NOT_BILLABLE: 'outline' } as Record<string, string>)[s] ?? 'outline';
}

/** Admin-only Digio billing & cost management: dashboard, ledger, cost per application, reports, pricing, invoices. */
@Component({
  selector: 'ao-digio-billing',
  imports: [FormsModule, RouterLink, IndianDatePipe, IndianDateTimePipe, LabelPipe, RupeePipe, ServicePipe],
  template: `
  <h1 class="mb-0">Digio billing &amp; cost</h1>
  <p class="muted">Every Digio API call and billable outcome is recorded with the price that applied at that moment. Amounts in ₹, excluding GST unless stated.</p>
  <nav class="ao-row wrap" aria-label="Billing sections">
    @for (t of tabs; track t[0]) { <button class="ao-btn sm" [class.secondary]="tab() !== t[0]" [attr.aria-pressed]="tab() === t[0]" (click)="open(t[0])">{{ t[1] }}</button> }
  </nav>

  @if (tab() === 'summary' || tab() === 'ledger' || tab() === 'reports') {
    <form class="ao-card ao-row wrap mt-16" (ngSubmit)="reload()" aria-label="Filters" style="align-items:flex-end">
      <div class="ao-field"><label for="bf1">From</label><input id="bf1" class="ao-input" type="date" name="bf1" [(ngModel)]="f.from" /></div>
      <div class="ao-field"><label for="bf2">To</label><input id="bf2" class="ao-input" type="date" name="bf2" [(ngModel)]="f.to" /></div>
      <div class="ao-field"><label for="bf3">or month</label><input id="bf3" class="ao-input" type="month" name="bf3" [(ngModel)]="f.month" /></div>
      <div class="ao-field"><label for="bf4">API / service</label><select id="bf4" class="ao-select" name="bf4" [(ngModel)]="f.service"><option value="">All</option>
        @for (s of services; track s) { <option [value]="s">{{ s | svc }}</option> }</select></div>
      <div class="ao-field"><label for="bf5">Environment</label><select id="bf5" class="ao-select" name="bf5" [(ngModel)]="f.environment"><option value="">All</option><option value="UAT">UAT</option><option value="PRODUCTION">Production</option></select></div>
      @if (tab() !== 'reports') {
        <div class="ao-field"><label for="bf6">Application</label><input id="bf6" class="ao-input" name="bf6" [(ngModel)]="f.appNo" placeholder="AO-…" style="max-width:150px" /></div>
        <div class="ao-field"><label for="bf7">Transaction ID</label><input id="bf7" class="ao-input" name="bf7" [(ngModel)]="f.txnId" style="max-width:170px" /></div>
        <div class="ao-field"><label for="bf8">Result</label><select id="bf8" class="ao-select" name="bf8" [(ngModel)]="f.success"><option value="">All</option><option value="true">Success</option><option value="false">Failure</option></select></div>
        <div class="ao-field"><label for="bf9">Billing status</label><select id="bf9" class="ao-select" name="bf9" [(ngModel)]="f.billingStatus"><option value="">All</option>
          @for (b of billingStatuses; track b) { <option [value]="b">{{ b | label }}</option> }</select></div>
      }
      <button class="ao-btn sm" type="submit">Apply</button>
    </form>
  }

  @switch (tab()) {
    @case ('summary') {
      @if (summary(); as s) {
        @if (s.activePrice && !s.activePrice.mappingConfirmed) {
          <div class="ao-alert warning mt-16" role="status"><span class="icon" aria-hidden="true">!</span>
            <span>Estimated: price version v{{ s.activePrice.versionNo }} ({{ s.activePrice.name }}) is from the commercials sheet, but how Digio bills our calls is not confirmed yet. Reconcile the first invoice, then confirm the mapping in a new price version.</span></div>
        }
        <div class="kpis mt-16">
          <div class="ao-card"><div class="small muted">Digio API calls</div><div class="big">{{ s.totalCalls }}</div><div class="small muted">+ {{ s.totalEvents }} billable outcomes</div></div>
          <div class="ao-card"><div class="small muted">Billable / non-billable</div><div class="big">{{ s.billable }} / {{ s.nonBillable }}</div></div>
          <div class="ao-card"><div class="small muted">Calculated cost (excl. GST)</div><div class="big">{{ s.amount | rs }}</div><div class="small muted">postpaid {{ s.postpaid | rs }} · prepaid eSign {{ s.prepaid | rs }}</div></div>
          <div class="ao-card"><div class="small muted">GST · total incl. GST</div><div class="big">{{ s.total | rs }}</div><div class="small muted">GST {{ s.gst | rs }}</div></div>
          <div class="ao-card"><div class="small muted">Accounts opened · avg cost each</div><div class="big">{{ s.accountsOpened }} · {{ s.avgPerAccountOpened | rs }}</div></div>
          <div class="ao-card"><div class="small muted">Submitted applications · avg cost each</div><div class="big">{{ s.submittedApplications }} · {{ s.avgPerSubmitted | rs }}</div></div>
        </div>
        <div class="table-wrap mt-16" tabindex="0" role="region" aria-label="API-wise cost">
          <table class="ao-table"><caption class="small" style="text-align:left;padding:8px 12px">API-wise cost · {{ s.from | inDate }} – {{ s.to | inDate }}</caption>
            <thead><tr><th scope="col">API / service</th><th scope="col" class="num">Total calls</th><th scope="col" class="num">Billable</th><th scope="col" class="num">Unit cost</th><th scope="col">Basis</th><th scope="col" class="num">Total cost</th><th scope="col" class="num">GST</th></tr></thead>
            <tbody>@for (r of s.services; track r.serviceCode) {
              <tr><td><strong>{{ r.serviceCode | svc }}</strong><br /><span class="small muted">{{ r.sheetItem || r.description }}</span></td>
                <td class="num">{{ r.calls }}</td><td class="num">{{ r.billable }}</td><td class="num">{{ r.unitPrice !== null && r.unitPrice !== undefined ? (r.unitPrice | rs) : '—' }}</td>
                <td class="small">{{ r.billingBasis | label }}@if (r.paymentMode === 'PREPAID') { · prepaid }</td><td class="num">{{ r.amount | rs }}</td><td class="num">{{ r.gst | rs }}</td></tr>
            } @empty { <tr><td colspan="7" class="muted">No Digio usage in this period.</td></tr> }</tbody></table></div>
        <div class="ao-row wrap mt-16" style="align-items:flex-start;gap:16px">
          <section class="ao-card" style="flex:1;min-width:280px"><h2 class="h">Cost by application outcome</h2>
            <table class="ao-table small"><thead><tr><th scope="col">Outcome</th><th scope="col" class="num">Applications</th><th scope="col" class="num">Cost</th><th scope="col" class="num">Average</th></tr></thead>
              <tbody>@for (o of s.outcomes; track o.outcome) { <tr><td>{{ o.outcome }}</td><td class="num">{{ o.applications }}</td><td class="num">{{ o.amount | rs }}</td><td class="num">{{ o.average | rs }}</td></tr> }</tbody></table></section>
          <section class="ao-card" style="flex:1;min-width:280px"><h2 class="h">Fixed charges (not per application)</h2>
            <ul class="plain small">@for (c of s.fixedCharges; track c.serviceCode) { <li class="ao-row between"><span>{{ c.description }}</span><strong>{{ c.amount | rs }}</strong></li> } @empty { <li class="muted">None</li> }</ul>
            <p class="small muted mb-0">{{ s.environmentNote }}</p></section>
        </div>
      }
    }

    @case ('ledger') {
      @if (ledger(); as l) {
        <p class="small muted mt-8">{{ l.total }} rows@if (l.truncated) { · showing the first 2000; narrow the filter or export the ledger report }</p>
        <div class="table-wrap" tabindex="0" role="region" aria-label="API consumption ledger">
          <table class="ao-table small"><thead><tr><th scope="col">Time</th><th scope="col">Application</th><th scope="col">Service</th><th scope="col">Transaction</th>
            <th scope="col">Result</th><th scope="col" class="num">Amount</th><th scope="col">Price</th><th scope="col">Reconciliation</th></tr></thead>
            <tbody>@for (u of l.items; track u.id) {
              <tr><td>{{ u.requestAt | inDateTime }}<br /><span class="muted">{{ u.environment }}</span></td>
                <td>@if (u.applicationId) { <a [routerLink]="['/admin/applications', u.applicationId]">{{ u.appNo }}</a> } @else { <span class="muted">—</span> }</td>
                <td>{{ u.serviceCode | svc }}<br /><span class="muted">{{ u.kind }} {{ u.endpoint || '' }}</span></td>
                <td class="mono">{{ u.digioTxnId || '—' }}</td>
                <td>{{ u.success ? 'OK' : 'Failed' }}@if (u.httpStatus) { · {{ u.httpStatus }} }@if (u.retry) { · retry }<br /><span class="muted">{{ u.billable ? 'billable' : 'not billable' }}@if (u.note) { · {{ u.note }} }</span></td>
                <td class="num">{{ u.amount | rs }}@if (u.gstAmount) { <br /><span class="muted">+GST {{ u.gstAmount | rs }}</span> }</td>
                <td>@if (u.priceVersion) { v{{ u.priceVersion }} · {{ u.unitPrice | rs }} }@if (u.paymentMode === 'PREPAID') { <br /><span class="muted">prepaid</span> }</td>
                <td><span [class]="'chip ' + chip(u.reconciliationStatus)">{{ u.reconciliationStatus | label }}</span></td></tr>
            } @empty { <tr><td colspan="8" class="muted">No rows.</td></tr> }</tbody></table></div>
      }
    }

    @case ('application') {
      <form class="ao-card ao-row wrap mt-16" (ngSubmit)="loadApp()" role="search" style="align-items:flex-end">
        <div class="ao-field"><label for="ap">Application number</label><input id="ap" class="ao-input" name="ap" [(ngModel)]="appQuery" placeholder="AO-2611-4800056" /></div>
        <button class="ao-btn sm" type="submit" [disabled]="!appQuery.trim()">Show cost</button>
      </form>
      @if (appCost(); as a) {
        <section class="ao-card ao-stack tight mt-16">
          <div class="ao-row between wrap"><h2 class="h mb-0"><a [routerLink]="['/admin/applications', a.applicationId]">{{ a.appNo }}</a> · {{ a.status | label }}</h2>
            <span><strong>{{ a.amount | rs }}</strong> + GST {{ a.gst | rs }} = <strong>{{ a.total | rs }}</strong></span></div>
          <div class="ao-row wrap">@for (k of keys(a.byService); track k) { <span class="chip outline">{{ k | svc }}: {{ a.byService[k] | rs }}</span> } @empty { <span class="muted small">No billable Digio usage.</span> }</div>
          <table class="ao-table small"><thead><tr><th scope="col">Time</th><th scope="col">Service</th><th scope="col">Transaction</th><th scope="col">Result</th><th scope="col" class="num">Amount</th></tr></thead>
            <tbody>@for (u of a.rows; track u.id) { <tr><td>{{ u.requestAt | inDateTime }}</td><td>{{ u.serviceCode | svc }}</td><td class="mono">{{ u.digioTxnId || '—' }}</td>
              <td>{{ u.success ? 'OK' : 'Failed' }}@if (u.retry) { · retry }{{ u.billable ? '' : ' · not billable' }}</td><td class="num">{{ u.amount | rs }}</td></tr> }</tbody></table>
        </section>
      }
    }

    @case ('reports') {
      <div class="ao-stack mt-16">
        @for (r of reports; track r[0]) {
          <div class="ao-card ao-row between wrap"><span><strong>{{ r[1] }}</strong><br /><span class="small muted">{{ r[2] }}</span></span>
            <span class="ao-row"><button class="ao-btn ghost sm" (click)="download(r[0], 'xlsx')">Excel</button><button class="ao-btn ghost sm" (click)="download(r[0], 'pdf')">PDF</button></span></div>
        }
      </div>
    }

    @case ('pricing') {
      @if (draft(); as d) {
        <form class="ao-card ao-stack tight mt-16" (ngSubmit)="saveDraft()" aria-labelledby="pd">
          <h2 id="pd" class="h mb-0">New price version (draft)</h2>
          <p class="small muted mb-0">Copied from the active version. Used for new usage only after you activate it; recorded usage keeps its original price.</p>
          <div class="ao-row wrap">
            <div class="ao-field"><label for="pn">Name</label><input id="pn" class="ao-input" name="pn" [(ngModel)]="d.name" /></div>
            <div class="ao-field"><label for="pe">Effective from</label><input id="pe" class="ao-input" type="date" name="pe" [(ngModel)]="d.effectiveFrom" /></div>
            <div class="ao-field"><label for="pg">GST %</label><input id="pg" class="ao-input" type="number" step="0.01" name="pg" [(ngModel)]="d.gstRate" style="max-width:100px" /></div>
            <label class="ao-row small" style="align-self:center"><input type="checkbox" name="pm" [(ngModel)]="d.mappingConfirmed" /> Mapping confirmed against an invoice</label>
          </div>
          <div class="ao-field"><label for="ps">Source / note</label><input id="ps" class="ao-input" name="ps" maxlength="500" [(ngModel)]="d.sourceNote" /></div>
          <div class="table-wrap" tabindex="0" role="region" aria-label="Price lines">
            <table class="ao-table small"><thead><tr><th scope="col">Service</th><th scope="col">Unit price ₹</th><th scope="col">Basis</th><th scope="col">Payment</th><th scope="col">Retry billed</th><th scope="col">Slab from</th><th scope="col">Slab to</th><th scope="col">Active</th></tr></thead>
              <tbody>@for (l of d.lines; track $index; let i = $index) {
                <tr><td><strong>{{ l.serviceCode }}</strong><br /><span class="muted">{{ l.sheetItem || l.description }}</span></td>
                  <td><input class="ao-input" type="number" step="0.01" min="0" [name]="'up' + i" [(ngModel)]="l.unitPrice" style="max-width:100px" [attr.aria-label]="'Unit price ' + l.serviceCode" /></td>
                  <td><select class="ao-select" [name]="'bb' + i" [(ngModel)]="l.billingBasis" [attr.aria-label]="'Basis ' + l.serviceCode">@for (b of bases; track b) { <option [value]="b">{{ b | label }}</option> }</select></td>
                  <td><select class="ao-select" [name]="'pm' + i" [(ngModel)]="l.paymentMode" [attr.aria-label]="'Payment ' + l.serviceCode"><option value="POSTPAID">Postpaid</option><option value="PREPAID">Prepaid</option></select></td>
                  <td><input type="checkbox" [name]="'rb' + i" [(ngModel)]="l.retryBillable" [attr.aria-label]="'Retry billed ' + l.serviceCode" /></td>
                  <td><input class="ao-input" type="number" min="1" [name]="'sf' + i" [(ngModel)]="l.slabFrom" style="max-width:80px" [attr.aria-label]="'Slab from ' + l.serviceCode" /></td>
                  <td><input class="ao-input" type="number" min="1" [name]="'st' + i" [(ngModel)]="l.slabTo" style="max-width:80px" [attr.aria-label]="'Slab to ' + l.serviceCode" /></td>
                  <td><input type="checkbox" [name]="'ac' + i" [(ngModel)]="l.active" [attr.aria-label]="'Active ' + l.serviceCode" /></td></tr>
              }</tbody></table></div>
          <div class="ao-row"><button class="ao-btn sm" type="submit" [disabled]="busy()">Save draft</button><button class="ao-btn ghost sm" type="button" (click)="draft.set(null)">Cancel</button></div>
        </form>
      } @else if (canManage()) {
        <div class="ao-row mt-16"><button class="ao-btn sm" (click)="newDraft()">New price version</button></div>
      }
      @for (v of versions(); track v.id) {
        <section class="ao-card ao-stack tight mt-16" [attr.aria-label]="'Price version ' + v.versionNo">
          <div class="ao-row between wrap"><h2 class="h mb-0">v{{ v.versionNo }} · {{ v.name }} <span [class]="'chip ' + chip(v.status)">{{ v.status | label }}</span>
            @if (!v.mappingConfirmed) { <span class="chip warning">mapping unconfirmed</span> }</h2>
            @if (canManage() && v.status === 'DRAFT') { <button class="ao-btn sm" (click)="activate(v)">Activate</button> }</div>
          <p class="small muted mb-0">Effective {{ v.effectiveFrom | inDate }} · GST {{ v.gstRate }}% · created by {{ v.createdBy }} {{ v.createdAt | inDateTime }}@if (v.activatedAt) { · activated {{ v.activatedAt | inDateTime }} }</p>
          @if (v.sourceNote) { <p class="small mb-0">{{ v.sourceNote }}</p> }
          <details><summary class="small">{{ v.lines.length }} price lines</summary>
            <table class="ao-table small"><thead><tr><th scope="col">Service</th><th scope="col">Sheet item</th><th scope="col" class="num">Price</th><th scope="col">Basis</th><th scope="col">Payment</th><th scope="col">Slab</th><th scope="col">Active</th></tr></thead>
              <tbody>@for (l of v.lines; track l.id) { <tr><td>{{ l.serviceCode }}</td><td>{{ l.sheetItem || l.description }}</td><td class="num">{{ l.unitPrice | rs }}</td><td>{{ l.billingBasis | label }}</td><td>{{ l.paymentMode | label }}</td>
                <td>@if (l.slabFrom || l.slabTo) { {{ l.slabFrom || 1 }}–{{ l.slabTo || '∞' }} } @else { — }</td><td>{{ l.active ? 'Yes' : 'No' }}</td></tr> }</tbody></table></details>
        </section>
      }
    }

    @case ('invoices') {
      @if (canManage()) {
        <form class="ao-card ao-stack tight mt-16" (ngSubmit)="uploadInvoice()" aria-labelledby="iu">
          <h2 id="iu" class="h mb-0">Upload a Digio invoice / billing statement</h2>
          <p class="small muted mb-0"><strong>Digio tax invoice PDF</strong>: invoice number and billing period are read from it; each service line (e.g. "DIGIKYC 1 Way / Self Video KYC") is compared with our count and rate for the period, lines of one service (PAN Basic + Standard) together.
            Or a <strong>transaction statement</strong> as Excel / CSV with columns Transaction ID, Service, Quantity, Rate, Amount, Date for line-by-line matching. Max 5 MB. Prepaid Aadhaar eSign credits are not on the monthly invoice and are left out.</p>
          <div class="ao-row wrap">
            <div class="ao-field"><label for="in">Invoice number <span class="muted small">(optional for PDF)</span></label><input id="in" class="ao-input" name="in" maxlength="60" [(ngModel)]="inv.invoiceNo" /></div>
            <div class="ao-field"><label for="if">Period from <span class="muted small">(optional for PDF)</span></label><input id="if" class="ao-input" type="date" name="if" [(ngModel)]="inv.periodFrom" /></div>
            <div class="ao-field"><label for="it">Period to</label><input id="it" class="ao-input" type="date" name="it" [(ngModel)]="inv.periodTo" /></div>
            <div class="ao-field"><label for="ie">Environment</label><select id="ie" class="ao-select" name="ie" [(ngModel)]="inv.environment"><option value="PRODUCTION">Production</option><option value="UAT">UAT</option></select></div>
          </div>
          <div class="ao-field"><label for="ifile">File</label><input id="ifile" type="file" accept=".pdf,.xlsx,.csv" (change)="pickInvoice($event)" /></div>
          <div class="ao-row"><button class="ao-btn sm" type="submit" [disabled]="busy() || !invFile || (!isPdf() && (!inv.invoiceNo || !inv.periodFrom || !inv.periodTo))">@if (busy()) { Reconciling… } @else { Upload and reconcile }</button></div>
        </form>
      }
      <div class="table-wrap mt-16" tabindex="0" role="region" aria-label="Invoices">
        <table class="ao-table small"><thead><tr><th scope="col">Invoice</th><th scope="col">Period</th><th scope="col" class="num">Digio invoiced</th><th scope="col" class="num">Internal</th><th scope="col" class="num">Difference</th><th scope="col">Result</th><th scope="col">Status</th><th scope="col"></th></tr></thead>
          <tbody>@for (i of invoices(); track i.id) {
            <tr><td><strong>{{ i.invoiceNo }}</strong><br /><span class="muted">{{ i.environment }} · {{ i.uploadedBy }}</span></td><td>{{ i.periodFrom | inDate }} – {{ i.periodTo | inDate }}</td>
              <td class="num">{{ i.invoiceAmount | rs }}</td><td class="num">{{ i.internalAmount | rs }}</td><td class="num"><strong>{{ i.difference | rs }}</strong></td>
              <td>{{ i.matched }} matched · {{ i.unmatched }} unmatched · {{ i.duplicates }} duplicate · {{ i.rateMismatches }} wrong rate · {{ i.unexpected }} unexpected · {{ i.notInvoiced }} not invoiced · {{ i.disputed }} disputed</td>
              <td><span [class]="'chip ' + chip(i.status)">{{ i.status | label }}</span></td>
              <td><button class="ao-btn ghost sm" (click)="openInvoice(i.id)">Open</button></td></tr>
          } @empty { <tr><td colspan="8" class="muted">No invoices uploaded yet.</td></tr> }</tbody></table></div>
      @if (invoice(); as i) {
        <section class="ao-card ao-stack tight mt-16" aria-labelledby="ih">
          <div class="ao-row between wrap"><h2 id="ih" class="h mb-0">Reconciliation · {{ i.invoiceNo }} <span [class]="'chip ' + chip(i.status)">{{ i.status | label }}</span></h2>
            <span class="ao-row"><button class="ao-btn ghost sm" (click)="invoiceReport(i, 'xlsx')">Excel</button><button class="ao-btn ghost sm" (click)="invoiceReport(i, 'pdf')">PDF</button></span></div>
          @if (i.remarks) { <p class="small muted mb-0">{{ i.remarks }}</p> }
          <p class="small mb-0">Digio invoiced <strong>{{ i.invoiceAmount | rs }}</strong> · internally calculated <strong>{{ i.internalAmount | rs }}</strong> · difference <strong>{{ i.difference | rs }}</strong> (excl. GST)</p>
          @if (i.decidedBy) { <p class="small mb-0">{{ i.status | label }} by {{ i.decidedBy }} · {{ i.decidedAt | inDateTime }} · {{ i.decisionNote }}</p> }
          <div class="table-wrap" tabindex="0" role="region" aria-label="Invoice lines">
            <table class="ao-table small"><thead><tr><th scope="col" class="num">Row</th><th scope="col">Transaction</th><th scope="col">Service</th><th scope="col" class="num">Qty</th><th scope="col" class="num">Rate</th><th scope="col" class="num">Our rate</th><th scope="col" class="num">Amount</th><th scope="col">Result</th><th scope="col"></th></tr></thead>
              <tbody>@for (l of i.lines; track l.id) {
                <tr><td class="num">{{ l.rowNo }}</td><td class="mono">{{ l.txnId || '—' }}@if (l.appNo) { <br /><span class="muted">{{ l.appNo }}</span> }</td>
                  <td>{{ l.serviceText }}<br /><span class="muted">{{ l.serviceCode ? (l.serviceCode | svc) : 'not recognised' }}</span></td>
                  <td class="num">{{ l.quantity }}</td><td class="num">{{ l.unitRate ?? '—' }}</td><td class="num">{{ l.expectedRate ?? '—' }}</td><td class="num">{{ l.amount | rs }}</td>
                  <td><span [class]="'chip ' + chip(l.matchStatus)">{{ l.matchStatus | label }}</span>@if (l.remarks) { <br /><span class="muted">{{ l.remarks }}</span> }</td>
                  <td>@if (canManage() && i.status === 'RECONCILED') { <button class="ao-btn ghost sm" (click)="lineAction(i, l)">Remark / dispute</button> }</td></tr>
              }</tbody></table></div>
          @if (i.notInvoicedRows.length) {
            <details><summary class="small">{{ i.notInvoicedRows.length }} internal billable calls not on the invoice</summary>
              <ul class="plain small">@for (u of i.notInvoicedRows; track u.id) { <li>{{ u.requestAt | inDateTime }} · {{ u.appNo || '—' }} · {{ u.serviceCode | svc }} · {{ u.digioTxnId || 'no id' }} · {{ u.amount | rs }}</li> }</ul></details>
          }
          @if (canApprove() && i.status === 'RECONCILED') {
            <form class="ao-stack tight" (ngSubmit)="decideInvoice(i)" aria-label="Reconciliation decision">
              <div class="ao-field"><label for="dnote">Reconciliation remarks</label><textarea id="dnote" class="ao-textarea" name="dnote" maxlength="2000" [(ngModel)]="decisionNote"></textarea></div>
              <div class="ao-row"><button class="ao-btn sm" type="submit" (click)="decision = 'APPROVE'" [disabled]="!decisionNote.trim()">Approve reconciliation</button>
                <button class="ao-btn ghost sm" type="submit" (click)="decision = 'REJECT'" [disabled]="!decisionNote.trim()">Reject</button></div>
            </form>
          }
        </section>
      }
    }
  }
  `,
  styles: [`
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px; }
    .kpis .big { font-size: 1.35rem; font-weight: 700; }
  `],
})
export class DigioBillingComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly session = inject(SessionService);
  readonly tabs: [string, string][] = [['summary', 'Summary'], ['ledger', 'API ledger'], ['application', 'Cost per application'], ['reports', 'Reports'], ['pricing', 'Pricing'], ['invoices', 'Invoice reconciliation']];
  readonly services = SERVICES;
  readonly bases = ['PER_CALL_SUCCESS', 'PER_CALL_ANY', 'PER_EVENT', 'ONE_TIME', 'NON_BILLABLE'];
  readonly billingStatuses = ['BILLABLE', 'NON_BILLABLE', 'UNRECONCILED', 'MATCHED', 'RATE_MISMATCH', 'NOT_INVOICED', 'DISPUTED'];
  readonly reports: [string, string, string][] = [['daily', 'Daily cost', 'Calls, billable units and cost per day'], ['monthly', 'Monthly cost', 'Per calendar month'],
    ['services', 'API-wise cost', 'Calls, billable units, unit price and cost per service'], ['applications', 'Application-wise cost', 'Cost of every application with Digio usage'],
    ['successful', 'Cost per successful account', 'Applications whose account was opened, with the average'], ['failed', 'Cost per failed application', 'Rejected, cancelled and abandoned applications'],
    ['ledger', 'API consumption ledger', 'Every call and billable outcome of the period']];
  readonly tab = signal('summary');
  readonly summary = signal<Summary | null>(null);
  readonly ledger = signal<{ items: UsageRow[]; total: number; truncated: boolean } | null>(null);
  readonly appCost = signal<AppCost | null>(null);
  readonly versions = signal<PriceVersion[]>([]);
  readonly draft = signal<{ name: string; effectiveFrom: string; gstRate: number; sourceNote: string; mappingConfirmed: boolean; lines: PriceLine[] } | null>(null);
  readonly invoices = signal<Invoice[]>([]);
  readonly invoice = signal<Invoice | null>(null);
  readonly busy = signal(false);
  f = { from: '', to: '', month: '', service: '', environment: '', appNo: '', txnId: '', success: '', billingStatus: '' };
  appQuery = '';
  inv = { invoiceNo: '', periodFrom: '', periodTo: '', environment: 'PRODUCTION' };
  invFile: File | null = null;
  decision = '';
  decisionNote = '';

  canManage(): boolean { return this.session.hasPermission('DIGIO_BILLING_MANAGE'); }
  canApprove(): boolean { return this.session.hasPermission('DIGIO_BILLING_APPROVE'); }
  chip(s: string): string { return matchChip(s); }
  keys(o: Record<string, number>): string[] { return Object.keys(o); }

  ngOnInit(): void {
    this.reload();
  }

  private params(): Record<string, string> {
    const p: Record<string, string> = {};
    Object.entries(this.f).forEach(([k, v]) => { if (v) p[k] = v; });
    if (p['month']) { delete p['from']; delete p['to']; }
    return p;
  }

  open(t: string): void {
    this.tab.set(t);
    this.reload();
  }

  reload(): void {
    const t = this.tab();
    if (t === 'summary') this.api.get<Summary>('/admin/digio-billing/summary', this.params()).subscribe({ next: s => this.summary.set(s), error: e => this.toast.error(apiError(e).message) });
    if (t === 'ledger') this.api.get<{ items: UsageRow[]; total: number; truncated: boolean }>('/admin/digio-billing/usage', this.params()).subscribe({ next: l => this.ledger.set(l), error: e => this.toast.error(apiError(e).message) });
    if (t === 'pricing') this.api.get<PriceVersion[]>('/admin/digio-billing/pricing').subscribe({ next: v => this.versions.set(v), error: e => this.toast.error(apiError(e).message) });
    if (t === 'invoices') this.api.get<Invoice[]>('/admin/digio-billing/invoices').subscribe({ next: v => this.invoices.set(v), error: e => this.toast.error(apiError(e).message) });
  }

  loadApp(): void {
    this.api.get<AppCost>(`/admin/digio-billing/applications/${encodeURIComponent(this.appQuery.trim())}`).subscribe({ next: a => this.appCost.set(a), error: e => this.toast.error(apiError(e).message) });
  }

  download(type: string, format: string): void {
    const p = this.params();
    delete p['appNo']; delete p['txnId']; delete p['success']; delete p['billingStatus'];
    this.api.blob(`/admin/digio-billing/reports/${type}.${format}`, p).subscribe({ next: b => openBlob(b, `digio-${type}.${format}`, true), error: e => this.toast.error(apiError(e).message) });
  }

  newDraft(): void {
    const active = this.versions().find(v => v.status === 'ACTIVE');
    this.draft.set({
      name: active ? `${active.name} (revised)` : 'Digio pricing', effectiveFrom: new Date().toISOString().substring(0, 10), gstRate: active?.gstRate ?? 18,
      sourceNote: '', mappingConfirmed: active?.mappingConfirmed ?? false, lines: (active?.lines ?? []).map(l => ({ ...l, id: undefined })),
    });
  }

  saveDraft(): void {
    const d = this.draft();
    if (!d) return;
    this.busy.set(true);
    this.api.post<PriceVersion>('/admin/digio-billing/pricing', d).subscribe({
      next: v => { this.busy.set(false); this.draft.set(null); this.toast.show(`Draft v${v.versionNo} saved; activate it to use it`); this.reload(); },
      error: e => { this.busy.set(false); this.toast.error(apiError(e).message); },
    });
  }

  activate(v: PriceVersion): void {
    if (!confirm(`Use v${v.versionNo} for all new Digio usage? Recorded usage keeps its price.`)) return;
    this.api.post<PriceVersion>(`/admin/digio-billing/pricing/${v.versionNo}/activate`).subscribe({ next: () => { this.toast.show(`v${v.versionNo} is active`); this.reload(); }, error: e => this.toast.error(apiError(e).message) });
  }

  isPdf(): boolean { return !!this.invFile && this.invFile.name.toLowerCase().endsWith('.pdf'); }

  pickInvoice(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    this.invFile = input.files && input.files.length ? input.files[0] : null;
  }

  uploadInvoice(): void {
    if (!this.invFile) return;
    const fd = new FormData();
    fd.append('file', this.invFile);
    if (this.inv.invoiceNo.trim()) fd.append('invoiceNo', this.inv.invoiceNo.trim());
    if (this.inv.periodFrom) fd.append('periodFrom', this.inv.periodFrom);
    if (this.inv.periodTo) fd.append('periodTo', this.inv.periodTo);
    fd.append('environment', this.inv.environment);
    this.busy.set(true);
    this.api.upload<Invoice>('/admin/digio-billing/invoices', fd).subscribe({
      next: ev => { if (ev.type === HttpEventType.Response && ev.body) { this.busy.set(false); this.invoice.set(ev.body); this.reload(); } },
      error: e => { this.busy.set(false); this.toast.error(apiError(e).message); },
    });
  }

  openInvoice(id: string): void {
    this.api.get<Invoice>(`/admin/digio-billing/invoices/${id}`).subscribe({ next: i => this.invoice.set(i), error: e => this.toast.error(apiError(e).message) });
  }

  lineAction(i: Invoice, l: InvLine): void {
    const remarks = prompt(`Remarks for row ${l.rowNo}`, l.remarks ?? '');
    if (!remarks || !remarks.trim()) return;
    const disputed = confirm('Mark this line as disputed with Digio? (Cancel = save the remark only)');
    this.api.post<Invoice>(`/admin/digio-billing/invoices/${i.id}/lines/${l.id}`, { disputed, remarks: remarks.trim() }).subscribe({
      next: r => this.invoice.set(r), error: e => this.toast.error(apiError(e).message),
    });
  }

  decideInvoice(i: Invoice): void {
    this.api.post<Invoice>(`/admin/digio-billing/invoices/${i.id}/decision`, { decision: this.decision, note: this.decisionNote.trim() }).subscribe({
      next: r => { this.invoice.set(r); this.decisionNote = ''; this.toast.show(`Reconciliation ${r.status.toLowerCase()}`); this.reload(); },
      error: e => this.toast.error(apiError(e).message),
    });
  }

  invoiceReport(i: Invoice, format: string): void {
    this.api.blob(`/admin/digio-billing/invoices/${i.id}/report.${format}`).subscribe({ next: b => openBlob(b, `digio-reconciliation-${i.invoiceNo}.${format}`, true), error: e => this.toast.error(apiError(e).message) });
  }
}
