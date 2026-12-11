import { parsePhoneNumberFromString } from 'libphonenumber-js';

export function normalizePhone(
  value?: string | null,
  region: 'NG' = 'NG',
): string | null {
  const p = value ? parsePhoneNumberFromString(value, region) : undefined;
  return p?.isValid() ? p.number : null;
}
