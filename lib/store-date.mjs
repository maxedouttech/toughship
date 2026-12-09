/** Calendar day at the store. Callers own input validation, defaults and domain errors. */
export function storeDate(instant, timeZone) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(instant);
  return ['year', 'month', 'day'].map(key => parts.find(part => part.type === key).value).join('-');
}
