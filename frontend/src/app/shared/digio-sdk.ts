/**
 * Loads Digio's Web SDK (v11) on demand and runs one KYC / IPV request in an iframe. The iframe mode avoids
 * popup blockers, because the request is created by an API call after the click. Only Digio's own hosts may
 * serve the script.
 */
const ALLOWED_SDK_HOSTS = ['https://ext.digio.in/', 'https://app.digio.in/'];

interface DigioResponse { error_code?: string; message?: string; }
interface DigioInstance { init(): void; submit(id: string, identifier: string, token?: string): void; cancel(): void; }
type DigioCtor = new (options: Record<string, unknown>) => DigioInstance;

let loading: Promise<DigioCtor> | null = null;

function loadSdk(url: string): Promise<DigioCtor> {
  if (!ALLOWED_SDK_HOSTS.some(h => url.startsWith(h))) return Promise.reject(new Error('Untrusted SDK host'));
  const existing = (window as unknown as { Digio?: DigioCtor }).Digio;
  if (existing) return Promise.resolve(existing);
  if (!loading) {
    loading = new Promise<DigioCtor>((resolve, reject) => {
      const s = document.createElement('script');
      s.src = url;
      s.async = true;
      s.onload = () => {
        const ctor = (window as unknown as { Digio?: DigioCtor }).Digio;
        if (ctor) resolve(ctor); else reject(new Error('Digio SDK did not load'));
      };
      s.onerror = () => { loading = null; reject(new Error('Digio SDK could not be downloaded')); };
      document.head.appendChild(s);
    });
  }
  return loading;
}

/** e-Sign in the Digio window, then the usual return page, which asks the server for the verified status. */
export async function signWithDigio(run: DigioRun, goReturn: () => void, onError: (m: string) => void): Promise<void> {
  try {
    const r = await runDigio(run);
    if (!r.ok) { onError(r.message || 'Signing was not completed'); return; }
    goReturn();
  } catch (e) {
    onError((e as Error).message);
  }
}

export interface DigioRun { requestId: string; accessToken: string; identifier: string; sdkUrl: string; sdkEnvironment: string; }

/** Resolves when the customer finishes or closes the Digio window; the server always re-checks the result. */
export async function runDigio(run: DigioRun): Promise<{ ok: boolean; message?: string }> {
  const Digio = await loadSdk(run.sdkUrl);
  // The SDK's message handler can run with `this` bound outside the instance and then calls event_listener
  // unconditionally; give the prototype and constructor a no-op so it never throws.
  const noop = () => undefined;
  const loose = Digio as unknown as { event_listener?: unknown; prototype: { event_listener?: unknown } };
  loose.event_listener ??= noop;
  loose.prototype.event_listener ??= noop;
  return new Promise(resolve => {
    const digio = new Digio({
      environment: run.sdkEnvironment,
      is_iframe: true,
      theme: { primaryColor: '#1E3A8A', secondaryColor: '#0F172A' },
      // The SDK calls this for every funnel event and throws if it is missing; results come from the server.
      event_listener: () => undefined,
      callback: (r: DigioResponse) => resolve(r && r.error_code ? { ok: false, message: r.message } : { ok: true }),
    });
    digio.init();
    digio.submit(run.requestId, run.identifier, run.accessToken);
  });
}
