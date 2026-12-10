import { RegisterError } from './register-error.mjs';

export const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export const object = v => !!v && typeof v === 'object' && !Array.isArray(v);

export const fail = (code, message, status) => {
  throw new RegisterError(code, message, status);
};

export const text = (v, label, max = 100, required = false) => {
  if (v === undefined || v === null) v = '';
  if (
    typeof v !== 'string' ||
    v.length > max ||
    /[\u0000-\u001f\u007f-\u009f<>]/.test(v) ||
    (required && !v.trim())
  )
    fail('REGISTER_INVALID', `Enter ${label} using plain text.`);
  return v.trim().normalize('NFC');
};

export const uuid = (v, label = 'request ID') => {
  if (typeof v !== 'string' || !UUID.test(v)) fail('REGISTER_INVALID', `Use a valid ${label}.`);
  return v.toLowerCase();
};

export const money = (v, label, max = 100000000) => {
  if (!Number.isSafeInteger(v) || v < 0 || v > max)
    fail('REGISTER_INVALID_AMOUNT', `Enter a valid ${label}.`);
  return v;
};

export const quantity = (v, zero = false) => {
  if (!Number.isSafeInteger(v) || v < (zero ? 0 : 1) || v > 1000000)
    fail('REGISTER_INVALID_QUANTITY', 'Use a whole item quantity from 1 to 1,000,000.');
  return v;
};

export const add = (a, b) => money(a + b, 'total', 1000000000);

export const mul = (a, b) => money(a * b, 'line total', 1000000000);
