import { Component, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService, apiError } from '../core/api.service';
import { APP_URL } from '../core/app-base';

/**
 * Development-only stand-ins for DigiLocker and the e-Sign provider. They are visibly labelled MOCK and only work
 * when the backend runs with app.providers.mode=mock.
 */
@Component({
  selector: 'ao-mock-digilocker',
  standalone: true,
  template: `
    <div class="mock-banner">MOCK DIGILOCKER · development only · no real Aadhaar data</div>
    <main id="main" class="ao-container ao-stack" style="padding-top:24px">
      <h1>DigiLocker (mock)</h1>
      @if (profile(); as p) {
        <p>Signed in as the synthetic DigiLocker account for <strong>{{ p['name'] }}</strong> (Aadhaar {{ p['aadhaar'] }}).</p>
        <p class="muted">Doritech is requesting: Aadhaar (name, date of birth, gender, address, photo) and PAN.</p>
        <div class="ao-actions">
          <button class="ao-btn secondary" (click)="decide(false)">Deny</button>
          <button class="ao-btn block" (click)="decide(true)">Allow</button>
        </div>
      } @else if (error()) { <div class="ao-alert error" role="alert"><span class="icon">!</span>{{ error() }}</div> }
    </main>`,
})
export class MockDigiLockerComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  readonly profile = signal<Record<string, unknown> | null>(null);
  readonly error = signal<string | null>(null);
  private readonly q = new URLSearchParams(location.search);

  ngOnInit(): void {
    this.api.get<Record<string, unknown>>('/mock-providers/digilocker/profile', { state: this.q.get('state') })
      .subscribe({ next: p => this.profile.set(p), error: e => this.error.set(apiError(e).message) });
  }

  decide(allow: boolean): void {
    this.api.post<{ redirect: string }>('/mock-providers/digilocker/authorize', { state: this.q.get('state'), redirectUri: this.q.get('redirect_uri'), allow })
      .subscribe({ next: r => this.router.navigateByUrl(r.redirect.substring(APP_URL.length)), error: e => this.error.set(apiError(e).message) });
  }
}

@Component({
  selector: 'ao-mock-esign',
  standalone: true,
  template: `
    <div class="mock-banner">MOCK e-SIGN SERVICE PROVIDER · development only · not legally valid</div>
    <main id="main" class="ao-container ao-stack" style="padding-top:24px">
      <h1>Aadhaar e-Sign (mock)</h1>
      @if (signer()) {
        <p>Signing the account opening form for <strong>{{ signer() }}</strong>.</p>
        <div class="ao-field"><label for="aad">Aadhaar number (mock, not stored)</label><input id="aad" class="ao-input mono" value="XXXX XXXX 4821" readonly /></div>
        <div class="ao-field"><label for="otp">Aadhaar OTP (any 6 digits in mock mode)</label><input id="otp" class="ao-input mono" inputmode="numeric" maxlength="6" value="123456" /></div>
        <div class="ao-actions">
          <button class="ao-btn secondary" (click)="decide(false)" [disabled]="busy()">Cancel signing</button>
          <button class="ao-btn block" (click)="decide(true)" [disabled]="busy()">Sign document</button>
        </div>
      }
      @if (error()) { <div class="ao-alert error" role="alert"><span class="icon">!</span>{{ error() }}</div> }
    </main>`,
})
export class MockEsignComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  readonly signer = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);
  private readonly txn = new URLSearchParams(location.search).get('txn') ?? '';

  ngOnInit(): void {
    this.api.get<{ signer: string }>(`/mock-providers/esign/${encodeURIComponent(this.txn)}`)
      .subscribe({ next: r => this.signer.set(r.signer), error: e => this.error.set(apiError(e).message) });
  }

  decide(approve: boolean): void {
    this.busy.set(true);
    this.api.post(`/mock-providers/esign/${encodeURIComponent(this.txn)}/decision`, { approve }).subscribe({
      next: () => this.router.navigate(['/esign/return']),
      error: e => { this.error.set(apiError(e).message); this.busy.set(false); },
    });
  }
}
