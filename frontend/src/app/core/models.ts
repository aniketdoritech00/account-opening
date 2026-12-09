/** DTO interfaces mirroring the backend API (com.doritech.accountopening.*Dtos). */

export interface ApiError {
  code: string;
  message: string;
  fieldErrors?: { field: string; message: string }[];
  details?: Record<string, unknown>;
  correlationId?: string;
}

export interface Page<T> { items: T[]; page: number; size: number; totalItems: number; totalPages: number; }

export interface OtpChallenge {
  challengeId: string; destinationMasked: string; expiresInSeconds: number; resendAfterSeconds: number;
  appNo?: string; devFixedOtp: boolean;
}
export interface SessionResponse { accessToken: string; expiresInSeconds: number; applicationId: string; appNo?: string; subjectType: string; }

export interface StepView { code: string; seq: number; titleEn: string; titleHi: string; status: string; userFacing: boolean; slaSeconds?: number; }
export interface Journey {
  applicationId: string; appNo: string; clientType: 'IND' | 'NON_IND'; subType: string; status: string; currentStep: string;
  lang: string; dpType?: string; steps: StepView[]; lastSavedAt: string; mockProviders: boolean; openQueries: number;
  personName?: string; mobileMasked?: string; emailMasked?: string; emailVerified: boolean; assisted: boolean;
  /** Set while a reviewer has returned the application to this step; returnedNote says what to fix. */
  returnedStep?: string; returnedNote?: string;
}

export interface AddressView { type?: string; line1: string; line2?: string; line3?: string; city: string; state: string; pincode: string; country?: string; source?: string; }
export interface PanVerify { status: string; nameAsPerPan: string; panMasked: string; dob: string; aadhaarSeeded: boolean; panType: string; mock: boolean; }
export interface KycCheck {
  status: 'FOUND' | 'NOT_FOUND' | 'ON_HOLD' | 'PROVIDER_UNAVAILABLE'; agency?: string; holdReason?: string; fullName?: string;
  fatherName?: string; dob?: string; gender?: string; address?: AddressView; retryAfterSeconds?: number; errorRef?: string; mock: boolean;
}
export interface DigiLockerData {
  fullName: string; aadhaarMasked: string; dob: string; gender: string; address?: AddressView; photoDocumentId?: string;
  nameMatchScore: number; nameMatches: boolean; mock: boolean;
}
export interface PersonalDetails {
  nameAsPerPan?: string; fatherSpouseType?: string; fatherSpouseName?: string; motherName?: string; maritalStatus?: string;
  gender?: string; occupation?: string; incomeRange?: string; netWorthRange?: string; pepStatus?: string; residentialStatus?: string;
  incomeAsOn?: string; tradingExperience?: string; qualification?: string;
  taxResidentIndiaOnly?: boolean; fatcaCountry?: string; fatcaTinOnFile: boolean; permanentAddress?: AddressView;
  correspondenceAddress?: AddressView; correspondenceSameAsPermanent?: boolean | null; prefilledFrom: Record<string, string>; completed: boolean;
}
export interface IfscView { ifsc: string; bankName: string; branch: string; city: string; state: string; address?: string; pincode?: string; micr?: string; }
export interface BankView {
  status: string; bankName?: string; branch?: string; ifsc?: string; accountType?: string; accountMasked?: string; nameAtBank?: string;
  nameAsPerPan?: string; matchScore?: number; threshold: number; method?: string; verifiedAt?: string; attemptsLeft: number; mock: boolean;
}
export interface SegmentOption { code: string; nameEn: string; nameHi: string; description: string; incomeProofRequired: boolean; allowed: boolean; restrictionReason?: string; selected: boolean; }
export interface PlanOption { code: string; name: string; description: string; deliveryBrokerage: string; intradayBrokerage: string; fnoBrokerage: string; accountOpeningFee: number; annualMaintenance: number; recommended: boolean; selected: boolean; }
export interface SegmentsView { segments: SegmentOption[]; plans: PlanOption[]; dpType: string | null; defaultDp: string; incomeProofRequired: boolean; allowedDps?: string[]; }
export interface DocVersion { version: number; originalName: string; mimeType: string; sizeBytes: number; qualityStatus: string; qualityNote?: string; uploadedAt: string; }
export interface DocRequirement { docType: string; label: string; hint?: string; mandatory: boolean; status: string; documentId?: string; latest?: DocVersion; }
export interface DocumentsView { items: DocRequirement[]; ready: number; total: number; }
export interface UploadResult { documentId: string; docType: string; version: number; qualityStatus: string; qualityNote?: string; sha256: string; }
export interface SelfieChallenge { readCode: string; attemptNo: number; maxAttempts: number; mode: 'CAMERA' | 'HOSTED'; }
export interface DigioKycResult { outcome: 'PENDING' | 'FAILED' | 'COMPLETED'; data?: DigiLockerData; ipvCovered: boolean; evidenceStatus?: string; message?: string; }
export interface HostedIpvStart { requestId: string; accessToken: string; identifier: string; sdkUrl: string; sdkEnvironment: string; attemptNo: number; maxAttempts: number; }
export interface SelfieResult { outcome: string; faceMatchScore?: number; threshold: number; failureReason?: string; attemptNo: number; attemptsLeft: number; manualReview: boolean; mock: boolean; }
export interface PersonView { id: string; role: string; fullName: string; mobileMasked: string; emailMasked?: string; inviteStatus: string; kycStatus: string; panMasked?: string; selfieStatus?: string; esignStatus?: string; invitedAt?: string; }
export interface PersonsView { persons: PersonView[]; maxPersons: number; counts: Record<string, number>; }
export interface NomineeView {
  seq: number; fullName: string; relationship: string; dob: string; sharePct: number; minor: boolean; guardianName?: string; guardianRelationship?: string;
  addressLine: string; addressLine2?: string; addressLine3?: string; city: string; state: string; pincode: string; country?: string;
  mobile?: string; email?: string; idType?: string; idNumber?: string; idLast4?: string;
  guardianSameAddress?: boolean; guardianAddressLine1?: string; guardianAddressLine2?: string; guardianCity?: string; guardianState?: string;
  guardianPincode?: string; guardianMobile?: string; guardianEmail?: string; guardianIdType?: string; guardianIdNumber?: string; guardianIdLast4?: string;
}
/** A choice the customer has not made yet is null (ENABLE_DEFAULT_SELECTION false: nothing is pre-selected). */
export interface PreferenceView {
  casMode: string | null; bsda: boolean; mfOnly: boolean; gsec: boolean; ddpi: boolean; familyMobile: string | null; familyEmail: string | null;
  jointMode: string | null; jointCommunication: string | null; defaultsKept: boolean; showMore: boolean;
  statementFrequency: string | null; annualReport: string | null; familyMobileName?: string | null; familyMobilePan?: string | null; familyEmailName?: string | null;
  familyEmailPan?: string | null; ecsDividend: boolean | null; pledgeAutoAccept: boolean | null; receiveAllCredits: boolean | null; shareEmailRta: boolean | null;
  etsEmail: boolean | null; ddpiSettlement: boolean; ddpiPledge: boolean; ddpiMutualFund: boolean; ddpiOpenOffer: boolean; disBooklet: boolean | null;
  contractNote: string | null; internetTrading: boolean | null; electronicCommunication: boolean | null; alertFacility: string | null; smsAlert: boolean | null;
  svcMoneyChanger: boolean; svcGaming: boolean; svcMoneyLending: boolean;
  /** Made without defaults: each choice is the customer's own; the DDPI purposes are ticked by the customer. */
  explicitChoices?: boolean;
}
/** Choices of "More account preferences" that start empty without default selection (field, what to choose). */
export const PREFERENCE_CHOICES: [keyof PreferenceView, string][] = [
  ['casMode', 'account statement (CAS)'], ['disBooklet', 'DIS booklet'], ['statementFrequency', 'statement frequency'], ['annualReport', 'annual report'],
  ['familyMobile', 'whose mobile number it is'], ['familyEmail', 'whose email it is'], ['ecsDividend', 'dividend through ECS'],
  ['pledgeAutoAccept', 'accepting pledge instructions'], ['receiveAllCredits', 'receiving every credit'], ['shareEmailRta', 'sharing email with the RTA'],
  ['etsEmail', 'holding statement by email'], ['internetTrading', 'internet trading'], ['electronicCommunication', 'communication by email'],
  ['smsAlert', 'SMS alert facility'], ['contractNote', 'contract note'], ['alertFacility', 'exchange / depository alerts'],
];
export interface NominationView { optOut?: boolean; version: number; nominees: NomineeView[]; maxNominees: number; completed: boolean; }
export interface ReviewSection { key: string; title: string; stepCode: string; status: string; fields: Record<string, string>; editable: boolean; }
export interface SignerView { id: string; name: string; role: string; status: string; you: boolean; kycStatus?: string | null; kycDocumentId?: string | null; }
export interface ReviewView { sections: ReviewSection[]; readyToSign: boolean; blockers: string[]; aofDocumentId?: string; aofVersion?: number; signers: SignerView[]; }
export interface EsignSdk { requestId: string; accessToken: string; identifier: string; sdkUrl: string; sdkEnvironment: string; }
export interface EsignInit { transactionId: string; redirectUrl?: string; mock: boolean; sdk?: EsignSdk; }
export interface EsignStatus { transactionId: string; status: string; failureReason?: string; allSigned: boolean; applicationStatus: string; signedDocumentId?: string; }
export interface StageView { code: string; title: string; status: string; completedAt?: string; detail?: string; }
export interface QueryView { id: string; message: string; status: string; response?: string; createdAt: string; }
export interface ProcessingView {
  status: string; appNo: string; submittedAt?: string; stages: StageView[]; clientCode?: string; depository?: string; boId?: string;
  activatedAt?: string; segments: string[]; mock: boolean; openQueries: QueryView[];
}
export interface DirectorView { din: string; name: string; designation: string; }
export interface EntityView {
  entityType: string; entityName?: string; panMasked?: string; incorporationDate?: string; cinLlpin?: string; gstin?: string;
  registryStatus?: string; directors: DirectorView[]; registeredAddress?: AddressView; correspondenceAddress?: AddressView;
  businessNature?: string; grossAnnualIncome?: number; netWorth?: number; netWorthDate?: string; fatcaEntityClass?: string;
  fatcaCountry?: string; giin?: string; mock: boolean;
}
export interface InviteInfo { appNo: string; role: string; personName: string; mobileMasked: string; inviterName: string; entityName?: string; expired: boolean; }
export interface InviteeView {
  applicationId: string; appNo: string; role: string; fullName: string; panMasked?: string; nameAsPerPan?: string; kycStatus: string;
  selfieStatus?: string; inviteStatus: string; esignStatus?: string; signingOpen: boolean; aofDocumentId?: string; entityName?: string; mock: boolean;
  kycEsignStatus?: string | null; kycDocumentId?: string | null;
}

// ---- Admin ---------------------------------------------------------------------------------------------------

export interface AdminProfile { id: string; username: string; fullName: string; email: string; roles: string[]; permissions: string[]; mustChangePassword: boolean; }
export interface AdminSession { accessToken: string; expiresInSeconds: number; user: AdminProfile; }
export interface Kpis { startedToday: number; inProgress: number; submittedToday: number; completedToday: number; stuckNow: number; criticalNow: number; avgCompletionSeconds?: number; conversionPct: number; }
export interface BoardCard {
  applicationId: string; appNo: string; name: string; initials: string; mobileLast4?: string; clientType: string; subType: string;
  dpType?: string; source: string; status: string; stepCode: string; onStepSeconds: number; slaSeconds?: number;
  slaState: 'WITHIN' | 'CROSSED' | 'CRITICAL'; inactive: boolean; struggling: boolean; helpRequested: boolean; failures: number;
  rmName?: string; rmInitials?: string; updatedAt: string;
}
export interface BoardColumn { stepCode: string; title: string; slaSeconds?: number; cards: BoardCard[]; }
export interface RmView { id: string; name: string; initials: string; }
export interface LiveBoard { kpis: Kpis; columns: BoardColumn[]; generatedAt: string; rms: RmView[]; }
export interface ApplicationRow {
  applicationId: string; appNo: string; name: string; clientType: string; subType: string; dpType?: string; status: string;
  currentStep: string; currentStepTitle: string; onStepSeconds: number; totalSeconds: number; failures: number; lastError?: string;
  device?: string; source: string; rmName?: string; slaState: string; createdAt: string;
}
export interface StepTimeline { stepCode: string; title: string; status: string; startedAt?: string; completedAt?: string; durationSeconds?: number; slaSeconds?: number; slaLevel: string; attempts: number; failures: number; errorCode?: string; }
export interface EventView { at: string; stepCode?: string; type: string; actorType: string; summary?: string; }
export interface CallView { at: string; vendor: string; operation: string; provider: string; outcome: string; latencyMs: number; mock: boolean; summary?: string; }
export interface EvidenceSource { source: string; status: string; detail?: string; }
export interface KycEvidenceView {
  id: string; purpose: string; provider: string; requestId: string; referenceId?: string; transactionId?: string; workflowName?: string;
  requestStatus?: string; completedAt?: string; aadhaarStatus?: string; aadhaarMasked?: string; aadhaarName?: string; aadhaarDob?: string;
  aadhaarGender?: string; aadhaarAddress?: string; pan?: string; panName?: string; selfieStatus?: string; faceMatchResult?: string;
  faceMatchConfidence?: number; livenessResult?: string; livenessScore?: number; videoStatus?: string; videoMethod?: string; videoOtp?: string;
  videoFaceMatch?: string; geoLatitude?: number; geoLongitude?: number; geoAddress?: string;
  files: { selfie?: string; video?: string; videoFrame?: string; aadhaarPhoto?: string; aadhaarXml?: string; panImage?: string };
  mediaStatus: string; mediaError?: string; mediaAttempts: number; unavailableItems?: string; otpReviewResult?: string; otpReviewedBy?: string;
  otpReviewedAt?: string; otpReviewRemarks?: string; sources: EvidenceSource[]; createdAt: string; updatedAt: string;
}
export interface EvidenceReviewView { subjectType: string; subjectRef: string; subjectLabel: string; reviewerName: string; reviewerRole?: string; result: string; previousResult?: string; remarks?: string; at: string; }
export interface FormVersion { version: number; referenceId: string; pages?: number; aofDocumentId?: string; aofSha256?: string; signedSha256?: string; signedAt?: string; signedDocumentIds: string[]; createdAt: string; }
export interface EvidencePanel { sensitive: boolean; otpCheckRequired: boolean; items: KycEvidenceView[]; reviews: EvidenceReviewView[]; forms: FormVersion[]; }
export interface AdminDocument { id: string; docType: string; person?: string; version: number; status: string; mimeType?: string; sizeBytes: number; qualityStatus?: string; locked: boolean; updatedAt: string; }
export interface NoteView { at: string; author: string; body: string; }
export interface AlertView { id: string; applicationId: string; appNo: string; name: string; stepCode: string; stepTitle: string; level: string; status: string; assignee?: string; breachedAt: string; overBySeconds: number; resolutionRemarks?: string; resolvedAt?: string; }
export interface JobView { id: string; applicationId: string; appNo: string; jobType: string; label: string; status: string; attempts: number; maxAttempts: number; nextRetryAt?: string; providerRef?: string; lastResponse?: string; errorSummary?: string; mock: boolean; createdAt: string; updatedAt: string; }
export interface PersonSummary { id: string; role: string; name: string; panMasked?: string; mobileMasked?: string; kycStatus: string; inviteStatus?: string; selfieStatus?: string; esignStatus?: string; }
export interface ReviewSummary { id: string; stage: string; status: string; reason?: string; maker?: string; makerDecision?: string; makerRemarks?: string; checker?: string; checkerDecision?: string; checkerRemarks?: string; createdAt: string; }
export interface Applicant360 {
  summary: ApplicationRow; mobileMasked?: string; emailMasked?: string; panMasked?: string; details: Record<string, unknown>;
  steps: StepTimeline[]; events: EventView[]; calls: CallView[]; documents: AdminDocument[]; riskFlags: string[]; notes: NoteView[];
  queries: QueryView[]; alerts: AlertView[]; jobs: JobView[]; persons: PersonSummary[]; reviews: ReviewSummary[];
  account: Record<string, unknown>; activationBlockers: string[]; mock: boolean;
}
export interface ReviewQueueItem { id: string; stage: string; status: string; reason?: string; application: ApplicationRow; createdAt: string; maker?: string; }
export interface ChecklistItem { code: string; label: string; mandatory: boolean; }
export interface Comparison { field: string; submitted?: string; verified?: string; source: string; result: string; }
export interface ReviewDetail {
  review: ReviewSummary; application: ApplicationRow; checklist: ChecklistItem[]; makerChecklist: Record<string, boolean>;
  comparisons: Comparison[]; documents: AdminDocument[]; riskFlags: string[]; queries: QueryView[]; youAreMaker: boolean;
  /** Completed applicant steps the reviewer can return the application to. */
  returnableSteps: { code: string; title: string }[];
}
export interface FunnelStep { stepCode: string; title: string; reached: number; completed: number; dropPct: number; avgSeconds?: number; p90Seconds?: number; slaCompliancePct: number; }
export interface Funnel {
  from: string; to: string; started: number; submitted: number; activated: number; conversionPct: number; steps: FunnelStep[];
  failureReasons: { label: string; count: number }[]; daily: { date: string; started: number; submitted: number; activated: number }[];
  byClientType: Record<string, number>; byDepository: Record<string, number>; slaCompliancePct: number;
}
export interface SettingView { key: string; value: string; type: string; category: string; description: string; min?: number; max?: number; updatedBy?: string; updatedAt: string; pendingChange: boolean; }
export interface StepConfigView { clientType: string; stepCode: string; seq: number; title: string; slaSeconds: number; maxRetries: number; enabled: boolean; userFacing: boolean; }
export interface ChangeRequestView { id: string; targetType: string; targetKey: string; oldValue?: string; newValue: string; reason: string; status: string; requestedBy: string; requestedAt: string; decidedBy?: string; decidedAt?: string; decisionNote?: string; }
/** A notification template; heading and ctaLabel (the {{link}} button) exist only on email templates. */
export interface TemplateView { code: string; channel: string; lang: string; subject?: string; body: string; active: boolean; heading?: string; ctaLabel?: string; }
export interface TemplatePreview { subject?: string; text: string; html?: string; }
export interface ConfigView {
  settings: SettingView[]; steps: StepConfigView[];
  plans: { code: string; name: string; description: string; delivery: string; intraday: string; fno: string; openingFee: number; amc: number; active: boolean; recommended: boolean; sortOrder: number }[];
  segments: { code: string; name: string; incomeProofRequired: boolean; allowedForMinor: boolean; allowedForTrust: boolean; enabled: boolean }[];
  documentMatrix: { entityType: string; docType: string; label: string; mandatory: boolean }[];
  templates: TemplateView[];
  changeRequests: ChangeRequestView[];
}
export interface UserView { id: string; username: string; fullName: string; email: string; enabled: boolean; locked: boolean; roles: string[]; lastLoginAt?: string; createdAt: string; }
export interface RoleView { code: string; name: string; description: string; permissions: string[]; }
export interface AuditView { at: string; actorType: string; actor?: string; action: string; targetType?: string; targetRef?: string; outcome: string; ip?: string; details?: string; }
export interface TicketView { id: string; applicationId: string; appNo: string; type: string; stepCode?: string; message?: string; preferredSlot?: string; status: string; createdAt: string; }
