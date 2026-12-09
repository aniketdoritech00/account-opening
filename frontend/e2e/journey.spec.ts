import AxeBuilder from '@axe-core/playwright';
import { Page, expect, test } from '@playwright/test';

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const OTP = process.env['E2E_OTP'] ?? '123456';

async function a11y(page: Page, label: string): Promise<void> {
  const r = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(r.violations.map(v => `${label}: ${v.id} (${v.nodes.length})`)).toEqual([]);
}

function mobile(): string {
  return '9' + String(Math.floor(Math.random() * 1e9)).padStart(9, '0');
}

async function otp(page: Page): Promise<void> {
  // Types digit by digit, exercising the auto-advance between boxes
  await page.getByLabel('Digit 1 of 6').click();
  await page.keyboard.type(OTP, { delay: 30 });
}

test('individual applicant reaches submission with mock providers', async ({ page }) => {
  await page.goto('/');
  await a11y(page, 'landing');
  await page.getByRole('button', { name: /Continue/ }).click();
  await page.getByLabel('Mobile number').fill(mobile());
  await page.getByText('I agree to the Terms').click();
  await page.getByText('I allow Doritech to fetch').click();
  await a11y(page, 'mobile');
  await page.getByRole('button', { name: 'Send OTP' }).click();
  await otp(page);

  await expect(page.getByRole('heading', { name: 'Verify your email' })).toBeVisible();
  // Unique per run: the API allows only a few OTP sends per destination per hour
  await page.getByLabel('Email address').fill(`e2e.${Date.now()}.${Math.floor(Math.random() * 1e6)}@example.com`);
  await page.getByRole('button', { name: 'Send OTP' }).click();
  await otp(page);

  await expect(page.getByRole('heading', { name: 'Enter your PAN' })).toBeVisible();
  await a11y(page, 'pan');
  const pan = 'ABC' + 'P' + String.fromCharCode(65 + Math.floor(Math.random() * 26)) + String(1000 + Math.floor(Math.random() * 8000)).slice(0, 3) + '4' + 'K';
  await page.getByLabel('PAN', { exact: true }).fill(pan);
  await page.getByLabel('Date of birth').fill('1990-05-17');
  await page.getByRole('button', { name: /Verify PAN/ }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Confirm and continue' }).click();

  await expect(page.getByRole('heading', { name: 'A few details about you' })).toBeVisible();
  await a11y(page, 'personal');
  await page.getByText('Single', { exact: true }).click();
  await page.getByLabel('Occupation').selectOption('SALARIED');
  await page.getByLabel('Annual income').selectOption('5L_10L');
  await page.getByLabel('Net worth').selectOption('5L_10L');
  await page.getByText('I declare that the information above is true').click();
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByRole('heading', { name: 'Link your bank account' })).toBeVisible();
  await page.getByLabel('IFSC code').fill('HDFC0001234');
  await expect(page.getByText('Khar West, Mumbai')).toBeVisible();
  await page.getByLabel('Account number', { exact: true }).fill('50100123455678');
  await page.getByLabel('Re-enter account number').fill('50100123455678');
  await page.getByRole('button', { name: 'Verify bank account' }).click();
  await expect(page.getByText('Bank account verified')).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByRole('heading', { name: 'What would you like to trade?' })).toBeVisible();
  await a11y(page, 'segments');
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByRole('heading', { name: /signature & documents/ })).toBeVisible();
  await page.getByRole('button', { name: 'Photo of signature' }).click();
  await page.getByLabel('Choose file for signature').setInputFiles({ name: 'signature.png', mimeType: 'image/png', buffer: noisyPng() });
  await expect(page.getByText('1 of 1 ready')).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByRole('heading', { name: /Selfie/ })).toBeVisible();
  await page.locator('ao-camera-capture input[type=file]').setInputFiles({ name: 'selfie.png', mimeType: 'image/png', buffer: noisyPng() });
  await expect(page.getByText('Selfie verified')).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();

  await page.getByRole('button', { name: /Skip – no joint holders/ }).click();
  await page.getByRole('button', { name: "Don't nominate" }).click();
  await page.getByText('I confirm the opt-out declaration').click();
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByRole('heading', { name: 'Review your application' })).toBeVisible();
  await a11y(page, 'review');
  await page.getByRole('button', { name: 'Create my form' }).click();
  await page.getByText('I consent to authenticate with Aadhaar').click();
  await page.getByRole('button', { name: /Sign with Aadhaar/ }).click();
  await expect(page.getByText('MOCK e-SIGN SERVICE PROVIDER')).toBeVisible();
  await page.getByRole('button', { name: 'Sign document' }).click();
  await expect(page.getByRole('heading', { name: 'Signed & submitted' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Your account is being set up' })).toBeVisible();
  await a11y(page, 'status');
});

/** 200x... PNG with noise so the server's quality and liveness checks pass. */
function noisyPng(): Buffer {
  // Pre-generated at runtime would need canvas; a static 1x1 PNG is too small, so build a minimal noisy PNG via zlib
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const zlib = require('zlib');
  const w = 400, h = 300;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w * 3; x++) raw[y * (w * 3 + 1) + 1 + x] = Math.floor(Math.random() * 256);
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

function crc32(buf: Buffer): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c;
}
