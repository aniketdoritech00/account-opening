import { Component, EventEmitter, OnDestroy, Output, effect, inject, input, signal, untracked } from '@angular/core';
import { AssistAnswer, AssistConfig, AssistService } from '../core/assist.service';
import { apiError } from '../core/api.service';
import { I18n } from '../core/i18n';

const LABELS: Record<string, Record<string, string>> = {
  en: { open: 'Need help? Talk to AI Assistant', listening: 'Listening… say "repeat", "Hindi", "English" or "support"', play: 'Play', replay: 'Replay', pause: 'Pause',
    resume: 'Resume', stop: 'Stop', helpful: 'Was this helpful?', yes: 'Yes', no: 'No', support: 'Talk to support', mic: 'Speak a command',
    noVoice: 'Voice is not available on this device for this language, so the help is shown as text.', micDenied: 'Microphone not allowed. You can use the buttons instead.',
    close: 'Close', next: 'What you can do', thanks: 'Thank you for the feedback.', contact: 'Support', note: 'Automated help with approved answers. It cannot change your details or skip any check.' },
  hi: { open: 'मदद चाहिए? AI सहायक से बात करें', listening: 'सुन रहे हैं… "फिर से", "हिंदी", "English" या "सपोर्ट" बोलें', play: 'सुनें', replay: 'फिर से सुनें', pause: 'रोकें',
    resume: 'जारी रखें', stop: 'बंद करें', helpful: 'क्या इससे मदद मिली?', yes: 'हां', no: 'नहीं', support: 'सपोर्ट से बात करें', mic: 'बोलकर निर्देश दें',
    noVoice: 'इस डिवाइस पर इस भाषा में आवाज़ उपलब्ध नहीं है, इसलिए मदद टेक्स्ट में दिखाई गई है।', micDenied: 'माइक्रोफ़ोन की अनुमति नहीं मिली। आप बटन का उपयोग कर सकते हैं।',
    close: 'बंद करें', next: 'आप क्या कर सकते हैं', thanks: 'आपकी प्रतिक्रिया के लिए धन्यवाद।', contact: 'सपोर्ट', note: 'स्वचालित मदद, केवल स्वीकृत जवाबों के साथ। यह आपकी जानकारी नहीं बदल सकती और कोई जांच नहीं छोड़ सकती।' },
};
const SPEECH_LANG: Record<string, string> = { en: 'en-IN', hi: 'hi-IN', mr: 'mr-IN', ta: 'ta-IN', te: 'te-IN', bn: 'bn-IN', gu: 'gu-IN', kn: 'kn-IN', ml: 'ml-IN', pa: 'pa-IN' };
const LANG_NAME: Record<string, string> = { en: 'English', hi: 'हिंदी', mr: 'मराठी', ta: 'தமிழ்', te: 'తెలుగు', bn: 'বাংলা', gu: 'ગુજરાતી', kn: 'ಕನ್ನಡ', ml: 'മലയാളം', pa: 'ਪੰਜਾਬੀ' };

interface Recognition { lang: string; interimResults: boolean; maxAlternatives: number; start(): void; stop(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null; }

/**
 * "Need help? Talk to AI Assistant" under a journey error. It sends only the step and the error code, shows and reads
 * out the approved explanation (browser text-to-speech), and offers replay, pause, stop, language and support. The
 * microphone is used only after the customer presses the mic button and the browser asks for permission.
 */
@Component({
  selector: 'ao-assist',
  template: `
  @if (cfg()?.enabled && assist.lastError(); as err) {
    @if (!answer()) {
      <button type="button" class="ao-btn ghost sm assist-open" (click)="open(err.code)" [disabled]="loading()" [attr.aria-busy]="loading()">
        <span aria-hidden="true">🎧</span> {{ l('open') }}</button>
    } @else {
      @if (answer(); as a) {
        <section class="ao-card assist ao-stack tight" role="region" [attr.aria-label]="l('open')" [attr.lang]="a.lang">
          <div class="ao-row between wrap">
            <h2 class="h mb-0" style="font-size:1rem"><span aria-hidden="true">🎧</span> {{ a.title }}</h2>
            <span class="ao-row" role="group" aria-label="Language">
              @for (lg of cfg()!.languages; track lg) {
                <button type="button" class="ao-btn sm" [class.secondary]="a.lang !== lg" [attr.aria-pressed]="a.lang === lg" (click)="switchLang(lg)">{{ name(lg) }}</button>
              }
            </span>
          </div>
          <p class="mb-0" aria-live="polite">{{ a.text }}</p>
          @if (a.nextSteps.length) {
            <div><strong class="small">{{ l('next') }}</strong><ol class="small mb-0">@for (s of a.nextSteps; track $index) { <li>{{ s }}</li> }</ol></div>
          }
          @if (noVoice()) { <p class="small muted mb-0">{{ l('noVoice') }}</p> }
          <div class="ao-row wrap" role="group" aria-label="Voice controls">
            @if (canSpeak()) {
              @if (!speaking()) { <button type="button" class="ao-btn sm" (click)="speak(true)">▶ {{ played ? l('replay') : l('play') }}</button> }
              @else if (paused()) { <button type="button" class="ao-btn sm" (click)="resume()">▶ {{ l('resume') }}</button> }
              @else { <button type="button" class="ao-btn sm secondary" (click)="pause()">⏸ {{ l('pause') }}</button> }
              @if (speaking()) { <button type="button" class="ao-btn sm secondary" (click)="stop()">⏹ {{ l('stop') }}</button> }
            }
            @if (cfg()!.voiceInput && canListen()) {
              <button type="button" class="ao-btn sm secondary" (click)="listen()" [attr.aria-pressed]="listening()">🎤 {{ l('mic') }}</button>
            }
            @if (escalate.observed || a.supportEmail || a.supportPhone) {
              <button type="button" class="ao-btn sm ghost" (click)="toSupport()">☎ {{ l('support') }}</button>
            }
            <button type="button" class="ao-btn sm ghost" (click)="close()">{{ l('close') }}</button>
          </div>
          @if (listening()) { <p class="small mb-0" role="status">{{ l('listening') }}</p> }
          @if (micError()) { <p class="small muted mb-0" role="status">{{ micError() }}</p> }
          @if (showContact() && (a.supportEmail || a.supportPhone)) {
            <p class="small mb-0"><strong>{{ l('contact') }}:</strong> @if (a.supportPhone) { <a [href]="'tel:' + a.supportPhone">{{ a.supportPhone }}</a> }
              @if (a.supportEmail) { · <a [href]="'mailto:' + a.supportEmail">{{ a.supportEmail }}</a> }</p>
          }
          <div class="ao-row small" role="group" [attr.aria-label]="l('helpful')">
            @if (feedback() === null) {
              <span>{{ l('helpful') }}</span>
              <button type="button" class="ao-btn sm ghost" (click)="rate(true)">👍 {{ l('yes') }}</button>
              <button type="button" class="ao-btn sm ghost" (click)="rate(false)">👎 {{ l('no') }}</button>
            } @else { <span class="muted">{{ l('thanks') }}</span> }
          </div>
          <p class="small muted mb-0">{{ l('note') }}</p>
        </section>
      }
    }
    @if (failed()) { <p class="small muted" role="status">{{ failed() }}</p> }
  }
  `,
  styles: [`
    :host { display: block; margin-top: 12px; }
    .assist { border-left: 4px solid var(--ao-brand); }
    .assist-open { padding-left: 0; }
  `],
})
export class AssistComponent implements OnDestroy {
  readonly step = input<string>('');
  /** Opens the journey's call-back / support request; when not handled, the support contact is shown. */
  @Output() readonly escalate = new EventEmitter<void>();
  readonly assist = inject(AssistService);
  private readonly i18n = inject(I18n);
  readonly cfg = signal<AssistConfig | null>(null);
  readonly answer = signal<AssistAnswer | null>(null);
  readonly loading = signal(false);
  readonly failed = signal<string | null>(null);
  readonly speaking = signal(false);
  readonly paused = signal(false);
  readonly noVoice = signal(false);
  readonly listening = signal(false);
  readonly micError = signal<string | null>(null);
  readonly feedback = signal<boolean | null>(null);
  readonly showContact = signal(false);
  played = false;
  private code = '';
  private recognition: Recognition | null = null;

  constructor() {
    this.assist.config().subscribe(c => this.cfg.set(c));
    // a new step or a new error closes the previous explanation
    effect(() => {
      this.step();
      untracked(() => this.assist.clear());
    });
    effect(() => {
      const e = this.assist.lastError();
      untracked(() => { if (!e || e.code !== this.code) this.reset(); });
    });
  }

  l(key: string): string {
    const lang = this.answer()?.lang ?? this.i18n.lang();
    return (LABELS[lang] ?? LABELS['en'])[key] ?? LABELS['en'][key];
  }

  name(lang: string): string { return LANG_NAME[lang] ?? lang.toUpperCase(); }
  canSpeak(): boolean { return typeof window !== 'undefined' && 'speechSynthesis' in window && !this.noVoice(); }
  canListen(): boolean { return !!((window as unknown as Record<string, unknown>)['SpeechRecognition'] || (window as unknown as Record<string, unknown>)['webkitSpeechRecognition']); }

  open(code: string, lang?: string): void {
    this.code = code;
    this.loading.set(true);
    this.failed.set(null);
    const want = lang ?? (this.cfg()?.languages.includes(this.i18n.lang()) ? this.i18n.lang() : 'en');
    this.assist.explain(this.step() || 'UNKNOWN', code, want).subscribe({
      next: a => { this.loading.set(false); this.answer.set(a); this.feedback.set(null); this.speak(false); },
      error: e => { this.loading.set(false); this.failed.set(apiError(e).message); },
    });
  }

  switchLang(lang: string): void {
    this.stop();
    this.played = false;
    this.noVoice.set(false);
    this.open(this.code, lang);
  }

  /** Reads the approved text aloud. Nothing else is ever spoken. */
  speak(replay: boolean): void {
    const a = this.answer();
    if (!a || !('speechSynthesis' in window)) { this.noVoice.set(true); this.report('VOICE_UNAVAILABLE'); return; }
    const synth = window.speechSynthesis;
    const tag = SPEECH_LANG[a.lang] ?? a.lang;
    const voices = synth.getVoices();
    const voice = voices.find(v => v.lang === tag) ?? voices.find(v => v.lang.toLowerCase().startsWith(a.lang));
    if (voices.length && !voice && a.lang !== 'en') { this.noVoice.set(true); this.report('VOICE_UNAVAILABLE'); return; }
    synth.cancel();
    const u = new SpeechSynthesisUtterance([a.title, a.text, ...a.nextSteps].join('. '));
    u.lang = tag;
    if (voice) u.voice = voice;
    u.rate = 0.95;
    u.onend = () => { this.speaking.set(false); this.paused.set(false); };
    u.onerror = () => { this.speaking.set(false); this.paused.set(false); };
    this.speaking.set(true);
    this.paused.set(false);
    synth.speak(u);
    this.report(replay && this.played ? 'REPLAYED' : 'PLAYED');
    this.played = true;
  }

  pause(): void { window.speechSynthesis?.pause(); this.paused.set(true); }
  resume(): void { window.speechSynthesis?.resume(); this.paused.set(false); }
  stop(): void { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); this.speaking.set(false); this.paused.set(false); }

  /** Spoken commands only (repeat / language / support / stop); the browser asks for microphone permission first. */
  listen(): void {
    if (this.listening()) { this.recognition?.stop(); return; }
    const Ctor = ((window as unknown as Record<string, unknown>)['SpeechRecognition'] ?? (window as unknown as Record<string, unknown>)['webkitSpeechRecognition']) as (new () => Recognition) | undefined;
    if (!Ctor) return;
    this.stop();
    const r = new Ctor();
    r.lang = SPEECH_LANG[this.answer()?.lang ?? 'en'] ?? 'en-IN';
    r.interimResults = false;
    r.maxAlternatives = 3;
    r.onresult = e => {
      const said = Array.from(e.results[0] ?? []).map(x => x.transcript.toLowerCase()).join(' ');
      if (/repeat|again|dobara|फिर से|दोबारा/.test(said)) this.speak(true);
      else if (/hindi|हिंदी|हिन्दी/.test(said) && this.cfg()?.languages.includes('hi')) this.switchLang('hi');
      else if (/english|इंग्लिश|अंग्रेज़ी|अंग्रेजी/.test(said)) this.switchLang('en');
      else if (/support|help|call|सपोर्ट|मदद/.test(said)) this.toSupport();
      else if (/stop|रुको|बंद/.test(said)) this.stop();
    };
    r.onerror = e => { this.listening.set(false); if (e.error === 'not-allowed' || e.error === 'service-not-allowed') this.micError.set(this.l('micDenied')); };
    r.onend = () => this.listening.set(false);
    this.recognition = r;
    this.micError.set(null);
    this.listening.set(true);
    this.report('VOICE_INPUT');
    try { r.start(); } catch { this.listening.set(false); }
  }

  toSupport(): void {
    this.report('ESCALATED');
    this.stop();
    this.showContact.set(true);
    this.escalate.emit();
  }

  rate(helpful: boolean): void {
    this.feedback.set(helpful);
    this.report(helpful ? 'HELPFUL' : 'NOT_HELPFUL');
  }

  close(): void {
    this.stop();
    this.reset();
  }

  private report(action: string): void {
    const a = this.answer();
    if (a) this.assist.event(a.sessionId, action);
  }

  private reset(): void {
    this.stop();
    this.recognition?.stop();
    this.answer.set(null);
    this.failed.set(null);
    this.noVoice.set(false);
    this.showContact.set(false);
    this.played = false;
  }

  ngOnDestroy(): void {
    this.stop();
    this.recognition?.stop();
  }
}
