import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMoneyToCents, formatMoney, calculateQuote, validatePackage, sanitizeSettings } from '../dist/quote-core.mjs';

test('money parser accepts explicit zero, common decimal inputs and exact cents', () => {
  for (const [value, expected] of [['0', 0], [0, 0], ['0.00', 0], ['12', 1200],
    ['12.3', 1230], ['12.34', 1234], [' .50 ', 50], ['00012.04', 1204], [12.34, 1234]]) {
    assert.equal(parseMoneyToCents(value), expected, String(value));
  }
});

test('money parser rejects ambiguous amounts and never silently rounds input', () => {
  for (const value of ['', ' ', null, undefined, true, {}, [], '-1', '+1', '$12', '1,200',
    '1e2', '1E2', '1.005', '1.', '.', '0x10', 'NaN', Infinity, NaN, '12 34', '１２.３４', '1\n2']) {
    assert.equal(parseMoneyToCents(value), null, String(value));
  }
});

test('money parser enforces integer safety without dropping a cent', () => {
  assert.equal(parseMoneyToCents('90071992547409.91'), Number.MAX_SAFE_INTEGER);
  assert.equal(parseMoneyToCents('90071992547409.92'), null);
  assert.equal(parseMoneyToCents('9007199254740991'), null);
});

test('currency formatting preserves exact cents and identifies invalid values', () => {
  assert.equal(formatMoney(0), '$0.00');
  assert.equal(formatMoney(123456), '$1,234.56');
  assert.equal(formatMoney(-1234), '-$12.34');
  assert.equal(formatMoney(Number.MAX_SAFE_INTEGER), '$90,071,992,547,409.91');
  assert.equal(formatMoney(1.2), '—');
  assert.equal(formatMoney(NaN), '—');
});

test('percentage is markup on carrier cost plus the flat fee', () => {
  assert.deepEqual(calculateQuote(2000, '25', 300), { baseCents: 2000, markupCents: 800, totalCents: 2800 });
  assert.deepEqual(calculateQuote(1234, '12.50', 199), { baseCents: 1234, markupCents: 353, totalCents: 1587 });
  assert.deepEqual(calculateQuote(2000, 0, 0), { baseCents: 2000, markupCents: 0, totalCents: 2000 });
  assert.deepEqual(calculateQuote(0, '0', 200), { baseCents: 0, markupCents: 200, totalCents: 200 });
});

test('percentage rounds only once, to nearest cent with half cents up', () => {
  assert.deepEqual(calculateQuote(1, '50', 0), { baseCents: 1, markupCents: 1, totalCents: 2 });
  assert.equal(calculateQuote(1, '49.99', 0).markupCents, 0);
  assert.equal(calculateQuote(199, '50', 0).markupCents, 100);
  assert.equal(calculateQuote(10001, '.01', 0).markupCents, 1);
  assert.equal(calculateQuote(250000, '0.01', 0).markupCents, 25);
});

test('incomplete, negative or imprecise pricing rules cannot create a quote', () => {
  for (const percent of ['', null, undefined, '-1', '+25', '2.001', '1e2', '1000.01', NaN, Infinity]) {
    assert.equal(calculateQuote(1000, percent, 0), null, String(percent));
  }
  for (const cents of [-1, 1.2, '1000', null, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(calculateQuote(cents, '25', 0), null, String(cents));
    assert.equal(calculateQuote(1000, '25', cents), null, String(cents));
  }
  assert.equal(calculateQuote(1, '1000', 0).totalCents, 11);
});

test('overflow is rejected, while large safe calculations remain exact', () => {
  assert.equal(calculateQuote(Number.MAX_SAFE_INTEGER, '0', 1), null);
  assert.equal(calculateQuote(Number.MAX_SAFE_INTEGER, '0.01', 0), null);
  assert.deepEqual(calculateQuote(Number.MAX_SAFE_INTEGER, '0', 0), {
    baseCents: Number.MAX_SAFE_INTEGER, markupCents: 0, totalCents: Number.MAX_SAFE_INTEGER,
  });
  assert.equal(calculateQuote(4000000000000000, '1.01', 7).totalCents, 4040400000000007);
});

const packageDetails = {
  origin: '95354', destination: '10001', country: 'US',
  weightLb: '2', weightOz: '8', length: '12', width: '8', height: '4',
  shipDate: '2026-10-21', contents: '',
};
const validate = (overrides = {}, today = '2026-10-21') => validatePackage({ ...packageDetails, ...overrides }, today);

test('complete package accepts decimal dimensions, ZIP+4, and either weight field', () => {
  assert.deepEqual(validate(), { valid: true, errors: {} });
  assert.equal(validate({ origin: ' 95354-1234 ', destination: '10001-0001', length: '.5' }).valid, true);
  assert.equal(validate({ weightLb: '', weightOz: '4' }).valid, true);
  assert.equal(validate({ weightLb: '3', weightOz: '' }).valid, true);
  assert.equal(validate({ weightLb: '0', weightOz: '.1' }).valid, true);
  assert.equal(validate({ weightLb: '10000', weightOz: '0', length: '1000' }).valid, true);
});

test('unsupported countries and malformed or missing postal codes are rejected', () => {
  for (const origin of ['9535', '953540', '95354 1234', 95354, '', '<script>']) {
    assert.ok(validate({ origin }).errors.origin, String(origin));
  }
  for (const destination of ['', '1000', '100010', '10001 0001']) {
    assert.ok(validate({ destination }).errors.destination, destination);
  }
  assert.ok(validate({ country: '' }).errors.country);
  assert.ok(validate({ country: 'OTHER' }).errors.country);
  assert.equal(validate({ country: 'CA', destination: 'M5V 3A8' }).valid, true);
  assert.equal(validate({ country: 'GB', destination: 'SW1A 1AA' }).valid, true);
  assert.equal(validate({ country: 'AE', destination: '' }).valid, true);
  assert.equal(validate({ country: 'HK', destination: '' }).valid, true);
  assert.equal(validate({ country: 'NZ', destination: '6011' }).valid, true);
  assert.ok(validate({ country: 'CA', destination: '<img src=x>' }).errors.destination);
});

test('weight rejects zero, invalid ounces and unreasonable totals without assuming carrier limits', () => {
  for (const weightLb of ['-1', 'abc', '1e2', Infinity, {}, '10001']) {
    assert.ok(validate({ weightLb }).errors.weightLb, String(weightLb));
  }
  for (const weightOz of ['16', '17', '-1', 'abc', Infinity, []]) {
    assert.ok(validate({ weightOz }).errors.weightOz, String(weightOz));
  }
  assert.ok(validate({ weightLb: '', weightOz: '' }).errors.weightLb);
  assert.ok(validate({ weightLb: '0', weightOz: '0' }).errors.weightLb);
  assert.ok(validate({ weightLb: '10000', weightOz: '.1' }).errors.weightLb);
  assert.equal(validate({ weightLb: '151', weightOz: '0' }).valid, true);
});

test('all dimensions are required and reject nonfinite, nonpositive or huge measurements', () => {
  for (const field of ['length', 'width', 'height']) {
    for (const value of ['', 0, '-1', '1e3', NaN, Infinity, '1000.01', {}]) {
      assert.ok(validate({ [field]: value }).errors[field], `${field}: ${String(value)}`);
    }
  }
});

test('ship date rejects stale and impossible dates, including invalid leap days', () => {
  assert.ok(validate({ shipDate: '2026-10-20' }).errors.shipDate);
  assert.ok(validate({ shipDate: '2026-02-29' }, '2026-01-01').errors.shipDate);
  assert.ok(validate({ shipDate: '2026-04-31' }).errors.shipDate);
  assert.ok(validate({ shipDate: '10/21/2026' }).errors.shipDate);
  assert.ok(validate({ shipDate: '2026-1-1' }).errors.shipDate);
  assert.ok(validate({ shipDate: '' }).errors.shipDate);
  assert.equal(validate({ shipDate: '2028-02-29' }).valid, true);
  assert.equal(validate({ shipDate: '2026-10-22' }).valid, true);
  assert.ok(validate({}, '2026-10-22').errors.shipDate);
});

test('contents remain optional but have bounded plain text and malformed packages never throw', () => {
  assert.equal(validate({ contents: undefined }).valid, true);
  assert.equal(validate({ contents: 'Books and clothing' }).valid, true);
  assert.ok(validate({ contents: 'a'.repeat(501) }).errors.contents);
  assert.ok(validate({ contents: 'Books\u0000' }).errors.contents);
  assert.ok(validate({ contents: {} }).errors.contents);
  assert.equal(validatePackage(null, '2026-10-21').valid, false);
  assert.equal(validatePackage(undefined, '2026-10-21').valid, false);
});

test('settings use confirmed 20 percent defaults and cannot trust a saved configured flag', () => {
  assert.deepEqual(sanitizeSettings(null), { origin: '', markupPercent: '20', flatFee: '0.00', businessName: '', configured: true });
  assert.equal(sanitizeSettings({ origin: '95354', configured: false }).configured, true);
  assert.equal(sanitizeSettings({ origin: '95354', markupPercent: '25', flatFee: '' }).configured, false);
  assert.equal(sanitizeSettings({ origin: 'bad', markupPercent: '25', flatFee: '1' }).origin, '');
  assert.equal(sanitizeSettings({ origin: '95354', markupPercent: '25.001', flatFee: '1' }).configured, false);
  assert.equal(sanitizeSettings({ origin: '95354', markupPercent: '25', flatFee: '-1' }).configured, false);
  assert.deepEqual(sanitizeSettings({ origin: ' 95354 ', markupPercent: '0', flatFee: '0' }), {
    origin: '95354', markupPercent: '0', flatFee: '0.00', businessName: '', configured: true,
  });
});

test('settings normalize values and only retain the documented preference fields', () => {
  const settings = sanitizeSettings({
    origin: '95354-1234', markupPercent: '12.50', flatFee: '2.5', businessName: '  Example\n Shipping  ',
    password: 'secret', username: 'account', apiKey: 'secret', configured: false,
  });
  assert.deepEqual(settings, {
    origin: '95354-1234', markupPercent: '12.5', flatFee: '2.50', businessName: 'Example Shipping', configured: true,
  });
  assert.equal(sanitizeSettings({ businessName: 'a'.repeat(200) }).businessName.length, 100);
  assert.equal(sanitizeSettings([]).configured, true);
});
