import { Component, OnInit, inject, signal } from '@angular/core';
import { ApiService, apiError } from '../core/api.service';
import { HostedIpvStart } from '../core/models';
import { runDigio } from '../shared/digio-sdk';
import { IconComponent } from '../shared/icon.component';
import { JourneyHeaderComponent } from '../shared/journey-header.component';

interface PhoneStart { appNo: string; session: HostedIpvStart; }
interface PhoneResult { outcome: string; message: string; }

/**
 * Phone page of "continue on your phone": the QR link carries a one-time token in the URL fragment. Nothing is used
 * until the customer taps Start (so a link preview or a QR scanner app cannot use the link up); then the Digio window
 * runs here and the customer goes back to the laptop to confirm. No personal details are shown or kept on the phone.
 */
@Component({
  selector: 'ao-phone-kyc',
  imports: [IconComponent, JourneyHeaderComponent],
  template: `
  <ao-journey-header [showHelp]="false" />
  <main id="main" class="ao-focus-page"><div class="ao-container ao-stack">
    @switch (state()) {
      @case ('ready') {
        <span class="chip brand" style="align-self:flex-start">Aadhaar KYC on your phone</span>
        <h1>Continue your Aadhaar verification here</h1>
        <div class="ao-card">
          <ol class="ao-stack tight" style="padding-left:20px;margin:0">
            <li>Sign in to DigiLocker with your Aadhaar and OTP, and share Aadhaar and PAN</li>
            <li>Take a live selfie</li>
            <li>Record a short video reading out the code shown on screen</li>
          </ol>
          <p class="small muted mb-0 ao-row" style="gap:6px;margin-top:8px"><ao-icon name="lock" [size]="16" /> Allow camera, microphone and location when asked.
            When you finish, go back to your laptop to confirm and continue.</p>
        </div>
        <button class="ao-btn block" type="button" (click)="start()" [disabled]="busy()">Start Aadhaar verification</button>
        <p class="small muted">This link works once and only for a few minutes. If it has expired, show a new QR code on your laptop.</p>
      }
      @case ('running') { <p role="status"><span class="spinner" aria-hidden="true"></span> {{ note() }}</p> }
      @case ('done') {
        <div class="ao-hero-ic ok" aria-hidden="true"><ao-icon name="check" [size]="32" /></div>
        <h1 class="center">Done on your phone</h1>
        <p class="center">{{ note() }}</p>
        <p class="center small muted">You can close this page.</p>
      }
      @case ('pending') {
        <div class="ao-alert info" role="status"><span class="icon">i</span><span>{{ note() }}</span></div>
        <button class="ao-btn block" type="button" (click)="finish()" [disabled]="busy()">Check again</button>
      }
      @case ('error') {
        <div class="ao-alert error" role="alert"><span class="icon">!</span><span>{{ note() }}</span></div>
      }
    }
  </div></main>`,
})
export class PhoneKycComponent implements OnInit {
  private readonly api = inject(ApiService);
  readonly state = signal<'ready' | 'running' | 'done' | 'pending' | 'error'>('ready');
  readonly note = signal('');
  readonly busy = signal(false);
  private token = '';

  ngOnInit(): void {
    this.token = (location.hash || '').replace(/^#/, '');
    // keep the one-time token out of the address bar and the browser history
    if (this.token) history.replaceState(null, '', location.pathname);
    if (!/^[A-Za-z0-9_-]{40,64}$/.test(this.token)) {
      this.state.set('error');
      this.note.set('This link is not complete. Scan the QR code on your laptop again.');
    }
  }

  start(): void {
    this.busy.set(true);
    this.api.post<PhoneStart>('/public/handoff/open', { token: this.token }).subscribe({
      next: async s => {
        this.state.set('running');
        this.note.set('Complete the steps in the Digio window…');
        try {
          await runDigio(s.session);
        } catch {
          // the result is always read from the server below
        }
        this.finish();
      },
      error: e => { this.busy.set(false); this.state.set('error'); this.note.set(apiError(e).message); },
    });
  }

  finish(): void {
    this.busy.set(true);
    this.state.set('running');
    this.note.set('Checking the verification result…');
    this.api.post<PhoneResult>('/public/handoff/finish', { token: this.token }).subscribe({
      next: r => {
        this.busy.set(false);
        this.note.set(r.message);
        this.state.set(r.outcome === 'COMPLETED' ? 'done' : r.outcome === 'PENDING' ? 'pending' : 'error');
      },
      error: e => { this.busy.set(false); this.state.set('error'); this.note.set(apiError(e).message); },
    });
  }
}
