/**
 * shipbubble.md §4: requests after 6PM GMT+1 are scheduled for the following day.
 */
export function nextPickupDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const hour = get('hour');
  const date = new Date(
    Date.UTC(get('year'), get('month') - 1, get('day') + (hour >= 18 ? 1 : 0)),
  );
  return date.toISOString().slice(0, 10);
}
