export function normalizeCode(value) {
  return String(value || '').trim().toUpperCase();
}

export function normalizePhone(value) {
  if (!value) return null;
  const digits = String(value).replace(/[^\d+]/g, '');
  if (!digits) return null;
  if (digits.startsWith('+')) return digits;
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return digits;
}

export function priorityRank(priority) {
  switch (String(priority || '').toLowerCase()) {
    case 'high':
      return 3;
    case 'medium':
      return 2;
    case 'low':
    default:
      return 1;
  }
}

export function getLaptopBrandFilterKey(brand) {
  const normalizedBrand = String(brand || '').trim().toLowerCase();
  const knownBrands = ['dell', 'hp', 'lenovo', 'asus', 'acer', 'apple'];
  return (
    knownBrands.find(
      (knownBrand) =>
        normalizedBrand === knownBrand || normalizedBrand.startsWith(`${knownBrand} `)
    ) || 'other'
  );
}

export function getInitials(name) {
  const parts = String(name || 'U')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
