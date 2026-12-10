import { formatMoney } from './quote-core.mjs';
import { displayServiceName } from './service-label.mjs';

export const el = (tag, text, css) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (css) n.className = css;
  return n;
};
export const action = (label, callback, css = 'secondary-button', accessibleLabel, focusKey) => {
  const n = el('button', label, css);
  n.type = 'button';
  if (accessibleLabel) n.setAttribute('aria-label', accessibleLabel);
  if (focusKey) n.dataset.registerFocus = focusKey;
  n.addEventListener('click', callback);
  return n;
};
export const input = (label, id, { type = 'text', value = '', placeholder = '', max = 150 } = {}) => {
  const wrap = el('label', label),
    field = el('input');
  field.id = id;
  field.type = type;
  field.value = value;
  field.placeholder = placeholder;
  field.maxLength = max;
  field.autocomplete = 'off';
  if (type === 'text') field.inputMode = 'text';
  wrap.append(field);
  return { wrap, field };
};

export function surface(title) {
  const box = el('section', undefined, 'register-surface');
  if (title) box.append(el('h3', title));
  return box;
}

export function empty(text) {
  return el('p', text, 'register-empty');
}

export const money = value => formatMoney(Number.isSafeInteger(value) ? value : 0);

export function itemName(line) {
  if (line.kind !== 'shipping') return line.name;
  const original = /^(FEDEX|UPS|DHL|USPS)\s+(.+)$/i.exec(String(line.name || '')),
    carrier =
      { fedex: 'FedEx', ups: 'UPS', dhl: 'DHL', usps: 'USPS' }[
        line.shipping?.carrier || original?.[1].toLowerCase()
      ] || '',
    service = displayServiceName(line.shipping?.serviceName || original?.[2] || line.name);
  return (
    (carrier && !service.toLowerCase().startsWith(carrier.toLowerCase()) ? carrier + ' ' : '') +
    service +
    (line.shipping?.manual ? ' · carrier website' : '')
  );
}
