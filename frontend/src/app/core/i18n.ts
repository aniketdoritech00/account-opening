import { Injectable, Pipe, PipeTransform, effect, inject, signal } from '@angular/core';

export type Lang = 'en' | 'hi';

/** English is the source; Hindi translations for the applicant journey. Missing keys fall back to English. */
const EN: Record<string, string> = {
  'app.name': 'Doritech Account Opening',
  'common.continue': 'Continue', 'common.back': 'Back', 'common.verify': 'Verify', 'common.save': 'Save', 'common.edit': 'Edit',
  'common.retry': 'Try again', 'common.cancel': 'Cancel', 'common.close': 'Close', 'common.help': 'Help',
  'common.saved': 'Saved', 'common.savedAgo': 'Saved {s}', 'common.justNow': 'just now', 'common.loading': 'Loading…',
  'common.change': 'Change', 'common.optional': 'optional', 'common.yes': 'Yes', 'common.no': 'No',
  'header.step': 'Step {n} of {t} – {name}', 'header.timeLeft': '~ {m} min left', 'header.skip': 'Skip to main content',
  'lang.toggle': 'Language', 'theme.toggle': 'Switch colour theme',
  'landing.badge': 'Fully online · Sign with your Aadhaar', 'landing.title': 'Open your Trading + Demat account',
  'landing.subtitle': 'Keep your PAN, Aadhaar-linked mobile and bank details handy. No forms to print, no branch visit.', 'landing.who': 'Who is this account for?',
  'landing.individual': 'Individual', 'landing.individualDesc': 'For yourself. You can invite joint holders later.',
  'landing.entity': 'Company / LLP / Partnership / HUF / Trust', 'landing.entityDesc': 'Non-individual account. Directors, partners or trustees complete KYC from a link.',
  'landing.need': 'Keep these ready', 'landing.needPan': 'PAN card', 'landing.needMobile': 'Mobile linked to Aadhaar',
  'landing.needBank': 'Bank account details', 'landing.needSign': 'Signature on white paper',
  'landing.resume': 'Already started? Resume your application', 'landing.admin': 'Staff sign-in',
  'mobile.title': 'Verify your mobile number', 'mobile.subtitle': "Use the mobile linked to your Aadhaar. You'll need it again for e-Sign.",
  'mobile.label': 'Mobile number', 'mobile.hint': '10 digits, without +91',
  'consent.terms': 'I agree to the Terms of Use and Privacy Policy', 'consent.kyc': 'I allow Doritech to fetch my KYC records from KRA, CKYC and DigiLocker for account opening',
  'consent.comm': 'Send me updates on SMS, email and WhatsApp', 'mobile.send': 'Send OTP',
  'otp.sentTo': 'OTP sent to', 'otp.enter': 'Enter 6-digit OTP', 'otp.resendIn': 'Resend OTP in {s}s', 'otp.resend': 'Resend OTP',
  'otp.devHint': 'Development mode: the OTP is 123456 (mock SMS/email provider).', 'otp.digit': 'Digit {n} of 6',
  'email.title': 'Verify your email', 'email.subtitle': 'Contract notes and statements will be sent here.', 'email.label': 'Email address',
  'pan.title': 'Enter your PAN', 'pan.subtitle': "We'll fetch your name from the Income Tax Department and check your KYC.",
  'pan.label': 'PAN', 'pan.hint': '10 characters · e.g. ABCDE1234F', 'pan.dob': 'Date of birth', 'pan.dobHint': 'As printed on your PAN card',
  'pan.aadhaarNote': 'Your PAN must be linked to Aadhaar to trade.', 'pan.verified': 'PAN verified', 'pan.nameAsPer': 'Name as per PAN',
  'kyc.checking': 'Checking your KYC records…', 'kyc.checkingSub': 'This usually takes under 10 seconds.',
  'kyc.found': 'Good news, your KYC is already done', 'kyc.foundSub': 'Check these details from your KYC record. Edit anything that has changed in the next step.',
  'kyc.notFound': "No KYC record yet. Let's create one.", 'kyc.notFoundSub': 'This is common for first-time investors. Fetch your Aadhaar details from DigiLocker. It takes about 2 minutes.',
  'kyc.hold': 'Your KYC is on hold', 'kyc.holdSub': "The KYC registration agency couldn't validate part of your record. This is usually quick to fix, and your progress is saved.",
  'kyc.unavailable': 'KRA service is not responding', 'kyc.unavailableSub': "This is on their side, not yours. Try again or continue with DigiLocker instead.",
  'kyc.confirm': 'Confirm and continue', 'kyc.useDigilocker': 'Continue with DigiLocker',
  'dl.title': 'Fetch your Aadhaar from DigiLocker', 'dl.subtitle': "You'll go to DigiLocker, a Government of India service, and come back here automatically.",
  'dl.access': "We'll access only", 'dl.accessList': 'Aadhaar: name, date of birth, gender, address and photo', 'dl.never': 'We never see your Aadhaar OTP or DigiLocker password.',
  'dl.consent': 'I consent to sharing my Aadhaar details from DigiLocker with Doritech for KYC', 'dl.go': 'Continue to DigiLocker',
  'dl.confirmTitle': 'Confirm your Aadhaar details',
  'personal.title': 'A few details about you', 'personal.subtitle': "We've filled in what we could. Check and continue.",
  'bank.title': 'Link your bank account', 'bank.subtitle': 'Money you add or withdraw moves only to and from this account.',
  'segments.title': 'What would you like to trade?', 'segments.subtitle': 'You can add segments later from your account.',
  'docs.title': 'Add your signature & documents', 'docs.subtitle': 'We check image quality as you go.',
  'selfie.title': 'Selfie & in-person verification', 'joint.title': 'Add joint holders (optional)',
  'nominee.title': 'Add a nominee', 'review.title': 'Review your application', 'esign.title': 'Last step: sign with Aadhaar OTP',
  'status.title': 'Your account is being set up', 'active.title': 'Welcome to Doritech!',
  'help.title': 'Need help?', 'help.callback': 'Request a call-back', 'help.message': 'Tell us what you need help with',
  'idle.title': 'Stuck? We can help', 'idle.body': 'You have been on this step for a while. Request a call-back and our team will guide you.',
  'expired.title': 'Your session timed out', 'expired.body': 'For your security, we sign you out after 15 minutes of no activity. Nothing is lost.',
  'expired.resume': 'Verify mobile & continue', 'expired.new': 'Start a new application',
};

const HI: Record<string, string> = {
  'app.name': 'Doritech खाता खोलना',
  'common.continue': 'आगे बढ़ें', 'common.back': 'पीछे', 'common.verify': 'सत्यापित करें', 'common.save': 'सहेजें', 'common.edit': 'बदलें',
  'common.retry': 'फिर से कोशिश करें', 'common.cancel': 'रद्द करें', 'common.close': 'बंद करें', 'common.help': 'मदद',
  'common.saved': 'सहेजा गया', 'common.savedAgo': '{s} सहेजा गया', 'common.justNow': 'अभी', 'common.loading': 'लोड हो रहा है…',
  'common.change': 'बदलें', 'common.optional': 'वैकल्पिक', 'common.yes': 'हाँ', 'common.no': 'नहीं',
  'header.step': 'चरण {n} / {t} – {name}', 'header.timeLeft': '~ {m} मिनट बाकी', 'header.skip': 'मुख्य सामग्री पर जाएँ',
  'lang.toggle': 'भाषा', 'theme.toggle': 'रंग थीम बदलें',
  'landing.badge': 'पूरी तरह ऑनलाइन · आधार से साइन करें', 'landing.title': 'अपना ट्रेडिंग + डीमैट खाता खोलें',
  'landing.subtitle': 'अपना PAN, आधार से जुड़ा मोबाइल और बैंक विवरण साथ रखें। कोई फ़ॉर्म प्रिंट नहीं, शाखा जाने की ज़रूरत नहीं।', 'landing.who': 'यह खाता किसके लिए है?',
  'landing.individual': 'व्यक्तिगत', 'landing.individualDesc': 'अपने लिए। संयुक्त धारकों को बाद में जोड़ सकते हैं।',
  'landing.entity': 'कंपनी / एलएलपी / साझेदारी / एचयूएफ़ / ट्रस्ट', 'landing.entityDesc': 'गैर-व्यक्तिगत खाता। निदेशक, साझेदार या ट्रस्टी लिंक से केवाईसी पूरी करते हैं।',
  'landing.need': 'ये तैयार रखें', 'landing.needPan': 'पैन कार्ड', 'landing.needMobile': 'आधार से जुड़ा मोबाइल',
  'landing.needBank': 'बैंक खाते का विवरण', 'landing.needSign': 'सफ़ेद कागज़ पर हस्ताक्षर',
  'landing.resume': 'पहले शुरू किया था? आवेदन फिर से शुरू करें', 'landing.admin': 'स्टाफ़ साइन-इन',
  'mobile.title': 'अपना मोबाइल नंबर सत्यापित करें', 'mobile.subtitle': 'आधार से जुड़ा मोबाइल इस्तेमाल करें। ई-साइन के लिए इसकी फिर ज़रूरत होगी।',
  'mobile.label': 'मोबाइल नंबर', 'mobile.hint': '10 अंक, +91 के बिना',
  'consent.terms': 'मैं उपयोग की शर्तों और गोपनीयता नीति से सहमत हूँ', 'consent.kyc': 'मैं खाता खोलने के लिए KRA, CKYC और डिजिलॉकर से मेरे केवाईसी रिकॉर्ड लेने की अनुमति देता/देती हूँ',
  'consent.comm': 'मुझे SMS, ईमेल और WhatsApp पर अपडेट भेजें', 'mobile.send': 'OTP भेजें',
  'otp.sentTo': 'OTP भेजा गया', 'otp.enter': '6 अंकों का OTP दर्ज करें', 'otp.resendIn': '{s} सेकंड में OTP दोबारा भेजें', 'otp.resend': 'OTP दोबारा भेजें',
  'otp.devHint': 'डेवलपमेंट मोड: OTP 123456 है (मॉक SMS/ईमेल)।', 'otp.digit': '6 में से अंक {n}',
  'email.title': 'अपना ईमेल सत्यापित करें', 'email.subtitle': 'कॉन्ट्रैक्ट नोट और स्टेटमेंट यहाँ भेजे जाएँगे।', 'email.label': 'ईमेल पता',
  'pan.title': 'अपना पैन दर्ज करें', 'pan.subtitle': 'हम आयकर विभाग से आपका नाम लेंगे और आपकी केवाईसी जाँचेंगे।',
  'pan.label': 'पैन', 'pan.hint': '10 अक्षर · जैसे ABCDE1234F', 'pan.dob': 'जन्म तिथि', 'pan.dobHint': 'जैसा पैन कार्ड पर छपा है',
  'pan.aadhaarNote': 'ट्रेड करने के लिए पैन आधार से जुड़ा होना चाहिए।', 'pan.verified': 'पैन सत्यापित', 'pan.nameAsPer': 'पैन के अनुसार नाम',
  'kyc.checking': 'आपके केवाईसी रिकॉर्ड जाँचे जा रहे हैं…', 'kyc.checkingSub': 'आमतौर पर 10 सेकंड से कम लगते हैं।',
  'kyc.found': 'अच्छी खबर, आपकी केवाईसी पहले से हो चुकी है', 'kyc.foundSub': 'अपने केवाईसी रिकॉर्ड का विवरण जाँचें। बदला हुआ विवरण अगले चरण में सुधारें।',
  'kyc.notFound': 'अभी कोई केवाईसी रिकॉर्ड नहीं है। चलिए बनाते हैं।', 'kyc.notFoundSub': 'पहली बार निवेश करने वालों के साथ ऐसा होता है। डिजिलॉकर से अपना आधार विवरण लें। लगभग 2 मिनट लगेंगे।',
  'kyc.hold': 'आपकी केवाईसी रुकी हुई है', 'kyc.holdSub': 'केवाईसी एजेंसी आपके रिकॉर्ड का एक हिस्सा सत्यापित नहीं कर सकी। यह जल्दी ठीक हो जाता है और आपकी प्रगति सहेजी गई है।',
  'kyc.unavailable': 'KRA सेवा जवाब नहीं दे रही', 'kyc.unavailableSub': 'यह उनकी ओर से है, आपकी ओर से नहीं। फिर से कोशिश करें या डिजिलॉकर से आगे बढ़ें।',
  'kyc.confirm': 'पुष्टि करें और आगे बढ़ें', 'kyc.useDigilocker': 'डिजिलॉकर से आगे बढ़ें',
  'dl.title': 'डिजिलॉकर से अपना आधार लें', 'dl.subtitle': 'आप भारत सरकार की सेवा डिजिलॉकर पर जाएँगे और अपने आप यहाँ लौट आएँगे।',
  'dl.access': 'हम केवल यह देखेंगे', 'dl.accessList': 'आधार: नाम, जन्म तिथि, लिंग, पता और फ़ोटो', 'dl.never': 'हम आपका आधार OTP या डिजिलॉकर पासवर्ड कभी नहीं देखते।',
  'dl.consent': 'मैं केवाईसी के लिए डिजिलॉकर से अपना आधार विवरण Doritech के साथ साझा करने की सहमति देता/देती हूँ', 'dl.go': 'डिजिलॉकर पर जाएँ',
  'dl.confirmTitle': 'अपने आधार विवरण की पुष्टि करें',
  'personal.title': 'आपके बारे में कुछ जानकारी', 'personal.subtitle': 'हमने जो भर सकते थे भर दिया है। जाँचें और आगे बढ़ें।',
  'bank.title': 'अपना बैंक खाता जोड़ें', 'bank.subtitle': 'पैसा केवल इसी खाते से जमा या निकाला जाएगा।',
  'segments.title': 'आप किसमें ट्रेड करना चाहेंगे?', 'segments.subtitle': 'आप बाद में अपने खाते से सेगमेंट जोड़ सकते हैं।',
  'docs.title': 'अपने हस्ताक्षर और दस्तावेज़ जोड़ें', 'docs.subtitle': 'हम साथ-साथ फ़ोटो की गुणवत्ता जाँचते हैं।',
  'selfie.title': 'सेल्फ़ी और व्यक्तिगत सत्यापन', 'joint.title': 'संयुक्त धारक जोड़ें (वैकल्पिक)',
  'nominee.title': 'नामांकित व्यक्ति जोड़ें', 'review.title': 'अपने आवेदन की समीक्षा करें', 'esign.title': 'अंतिम चरण: आधार OTP से हस्ताक्षर करें',
  'status.title': 'आपका खाता तैयार किया जा रहा है', 'active.title': 'Doritech में आपका स्वागत है!',
  'help.title': 'मदद चाहिए?', 'help.callback': 'कॉल-बैक का अनुरोध करें', 'help.message': 'बताइए आपको किस बारे में मदद चाहिए',
  'idle.title': 'अटक गए? हम मदद कर सकते हैं', 'idle.body': 'आप इस चरण पर काफ़ी देर से हैं। कॉल-बैक का अनुरोध करें, हमारी टीम मार्गदर्शन करेगी।',
  'expired.title': 'आपका सत्र समाप्त हो गया', 'expired.body': 'सुरक्षा के लिए 15 मिनट निष्क्रियता के बाद हम साइन आउट कर देते हैं। कुछ भी नहीं खोया है।',
  'expired.resume': 'मोबाइल सत्यापित करें और जारी रखें', 'expired.new': 'नया आवेदन शुरू करें',
};

@Injectable({ providedIn: 'root' })
export class I18n {
  readonly lang = signal<Lang>(initialLang());

  constructor() {
    effect(() => {
      const l = this.lang();
      document.documentElement.lang = l;
      try { localStorage.setItem('ao.lang', l); } catch { /* storage unavailable */ }
    });
  }

  t(key: string, params?: Record<string, string | number>): string {
    let s = (this.lang() === 'hi' ? HI[key] : undefined) ?? EN[key] ?? key;
    if (params) Object.entries(params).forEach(([k, v]) => (s = s.replace(`{${k}}`, String(v))));
    return s;
  }
}

function initialLang(): Lang {
  try {
    const v = localStorage.getItem('ao.lang');
    if (v === 'hi' || v === 'en') return v;
  } catch { /* storage unavailable */ }
  return navigator.language?.startsWith('hi') ? 'hi' : 'en';
}

@Pipe({ name: 't', standalone: true, pure: false })
export class TranslatePipe implements PipeTransform {
  private readonly i18n = inject(I18n);
  transform(key: string, params?: Record<string, string | number>): string {
    return this.i18n.t(key, params);
  }
}
