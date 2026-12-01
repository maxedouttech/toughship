// ShipSimple 3.4 Retail Item Photos, Icons & Category Color Picker UI
// Offline-only, zero dependencies, automatic client-side square thumbnail crop & compression.

import {icon} from './counter-icons.mjs';
import {
  RETAIL_VISUAL_COLORS,
  RETAIL_VISUAL_ICONS,
  resolveCategoryVisual,
  resolveItemVisual,
  smartDefaultVisualForName,
  validateVisualPhotoDataUrl,
} from './catalog-visuals-core.mjs';

const make = (tag, text, css) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = String(text);
  if (css) n.className = css;
  return n;
};

let cachedVisuals = {version: 1, items: {}, categories: {}, updatedAt: null};
let pendingLoad = null;

export function getCachedCatalogVisuals() {
  return cachedVisuals;
}

export function setCachedCatalogVisuals(next) {
  if (next && typeof next === 'object') {
    cachedVisuals = {
      version: 1,
      items: next.items && typeof next.items === 'object' ? next.items : {},
      categories: next.categories && typeof next.categories === 'object' ? next.categories : {},
      updatedAt: next.updatedAt ?? null,
    };
  }
  return cachedVisuals;
}

export async function loadCatalogVisuals(api, {force = false} = {}) {
  if (!force && pendingLoad) return pendingLoad;
  const req = (async () => {
    try {
      const data = await api('/api/catalog-visuals', undefined, 'GET');
      return setCachedCatalogVisuals(data);
    } catch {
      return cachedVisuals;
    } finally {
      if (pendingLoad === req) pendingLoad = null;
    }
  })();
  pendingLoad = req;
  return req;
}

/**
 * Renders an item's visual thumbnail (uploaded photo or color-tinted geometric icon)
 * into any target container element (e.g. .register-product-picture or .ri-item-icon).
 */
export function renderItemVisualInto(container, item, visuals = cachedVisuals, {iconSize = 28} = {}) {
  const resolved = resolveItemVisual(item, visuals);
  container.replaceChildren();
  container.dataset.visualKind = resolved.kind;
  container.dataset.visualColor = resolved.color;
  container.dataset.visualSource = resolved.source;

  if (resolved.kind === 'photo' && resolved.photoDataUrl) {
    const img = document.createElement('img');
    img.className = 'cv-thumb-img';
    img.src = resolved.photoDataUrl;
    img.alt = '';
    img.decoding = 'async';
    img.loading = 'lazy';
    container.append(img);
  } else {
    container.append(icon(resolved.icon, iconSize));
  }
  return resolved;
}

/**
 * Renders a category's color-tinted geometric icon badge into a container.
 */
export function renderCategoryVisualInto(container, category, visuals = cachedVisuals, {iconSize = 20} = {}) {
  const resolved = resolveCategoryVisual(category, visuals);
  container.replaceChildren();
  container.dataset.visualColor = resolved.color;
  container.dataset.visualSource = resolved.source;
  container.append(icon(resolved.icon, iconSize));
  return resolved;
}

/**
 * Resizes and center-crops any local image file (JPG/PNG/WebP/GIF/BMP) on an offscreen canvas
 * into a crisp square thumbnail (default 220x220 JPEG) well below server limits.
 */
export async function resizeImageFileToDataUrl(file, {size = 220, quality = 0.84} = {}) {
  if (!file) throw new Error('Choose a photo file first.');
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('That image file is larger than 15 MB. Please choose a smaller photo.');
  }
  const type = String(file.type || '').toLowerCase();
  if (type && !/^image\/(jpeg|jpg|png|webp|gif|bmp)$/i.test(type)) {
    throw new Error('Please choose a standard JPG, PNG, or WebP photo.');
  }

  let bitmap = null;
  let imgEl = null;
  try {
    let srcWidth = 0;
    let srcHeight = 0;
    let drawSource = null;

    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(file);
        srcWidth = bitmap.width;
        srcHeight = bitmap.height;
        drawSource = bitmap;
      } catch {
        bitmap = null;
      }
    }

    if (!drawSource) {
      // Use FileReader data: URL (strictly allowed by CSP img-src 'self' data:; never blob:)
      const rawDataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read the selected image file.'));
        reader.readAsDataURL(file);
      });
      imgEl = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('This file could not be opened as an image.'));
        img.src = rawDataUrl;
      });
      srcWidth = imgEl.naturalWidth || imgEl.width;
      srcHeight = imgEl.naturalHeight || imgEl.height;
      drawSource = imgEl;
    }

    if (!srcWidth || !srcHeight) {
      throw new Error('This image appears to be empty.');
    }

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Browser image processing is unavailable.');

    // Fill warm white background so transparent PNGs stay clean on light & dark tiles
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);

    // Center-crop square
    const side = Math.min(srcWidth, srcHeight);
    const sx = Math.floor((srcWidth - side) / 2);
    const sy = Math.floor((srcHeight - side) / 2);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(drawSource, sx, sy, side, side, 0, 0, size, size);

    // Try high quality JPEG first, step down slightly if ever above byte cap
    let dataUrl = canvas.toDataURL('image/jpeg', quality);
    let check = validateVisualPhotoDataUrl(dataUrl);
    if (!check.ok) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.72);
      check = validateVisualPhotoDataUrl(dataUrl);
    }
    if (!check.ok) {
      throw new Error(check.error || 'Could not shrink this photo cleanly. Try another image.');
    }
    return check.dataUrl;
  } finally {
    try { bitmap?.close?.(); } catch {}
  }
}

/**
 * Interactive Visual Picker widget for a Retail Item (used inside Items & stock editor).
 * Supports:
 * - Uploading & auto-cropping a real product photo
 * - Picking any of 18 built-in pack-and-ship icons + 8 color badges
 * - Resetting to Automatic / Category default
 * - Live Register Tile preview
 */
export function createItemVisualPicker({
  item = {},
  visuals = cachedVisuals,
  getLiveName = () => item.name || 'Retail item',
  getLivePrice = () => '$4.99',
  getLiveCategoryId = () => item.retailCategoryId || null,
  onChange = () => {},
} = {}) {
  const existing = item?.id && visuals?.items?.[item.id.toLowerCase()]
    ? structuredClone(visuals.items[item.id.toLowerCase()])
    : {};

  const draft = {
    icon: existing.icon || null,
    color: existing.color || null,
    photoDataUrl: existing.photoDataUrl || null,
    changed: false,
  };

  const section = make('section', undefined, 'cv-picker-card');
  section.id = 'ri-visual-picker';
  const headingRow = make('div', undefined, 'cv-picker-head');
  const titleWrap = make('div');
  titleWrap.append(
    make('h4', 'Register picture & icon (optional)'),
    make('p', 'Add a product photo or choose a recognizable icon and color so staff can spot this item fast at the register.', 'cv-hint'),
  );
  headingRow.append(titleWrap);
  section.append(headingRow);

  // Live Register Tile Preview + Photo Controls
  const topRow = make('div', undefined, 'cv-top-row');

  const previewWrap = make('div', undefined, 'cv-preview-wrap');
  previewWrap.append(make('span', 'Register tile preview', 'cv-mini-label'));
  const previewTile = make('div', undefined, 'cv-preview-tile');
  const previewPic = make('span', undefined, 'cv-preview-pic register-product-picture');
  const previewCopy = make('span', undefined, 'cv-preview-copy');
  const previewName = make('strong', getLiveName() || 'New item');
  const previewPrice = make('small', getLivePrice() || '$0.00');
  previewCopy.append(previewName, previewPrice);
  previewTile.append(previewPic, previewCopy);
  const previewSource = make('span', '', 'cv-preview-source');
  previewWrap.append(previewTile, previewSource);

  const photoControls = make('div', undefined, 'cv-photo-controls');
  photoControls.append(make('span', 'Product photo', 'cv-mini-label'));
  const photoBtns = make('div', undefined, 'cv-photo-btns');
  const fileLabel = make('label', undefined, 'cv-upload-btn');
  fileLabel.append(icon('upload', 18), make('span', draft.photoDataUrl ? 'Change photo' : 'Add photo'));
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.id = 'ri-item-photo-input';
  fileInput.accept = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';
  fileLabel.append(fileInput);

  const removePhotoBtn = make('button', undefined, 'cv-text-btn');
  removePhotoBtn.type = 'button';
  removePhotoBtn.id = 'ri-item-photo-remove';
  removePhotoBtn.append(icon('trash', 17), make('span', 'Remove photo'));

  const resetBtn = make('button', undefined, 'cv-text-btn');
  resetBtn.type = 'button';
  resetBtn.id = 'ri-item-visual-reset';
  resetBtn.append(icon('refresh', 17), make('span', 'Use automatic icon'));

  photoBtns.append(fileLabel, removePhotoBtn, resetBtn);
  const photoStatus = make('p', 'JPG, PNG, or WebP — automatically cropped to a crisp square thumbnail.', 'cv-hint');
  photoControls.append(photoBtns, photoStatus);

  topRow.append(previewWrap, photoControls);
  section.append(topRow);

  // Color Swatches
  const colorGroup = make('div', undefined, 'cv-control-group');
  colorGroup.append(make('span', 'Tile color (when no photo is set)', 'cv-mini-label'));
  const colorRow = make('div', undefined, 'cv-color-row');
  colorRow.setAttribute('role', 'group');
  colorRow.setAttribute('aria-label', 'Choose tile color');

  const colorButtons = [];
  for (const col of RETAIL_VISUAL_COLORS) {
    const btn = make('button', undefined, 'cv-color-chip');
    btn.type = 'button';
    btn.dataset.colorId = col.id;
    btn.title = col.label;
    btn.setAttribute('aria-label', col.label);
    const dot = make('span', undefined, 'cv-color-dot');
    dot.style.background = col.swatch;
    btn.append(dot, make('span', col.label));
    btn.addEventListener('click', () => {
      draft.color = draft.color === col.id ? null : col.id;
      draft.changed = true;
      sync();
      onChange(draft);
    });
    colorButtons.push(btn);
    colorRow.append(btn);
  }
  colorGroup.append(colorRow);
  section.append(colorGroup);

  // Icon Grid
  const iconGroup = make('div', undefined, 'cv-control-group');
  iconGroup.append(make('span', 'Item icon (optional — overrides category & automatic icon)', 'cv-mini-label'));
  const iconGrid = make('div', undefined, 'cv-icon-grid');
  iconGrid.setAttribute('role', 'group');
  iconGrid.setAttribute('aria-label', 'Choose item icon');

  const iconButtons = [];
  for (const entry of RETAIL_VISUAL_ICONS) {
    const btn = make('button', undefined, 'cv-icon-chip');
    btn.type = 'button';
    btn.dataset.iconId = entry.id;
    btn.title = entry.label;
    btn.append(icon(entry.id, 22), make('span', entry.label));
    btn.addEventListener('click', () => {
      draft.icon = draft.icon === entry.id ? null : entry.id;
      draft.changed = true;
      sync();
      onChange(draft);
    });
    iconButtons.push(btn);
    iconGrid.append(btn);
  }
  iconGroup.append(iconGrid);
  section.append(iconGroup);

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    photoStatus.textContent = 'Preparing square thumbnail…';
    photoStatus.classList.remove('is-error');
    try {
      const dataUrl = await resizeImageFileToDataUrl(file);
      draft.photoDataUrl = dataUrl;
      draft.changed = true;
      photoStatus.textContent = 'Photo ready — click Save item below to keep it.';
      sync();
      onChange(draft);
    } catch (err) {
      photoStatus.textContent = err?.message || 'Could not process that photo.';
      photoStatus.classList.add('is-error');
    } finally {
      fileInput.value = '';
    }
  });

  removePhotoBtn.addEventListener('click', () => {
    draft.photoDataUrl = null;
    draft.changed = true;
    photoStatus.textContent = 'Photo removed — click Save item below to apply.';
    photoStatus.classList.remove('is-error');
    sync();
    onChange(draft);
  });

  resetBtn.addEventListener('click', () => {
    draft.icon = null;
    draft.color = null;
    draft.photoDataUrl = null;
    draft.changed = true;
    photoStatus.textContent = 'Reset to automatic icon — click Save item below to apply.';
    photoStatus.classList.remove('is-error');
    sync();
    onChange(draft);
  });

  function sync() {
    const liveItem = {
      id: item.id || 'preview',
      name: getLiveName() || item.name || 'Retail item',
      category: item.category || 'products',
      retailCategoryId: getLiveCategoryId(),
    };
    const previewVisuals = {
      categories: visuals?.categories || {},
      items: {
        [liveItem.id]: {
          ...(draft.icon ? {icon: draft.icon} : {}),
          ...(draft.color ? {color: draft.color} : {}),
          ...(draft.photoDataUrl ? {photoDataUrl: draft.photoDataUrl} : {}),
        },
      },
    };
    const resolved = renderItemVisualInto(previewPic, liveItem, previewVisuals, {iconSize: 28});
    previewName.textContent = liveItem.name || 'Retail item';
    previewPrice.textContent = getLivePrice() || '$0.00';

    const sourceLabels = {
      'item-photo': 'Using uploaded product photo',
      item: 'Using custom item icon & color',
      category: 'Inherited from store category icon',
      auto: 'Using smart automatic icon',
    };
    previewSource.textContent = sourceLabels[resolved.source] || '';

    fileLabel.querySelector('span').textContent = draft.photoDataUrl ? 'Change photo' : 'Add photo';
    removePhotoBtn.hidden = !draft.photoDataUrl;
    resetBtn.hidden = !draft.photoDataUrl && !draft.icon && !draft.color;

    for (const btn of colorButtons) {
      btn.setAttribute('aria-pressed', String(draft.color === btn.dataset.colorId));
    }
    for (const btn of iconButtons) {
      btn.setAttribute('aria-pressed', String(draft.icon === btn.dataset.iconId));
    }
  }

  sync();

  return {
    element: section,
    refreshPreview: sync,
    hasChanges: () => draft.changed,
    getPayload(itemId) {
      if (!draft.icon && !draft.color && !draft.photoDataUrl) {
        return {itemId, clear: true};
      }
      return {
        itemId,
        icon: draft.icon,
        color: draft.color,
        photoDataUrl: draft.photoDataUrl,
      };
    },
  };
}

/**
 * Compact inline Icon + Color Picker for a Store Category row (in Manage Categories).
 */
export function createCategoryVisualEditor({category, visuals = cachedVisuals, onSave, onCancel} = {}) {
  const existing = category?.id && visuals?.categories?.[category.id.toLowerCase()]
    ? structuredClone(visuals.categories[category.id.toLowerCase()])
    : {};
  const fallback = smartDefaultVisualForName(category?.name || '');

  const draft = {
    icon: existing.icon || null,
    color: existing.color || null,
  };

  const panel = make('div', undefined, 'cv-cat-editor');
  panel.append(
    make('strong', `Icon & color for "${category.name}"`),
    make('p', 'Every item in this category will automatically use this icon and color on the Register unless that item has its own photo or icon.', 'cv-hint'),
  );

  const colorRow = make('div', undefined, 'cv-color-row');
  const colorBtns = [];
  for (const col of RETAIL_VISUAL_COLORS) {
    const btn = make('button', undefined, 'cv-color-chip');
    btn.type = 'button';
    btn.dataset.colorId = col.id;
    const dot = make('span', undefined, 'cv-color-dot');
    dot.style.background = col.swatch;
    btn.append(dot, make('span', col.label));
    btn.addEventListener('click', () => {
      draft.color = draft.color === col.id ? null : col.id;
      sync();
    });
    colorBtns.push(btn);
    colorRow.append(btn);
  }

  const iconGrid = make('div', undefined, 'cv-icon-grid cv-icon-grid-compact');
  const iconBtns = [];
  for (const entry of RETAIL_VISUAL_ICONS) {
    const btn = make('button', undefined, 'cv-icon-chip');
    btn.type = 'button';
    btn.dataset.iconId = entry.id;
    btn.append(icon(entry.id, 20), make('span', entry.label));
    btn.addEventListener('click', () => {
      draft.icon = draft.icon === entry.id ? null : entry.id;
      sync();
    });
    iconBtns.push(btn);
    iconGrid.append(btn);
  }

  const actions = make('div', undefined, 'cv-cat-actions');
  const saveBtn = make('button', undefined, 'ri-button ri-primary');
  saveBtn.type = 'button';
  saveBtn.append(icon('check', 18), make('span', 'Save category icon'));
  saveBtn.addEventListener('click', () => {
    const clear = !draft.icon && !draft.color;
    onSave?.(clear ? {categoryId: category.id, clear: true} : {categoryId: category.id, icon: draft.icon, color: draft.color});
  });

  const resetBtn = make('button', undefined, 'ri-button ri-secondary');
  resetBtn.type = 'button';
  resetBtn.append(icon('refresh', 18), make('span', 'Reset to automatic'));
  resetBtn.addEventListener('click', () => {
    draft.icon = null;
    draft.color = null;
    sync();
  });

  const cancelBtn = make('button', undefined, 'ri-button ri-secondary');
  cancelBtn.type = 'button';
  cancelBtn.append(make('span', 'Cancel'));
  cancelBtn.addEventListener('click', () => onCancel?.());

  actions.append(saveBtn, resetBtn, cancelBtn);
  panel.append(colorRow, iconGrid, actions);

  function sync() {
    const activeIcon = draft.icon || (fallback.icon === 'store' ? 'label' : fallback.icon);
    const activeColor = draft.color || fallback.color;
    for (const b of colorBtns) {
      b.setAttribute('aria-pressed', String(draft.color === b.dataset.colorId));
      b.classList.toggle('is-auto', !draft.color && activeColor === b.dataset.colorId);
    }
    for (const b of iconBtns) {
      b.setAttribute('aria-pressed', String(draft.icon === b.dataset.iconId));
      b.classList.toggle('is-auto', !draft.icon && activeIcon === b.dataset.iconId);
    }
  }
  sync();

  return panel;
}
