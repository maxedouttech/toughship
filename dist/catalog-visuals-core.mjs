// ShipSimple 3.4 Retail Item Photos, Icons & Category Color Badges — Pure Shared Core
// Zero external dependencies; used by both browser UI and Node backend validation.

export const RETAIL_VISUAL_ICONS = Object.freeze([
  Object.freeze({id: 'parcel', label: 'Shipping Box'}),
  Object.freeze({id: 'parcels', label: 'Multi-Box'}),
  Object.freeze({id: 'packing', label: 'Packing Box'}),
  Object.freeze({id: 'tube', label: 'Mailing Tube'}),
  Object.freeze({id: 'envelope', label: 'Envelope / Mailer'}),
  Object.freeze({id: 'pouch', label: 'Padded Pouch'}),
  Object.freeze({id: 'tape', label: 'Packing Tape'}),
  Object.freeze({id: 'cushioning', label: 'Bubble Wrap'}),
  Object.freeze({id: 'stamp', label: 'Stamps / Notary'}),
  Object.freeze({id: 'printer', label: 'Print / Copy'}),
  Object.freeze({id: 'label', label: 'Labels / Tags'}),
  Object.freeze({id: 'document', label: 'Paper / Forms'}),
  Object.freeze({id: 'scale', label: 'Shredding / Weight'}),
  Object.freeze({id: 'ruler', label: 'Office Tools'}),
  Object.freeze({id: 'mailbox', label: 'Mailbox / Keys'}),
  Object.freeze({id: 'card', label: 'Cards / Gifts'}),
  Object.freeze({id: 'tools', label: 'Counter Service'}),
  Object.freeze({id: 'store', label: 'General Retail'}),
]);

export const RETAIL_VISUAL_ICON_SET = Object.freeze(new Set(RETAIL_VISUAL_ICONS.map(entry => entry.id)));

export const RETAIL_VISUAL_COLORS = Object.freeze([
  Object.freeze({id: 'teal', label: 'Teal', swatch: '#0f766e'}),
  Object.freeze({id: 'amber', label: 'Kraft Amber', swatch: '#b45309'}),
  Object.freeze({id: 'blue', label: 'Mailer Blue', swatch: '#1d4ed8'}),
  Object.freeze({id: 'orange', label: 'Tape Orange', swatch: '#c2410c'}),
  Object.freeze({id: 'emerald', label: 'Green', swatch: '#047857'}),
  Object.freeze({id: 'violet', label: 'Purple', swatch: '#6d28d9'}),
  Object.freeze({id: 'rose', label: 'Gift Rose', swatch: '#be123c'}),
  Object.freeze({id: 'slate', label: 'Slate', swatch: '#334155'}),
]);

export const RETAIL_VISUAL_COLOR_SET = Object.freeze(new Set(RETAIL_VISUAL_COLORS.map(entry => entry.id)));

export const MAX_VISUAL_PHOTO_BYTES = 140 * 1024;
export const MAX_VISUAL_PHOTO_DATA_URL_LENGTH = 200 * 1024;

const ALLOWED_DATA_URL_RE = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

export function isValidVisualIcon(value) {
  return typeof value === 'string' && RETAIL_VISUAL_ICON_SET.has(value);
}

export function isValidVisualColor(value) {
  return typeof value === 'string' && RETAIL_VISUAL_COLOR_SET.has(value);
}

/**
 * Validates a raster photo data URL strictly (MIME allowlist + size bound + magic bytes).
 * Never accepts SVG, HTML, external URLs, or scripts.
 */
export function validateVisualPhotoDataUrl(value) {
  if (value === null || value === undefined || value === '') return {ok: true, dataUrl: null, mime: null, bytes: 0};
  if (typeof value !== 'string') return {ok: false, error: 'Photo must be a valid image file (JPG, PNG, or WebP).'};
  const trimmed = value.trim();
  if (trimmed.length > MAX_VISUAL_PHOTO_DATA_URL_LENGTH) {
    return {ok: false, error: 'Photo is too large after resizing. Choose a smaller image.'};
  }
  const match = ALLOWED_DATA_URL_RE.exec(trimmed);
  if (!match) {
    return {ok: false, error: 'Use a standard JPG, PNG, or WebP photo.'};
  }
  const [, mime, b64] = match;
  if (b64.length % 4 !== 0) {
    return {ok: false, error: 'Photo data is incomplete. Please pick the image again.'};
  }
  let bytes;
  try {
    if (typeof Buffer !== 'undefined') {
      bytes = Buffer.from(b64, 'base64');
    } else {
      const bin = atob(b64);
      bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    }
  } catch {
    return {ok: false, error: 'Photo could not be decoded. Try another JPG or PNG image.'};
  }
  if (!bytes || bytes.length < 12 || bytes.length > MAX_VISUAL_PHOTO_BYTES) {
    return {ok: false, error: 'Photo must be a valid image under 140 KB.'};
  }
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPng =
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  const isWebp =
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;

  if ((mime === 'image/jpeg' && !isJpeg) || (mime === 'image/png' && !isPng) || (mime === 'image/webp' && !isWebp)) {
    return {ok: false, error: 'File contents do not match a valid JPG, PNG, or WebP image.'};
  }
  return {ok: true, dataUrl: trimmed, mime, bytes: bytes.length};
}

export function smartDefaultVisualForName(name, category = '') {
  const text = String(name || '').toLowerCase();
  if (/\btape\b|dispenser|adhesive/.test(text)) return {icon: 'tape', color: 'orange'};
  if (/\btube\b|poster/.test(text)) return {icon: 'tube', color: 'amber'};
  if (/bubble|cushion|foam|peanut|wrap|kraft\s*(?:paper|roll)|void/.test(text)) return {icon: 'cushioning', color: 'blue'};
  if (/pouch|poly|bag\b/.test(text)) return {icon: 'pouch', color: 'blue'};
  if (/envelope|mailer|letter|flat/.test(text)) return {icon: 'envelope', color: 'blue'};
  if (/box|carton|cube|corrugated/.test(text)) return {icon: 'parcel', color: 'amber'};
  if (/notary|stamp|postage|forever/.test(text)) return {icon: 'stamp', color: 'violet'};
  if (/print|copy|scan|fax|laminat|bind/.test(text)) return {icon: 'printer', color: 'violet'};
  if (/shred/.test(text)) return {icon: 'scale', color: 'emerald'};
  if (/greeting|gift|birthday|card\b/.test(text)) return {icon: 'card', color: 'rose'};
  if (/mailbox|key\b|pmb/.test(text)) return {icon: 'mailbox', color: 'slate'};
  if (/label|sticker|tag\b/.test(text)) return {icon: 'label', color: 'teal'};
  if (/paper|form|folder|doc/.test(text)) return {icon: 'document', color: 'slate'};
  if (/pen\b|marker|sharpie|scissor|ruler|office/.test(text)) return {icon: 'ruler', color: 'teal'};
  if (category === 'packing') return {icon: 'packing', color: 'amber'};
  if (category === 'services') return {icon: 'tools', color: 'violet'};
  return {icon: 'store', color: 'teal'};
}

export function resolveCategoryVisual(category, visuals = null) {
  const id = category?.id || '';
  const saved = id && visuals?.categories?.[id] ? visuals.categories[id] : null;
  const fallback = smartDefaultVisualForName(category?.name || '');
  return {
    icon: isValidVisualIcon(saved?.icon) ? saved.icon : (fallback.icon === 'store' ? 'label' : fallback.icon),
    color: isValidVisualColor(saved?.color) ? saved.color : fallback.color,
    source: saved && (saved.icon || saved.color) ? 'category' : 'auto',
  };
}

export function resolveItemVisual(item, visuals = null) {
  const itemId = item?.id || '';
  const catId = item?.retailCategoryId || '';
  const itemSaved = itemId && visuals?.items?.[itemId] ? visuals.items[itemId] : null;
  const catSaved = catId && visuals?.categories?.[catId] ? visuals.categories[catId] : null;
  const fallback = smartDefaultVisualForName(item?.name || '', item?.category || '');

  const icon = isValidVisualIcon(itemSaved?.icon)
    ? itemSaved.icon
    : isValidVisualIcon(catSaved?.icon)
      ? catSaved.icon
      : fallback.icon;

  const color = isValidVisualColor(itemSaved?.color)
    ? itemSaved.color
    : isValidVisualColor(catSaved?.color)
      ? catSaved.color
      : fallback.color;

  const photoDataUrl =
    typeof itemSaved?.photoDataUrl === 'string' && ALLOWED_DATA_URL_RE.test(itemSaved.photoDataUrl)
      ? itemSaved.photoDataUrl
      : null;

  const source = photoDataUrl
    ? 'item-photo'
    : itemSaved && (itemSaved.icon || itemSaved.color)
      ? 'item'
      : catSaved && (catSaved.icon || catSaved.color)
        ? 'category'
        : 'auto';

  return {
    kind: photoDataUrl ? 'photo' : 'icon',
    photoDataUrl,
    icon,
    color,
    source,
  };
}
