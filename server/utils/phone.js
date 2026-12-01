function normalizeKenyanPhone(value) {
  if (typeof value !== 'string') return null;
  const phone = value.trim().replace(/[\s()-]/g, '');
  if (/^0[17]\d{8}$/.test(phone)) return `+254${phone.slice(1)}`;
  if (/^254[17]\d{8}$/.test(phone)) return `+${phone}`;
  if (/^\+254[17]\d{8}$/.test(phone)) return phone;
  return null;
}

function phoneVariants(value) {
  const normalized = normalizeKenyanPhone(value);
  if (!normalized) return [];
  const digits = normalized.slice(1);
  return [...new Set([normalized, digits, `0${digits.slice(3)}`])];
}

module.exports = { normalizeKenyanPhone, phoneVariants };
