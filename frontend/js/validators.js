/**
 * Field validators for the CRUD forms (frontend).
 *
 * These mirror the backend rules in src/utils.js so the UI can show inline
 * errors while typing and block submit until everything is valid.
 */

/** True when the value matches the email regex used by the API. */
export const isEmail = (s) => typeof s === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

/** Sanitize a name input: keep only English letters, spaces, apostrophes and hyphens. */
export const sanitizeName = (v) => String(v ?? '').replace(/[^A-Za-z\s'-]/g, '');

/** Name: letters with spaces/apostrophes/hyphens between words (spec regex). */
export const vName = (v) => {
  if (!v || !/^[A-Za-z]+(?:[ '-][A-Za-z]+)*$/.test(v)) return 'Name must contain letters only.';
  return null;
};

/** Mobile: exactly 10 digits, first digit 6-9 (numbers only). */
export const vMobile = (v) => {
  if (!v || !/^[6-9]\d{9}$/.test(v)) return 'Enter a valid 10-digit mobile number.';
  return null;
};

/** Email: optional. When present it must be a valid address. */
export const vEmail = (v) => {
  if (!v || isEmail(v)) return null;
  return 'Enter a valid email address.';
};

/** Address / city: letters, numbers, spaces, commas, hyphens, periods, slashes, #; must contain a letter. */
export const vAddress = (v) => {
  if (!v || !/^[A-Za-z0-9 ,\-./#]+$/.test(v) || !/[A-Za-z]/.test(v)) return 'Enter a valid address containing letters.';
  return null;
};
