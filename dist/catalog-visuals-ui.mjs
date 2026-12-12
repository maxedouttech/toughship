// ToughShip 3.4 Retail Item Photos, Icons & Category Color Picker UI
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
    pendingLoad = null;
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
  if (!force && pendingLoad) return pendingLoad.promise;
  const load = {};
  pendingLoad = load;
  load.promise = (async () => {
    try {
      const data = await api('/api/catalog-visuals', undefined, 'GET');
      // A newer refresh or a completed save supersedes this snapshot.
      return pendingLoad === load ? setCachedCatalogVisuals(data) : cachedVisuals;
    } catch {
      return cachedVisuals;
    } finally {
      if (pendingLoad === load) pendingLoad = null;
    }
  })();
  return load.promise;
}

function visualChoices(kind, draft, label, onChange, compact = false) {
  const color = kind === 'color';
  const row = make('div', undefined, color ? 'cv-color-row' : 'cv-icon-grid');
  if (!color && compact) row.classList.add('cv-icon-grid-compact');
  row.setAttribute('role', 'toolbar');
  row.setAttribute('aria-label', label);
  const choices = color ? RETAIL_VISUAL_COLORS : RETAIL_VISUAL_ICONS;
  const buttons = choices.map(entry => {
    const btn = make('button', undefined, color ? 'cv-color-chip' : 'cv-icon-chip');
    btn.type = 'button';
    btn.dataset[kind + 'Id'] = entry.id;
    btn.title = entry.label;
    if (color) {
      const dot = make('span', undefined, 'cv-color-dot');
      dot.style.background = entry.swatch;
      btn.append(dot);
    } else {
      btn.append(icon(entry.id, compact ? 20 : 22));
    }
    btn.append(make('span', entry.label));
    btn.addEventListener('click', () => {
      draft[kind] = draft[kind] === entry.id ? null : entry.id;
      onChange();
    });
    row.append(btn);
    return btn;
  });

  function tabStop(target) {
    for (const btn of buttons) btn.tabIndex = btn === target ? 0 : -1;
  }
  row.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const index = buttons.indexOf(event.target);
    if (index < 0) return;
    const count = buttons.length;
    const next = {
      ArrowLeft: (index + count - 1) % count,
      ArrowRight: (index + 1) % count,
      Home: 0,
      End: count - 1,
    }[event.key];
    if (!Number.isInteger(next)) return;
    event.preventDefault();
    tabStop(buttons[next]);
    buttons[next].focus();
  });

  function sync(fallback) {
    let active;
    for (const btn of buttons) {
      const id = btn.dataset[kind + 'Id'];
      const auto = !draft[kind] && fallback === id;
      btn.setAttribute('aria-pressed', String(draft[kind] === id));
      btn.classList.toggle('is-auto', auto);
      btn.setAttribute('aria-label', btn.title + (auto ? ' (automatic)' : ''));
      if (draft[kind] === id || auto) active = btn;
    }
    tabStop(row.contains(document.activeElement) ? document.activeElement : active || buttons[0]);
  }
  return {row, sync};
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
  };
  const original = {...draft};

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

  const cancelPhoto = make('button', 'Cancel photo change', 'cv-text-btn');
  cancelPhoto.type = 'button';
  cancelPhoto.hidden = true;
  photoBtns.append(fileLabel, cancelPhoto, removePhotoBtn, resetBtn);
  const photoStatus = make('p', 'JPG, PNG or WebP. Photos are cropped to a square.', 'cv-hint');
  photoStatus.id = 'ri-item-photo-status';
  photoStatus.setAttribute('role', 'status');
  fileInput.setAttribute('aria-describedby', photoStatus.id);
  photoControls.append(photoBtns, photoStatus);

  topRow.append(previewWrap, photoControls);
  section.append(topRow);

  const colors = visualChoices('color', draft, 'Choose tile color', choiceChanged);
  const icons = visualChoices('icon', draft, 'Choose item icon', choiceChanged);
  for (const [choices, label] of [[colors, 'Tile color'], [icons, 'Item icon']]) {
    const group = make('div', undefined, 'cv-control-group');
    group.append(make('span', label, 'cv-mini-label'), choices.row);
    section.append(group);
  }
  section.append(make('p', 'Use Left and Right to browse, then Space to select or clear a choice. A photo takes priority over the icon and color.', 'cv-hint'));

  function changed() {
    sync();
    onChange(draft);
  }

  function choiceChanged() {
    if (cancelPhoto.hidden && !photoStatus.classList.contains('is-error')) {
      photoStatus.textContent = draft.photoDataUrl
        ? 'Remove the photo to see the icon and color.'
        : 'The preview shows how the item will appear at the register.';
    }
    changed();
  }

  let photoVersion = 0;
  function photoProgress(pending, text, error = false) {
    fileInput.setCustomValidity(pending ? 'Wait for the photo or cancel the change before saving.' : '');
    fileInput.setAttribute('aria-busy', String(pending));
    if (!pending && document.activeElement === cancelPhoto) fileInput.focus();
    cancelPhoto.hidden = !pending;
    photoStatus.textContent = text;
    photoStatus.classList.toggle('is-error', error);
  }

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    fileInput.value = '';
    const version = ++photoVersion;
    photoProgress(true, 'Preparing the photo. Wait or cancel the change before saving.');
    try {
      const dataUrl = await resizeImageFileToDataUrl(file);
      if (version !== photoVersion || !section.isConnected) return;
      draft.photoDataUrl = dataUrl;
      photoProgress(false, 'Photo ready. Save the item to keep it.');
      changed();
    } catch (err) {
      if (version !== photoVersion || !section.isConnected) return;
      photoProgress(false, err?.message || 'Could not process that photo.', true);
    }
  });

  cancelPhoto.addEventListener('click', () => {
    photoVersion++;
    photoProgress(false, 'Photo change cancelled. The preview is unchanged.');
  });

  removePhotoBtn.addEventListener('click', () => {
    photoVersion++;
    fileInput.focus();
    draft.photoDataUrl = null;
    photoProgress(false, 'Photo removed. Save the item to apply.');
    changed();
  });

  resetBtn.addEventListener('click', () => {
    photoVersion++;
    fileInput.focus();
    draft.icon = null;
    draft.color = null;
    draft.photoDataUrl = null;
    photoProgress(false, 'Automatic defaults restored. Save the item to apply.');
    changed();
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
      item: draft.icon && draft.color ? 'Using custom icon and color' : draft.icon ? 'Using custom icon' : 'Using custom color',
      category: 'Inherited from store category icon',
      auto: 'Using smart automatic icon',
    };
    previewSource.textContent = sourceLabels[resolved.source] || '';

    fileLabel.querySelector('span').textContent = draft.photoDataUrl ? 'Change photo' : 'Add photo';
    removePhotoBtn.hidden = !draft.photoDataUrl;
    resetBtn.hidden = !draft.photoDataUrl && !draft.icon && !draft.color;

    colors.sync();
    icons.sync();
  }

  sync();

  return {
    element: section,
    refreshPreview: sync,
    hasChanges: () => Object.keys(original).some(key => original[key] !== draft[key]),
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

  const colors = visualChoices('color', draft, 'Choose category color', sync, true);
  const icons = visualChoices('icon', draft, 'Choose category icon', sync, true);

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
  panel.append(colors.row, icons.row, actions);

  function sync() {
    colors.sync(fallback.color);
    icons.sync(fallback.icon === 'store' ? 'label' : fallback.icon);
  }
  sync();

  return panel;
}
