/** Step rail phases and the "Why we ask" help shown beside each step (approved copy, 28-10-2026). */

export const PHASES: Record<string, string> = {
  MOBILE_OTP: 'Verify', EMAIL_OTP: 'Verify', ENTITY_CONTACT_OTP: 'Verify',
  PAN_VERIFY: 'KYC', KRA_CKYC_FETCH: 'KYC',
  PERSONAL_DETAILS: 'Profile',
  BANK_VERIFY: 'Bank & trading', SEGMENT_SELECT: 'Bank & trading',
  DOC_UPLOAD: 'Documents & IPV', SELFIE_IPV: 'Documents & IPV',
  JOINT_HOLDERS: 'People', NOMINATION: 'People',
  REVIEW_ESIGN: 'Sign', ESIGN_ALL: 'Sign',
  ENTITY_PAN_VERIFY: 'Entity', ENTITY_REGISTRY_FETCH: 'Entity', ENTITY_DETAILS: 'Entity',
  ENTITY_BANK_VERIFY: 'Bank', RELATED_PERSONS: 'People', RELATED_PERSON_KYC: 'People',
  ENTITY_DOCS: 'Documents & trading', FATCA_CRS: 'Documents & trading',
};

/** Steps that never appear as their own entry in the step rail (DigiLocker opens inside "KYC check" when needed). */
export const HIDDEN_IN_RAIL = new Set(['AADHAAR_DIGILOCKER']);
/** Steps shown in the rail as another step. */
export const RAIL_ALIAS: Record<string, string> = { AADHAAR_DIGILOCKER: 'KRA_CKYC_FETCH' };

export interface StepHelp { why: string; ready?: string[]; secure?: string; }

export const STEP_HELP: Record<string, StepHelp> = {
  EMAIL_OTP: { why: 'SEBI requires a verified email for contract notes, statements and account alerts.' },
  ENTITY_CONTACT_OTP: { why: 'Contract notes and statements for the entity are sent to this email.' },
  PAN_VERIFY: { why: 'Your PAN is your primary identity for trading. We confirm it with the Income Tax Department and use it to find your existing KYC.',
    ready: ['PAN card', 'Date of birth as on PAN'] },
  KRA_CKYC_FETCH: { why: 'If you already completed KYC with any SEBI intermediary, we reuse it from the KYC registration agencies, so you type less.' },
  AADHAAR_DIGILOCKER: { why: 'Aadhaar details from DigiLocker are digitally signed by the issuer, so they count as verified KYC.',
    secure: 'Your Aadhaar number is masked. We never store your full Aadhaar number, OTP or DigiLocker password.' },
  PERSONAL_DETAILS: { why: 'SEBI and PMLA rules require your income, occupation and PEP status to set the right risk profile. FATCA/CRS is required by Indian tax law.' },
  BANK_VERIFY: { why: 'SEBI allows payouts only to a bank account in your name. A ₹1 penny drop proves the account is yours.',
    ready: ['Cheque book or passbook for IFSC', 'Account number'] },
  ENTITY_BANK_VERIFY: { why: "Payouts go only to the entity's own current account.", ready: ['Cheque book or passbook for IFSC', 'Account number'] },
  SEGMENT_SELECT: { why: 'Derivatives segments carry higher risk, so SEBI requires proof of income before they are activated.' },
  DOC_UPLOAD: { why: 'Your signature goes on the account opening form. Income and bank proof are needed only for the cases shown.',
    ready: ['Signature on white paper', 'Latest ITR or salary slip (for F&O)'] },
  ENTITY_DOCS: { why: 'The document list follows the rules for your entity type.' },
  SELFIE_IPV: { why: 'In-person verification (IPV) is a SEBI requirement. A live selfie replaces a branch visit.',
    secure: 'The video and selfie go directly to the verification provider and are stored encrypted.' },
  JOINT_HOLDERS: { why: 'Joint holders share the demat account. Each must complete their own KYC and sign the form.' },
  RELATED_PERSONS: { why: 'SEBI requires KYC of everyone who manages or owns the entity, including beneficial owners.' },
  RELATED_PERSON_KYC: { why: 'Each person completes their own PAN, KYC and selfie from the link we sent.' },
  NOMINATION: { why: 'SEBI requires every new demat account holder to either nominate or opt out with a declaration.' },
  ENTITY_PAN_VERIFY: { why: 'The entity PAN identifies the account holder. Its 4th letter must match the entity type you chose.' },
  ENTITY_REGISTRY_FETCH: { why: 'We fetch registered details from the MCA registry so you type less.' },
  ENTITY_DETAILS: { why: 'Income and net worth set the risk profile of the entity account.' },
  FATCA_CRS: { why: 'Indian tax law requires every entity to self-certify its tax residence.' },
  REVIEW_ESIGN: { why: 'The account opening form is created from exactly what you see here. Signing locks it; editing later creates a new version to sign.' },
  ESIGN_ALL: { why: 'The account opening form is created from exactly what you see here. Every authorised signatory signs it.' },
};

export const DEFAULT_SECURE = 'Sensitive numbers such as PAN, Aadhaar and account numbers are masked on screen.';
