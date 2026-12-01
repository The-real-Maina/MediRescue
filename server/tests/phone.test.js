const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeKenyanPhone, phoneVariants } = require('../utils/phone');

test('normalizes Kenyan mobile numbers to E.164', () => {
  assert.equal(normalizeKenyanPhone('0712 345 678'), '+254712345678');
  assert.equal(normalizeKenyanPhone('254112345678'), '+254112345678');
  assert.equal(normalizeKenyanPhone('+254712345678'), '+254712345678');
});

test('rejects invalid Kenyan numbers and finds legacy stored variants', () => {
  assert.equal(normalizeKenyanPhone('07123'), null);
  assert.deepEqual(phoneVariants('0712345678'), [
    '+254712345678',
    '254712345678',
    '0712345678',
  ]);
  assert.deepEqual(phoneVariants('not-a-phone'), []);
});
