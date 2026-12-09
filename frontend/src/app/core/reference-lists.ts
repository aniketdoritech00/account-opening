/**
 * Lists the journey offers. Values are our canonical values; the code each depository / KRA expects comes from the
 * code masters on the server (Admin > Code masters), so a CDSL or NSDL code change never needs a frontend release.
 */

/** All 28 states and 8 union territories (names as in the code master). */
export const INDIAN_STATES: readonly string[] = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir',
  'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya',
  'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
];

export const NOMINEE_RELATIONSHIPS: readonly (readonly [string, string])[] = [
  ['SPOUSE', 'Spouse'], ['SON', 'Son'], ['DAUGHTER', 'Daughter'], ['FATHER', 'Father'], ['MOTHER', 'Mother'],
  ['BROTHER', 'Brother'], ['SISTER', 'Sister'], ['GRANDSON', 'Grandson'], ['GRANDDAUGHTER', 'Granddaughter'],
  ['GRANDFATHER', 'Grandfather'], ['GRANDMOTHER', 'Grandmother'], ['SONS_WIFE', "Son's wife"], ['DAUGHTERS_HUSBAND', "Daughter's husband"],
  ['FATHER_IN_LAW', 'Father-in-law'], ['MOTHER_IN_LAW', 'Mother-in-law'], ['BROTHER_IN_LAW', 'Brother-in-law'],
  ['SISTER_IN_LAW', 'Sister-in-law'], ['OTHER', 'Other'],
];

export const GUARDIAN_RELATIONSHIPS: readonly (readonly [string, string])[] = [
  ['FATHER', 'Father'], ['MOTHER', 'Mother'], ['LEGAL_GUARDIAN', 'Legal guardian'], ['GRANDFATHER', 'Grandfather'],
  ['GRANDMOTHER', 'Grandmother'], ['BROTHER', 'Brother'], ['SISTER', 'Sister'], ['OTHER', 'Other'],
];

export const NOMINEE_ID_TYPES: readonly (readonly [string, string])[] = [
  ['PAN', 'PAN'], ['AADHAAR', 'Aadhaar (last 4 digits)'], ['PASSPORT', 'Passport'], ['DL', 'Driving licence'],
];

export const GUARDIAN_ID_TYPES: readonly (readonly [string, string])[] = [
  ['PAN', 'PAN'], ['AADHAAR', 'Aadhaar (last 4 digits)'], ['BANK_ACCOUNT', 'Savings bank account'], ['DEMAT', 'Demat account ID'],
];

export const FAMILY_OWNER: readonly (readonly [string, string])[] = [
  ['SELF', 'Me'], ['SPOUSE', 'My spouse'], ['DEPENDENT_CHILD', 'My dependent child'], ['DEPENDENT_PARENT', 'My dependent parent'],
];
