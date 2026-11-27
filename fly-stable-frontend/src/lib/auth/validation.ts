/**
 * Client-side checks that mirror the backend's request models (app/schemas/auth.py), so people see
 * a clear message before a request is sent. The backend validates everything again.
 */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const isEmail = (value: string): boolean => EMAIL.test(value.trim());

/** 6-digit verification code (OTPVerifyRequest.code). */
export const isOtp = (value: string): boolean => /^[0-9]{6}$/.test(value.trim());

/** Signup name: 2–100 characters including a letter (SignupRequest.name). */
export const isName = (value: string): boolean => {
  const name = value.trim();
  return name.length >= 2 && name.length <= 100 && /\p{L}/u.test(name);
};

/** Password length accepted by sign-up and reset (8–128). */
export const isPassword = (value: string): boolean => value.length >= 8 && value.length <= 128;

/**
 * Indian mobile number as the 10 digits the backend stores (it matches phone numbers exactly).
 * Accepts spaces, dashes, brackets and a +91 / 91 / 0 prefix. Null if it is not 10 digits.
 */
export function normalizePhone(value: string): string | null {
  let digits = value.replace(/[\s\-().]/g, '');
  if (digits.startsWith('+91')) digits = digits.slice(3);
  else if (/^91[0-9]{10}$/.test(digits)) digits = digits.slice(2);
  else if (/^0[0-9]{10}$/.test(digits)) digits = digits.slice(1);
  return /^[0-9]{10}$/.test(digits) ? digits : null;
}

/** Email (lower-cased) or mobile number for login and password reset; null if neither. */
export function normalizeIdentifier(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.includes('@')) return isEmail(trimmed) ? trimmed.toLowerCase() : null;
  return normalizePhone(trimmed);
}
