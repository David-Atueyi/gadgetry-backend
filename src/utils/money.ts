/** All monetary amounts in the system are stored as integer kobo (NGN * 100). */
export type Kobo = number;

export function toKobo(amountNgn: number | string): Kobo {
  const n = typeof amountNgn === 'string' ? Number(amountNgn) : amountNgn;
  if (!Number.isFinite(n)) throw new Error(`Invalid money amount: ${amountNgn}`);
  return Math.round(n * 100);
}

export function fromKobo(kobo: Kobo): number {
  return Math.round(kobo) / 100;
}

export function formatNgn(kobo: Kobo): string {
  return `NGN ${(fromKobo(kobo)).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function koboToBachsAmount(kobo: Kobo): string {
  // Bachs API expects decimal string at currency precision, e.g. "29.00".
  return (kobo / 100).toFixed(2);
}

export function bachsAmountToKobo(amount: string | number): Kobo {
  return toKobo(amount);
}

export function percentOfKobo(amountKobo: Kobo, percent: number): Kobo {
  return Math.round((amountKobo * percent) / 100);
}
