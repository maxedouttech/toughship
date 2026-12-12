import { action, el, empty, input, money, surface } from './register-controls-ui.mjs';
import { registerOnlyCopy } from './record-scope-copy.mjs';
import { resolveCatalogIdentifier } from './catalog-identifiers-core.mjs';
import { icon } from './counter-icons.mjs';
import {
  getCachedCatalogVisuals,
  renderItemVisualInto,
  renderCategoryVisualInto,
} from './catalog-visuals-ui.mjs';
import {
  REGISTER_FAVORITES_LIMIT,
  registerFavoritesKey,
  readRegisterFavorites,
  saveRegisterFavorites,
  favoriteCatalogItems,
  toggleRegisterFavorite,
} from './register-favorites-core.mjs';

const PAGE_SIZE = 36;

// Match alternate barcodes once per search instead of scanning the entire list for each product.
export function filterSaleProducts(items, { category, text, codes = [] }) {
  const barcodeMatches = new Set();
  if (text) {
    for (const row of codes) {
      if (row.code.toLowerCase().includes(text)) barcodeMatches.add(row.itemId);
    }
  }
  return items.filter(item => {
    const itemCategory = item.retailCategoryId || 'uncategorized';
    if (category && category !== itemCategory) return false;
    return (
      !text ||
      item.name.toLowerCase().includes(text) ||
      String(item.barcode || '').toLowerCase().includes(text) ||
      barcodeMatches.has(item.id)
    );
  });
}

// Catalog refreshes may replace the register state without rebuilding the open sale.
// Read the current catalog at interaction time and keep station favorites separate.
export function createSaleProducts({ getRegister, getCartId, addItem, acceptBarcode, isVisible }) {
  let productCategory = '';
  let refreshProducts;
  let productBrowse = { key: '', limit: PAGE_SIZE, scroll: 0, columnScroll: 0 };
  const favoritePreferences = new Map();

  function stationFavorites() {
    const stationId = getRegister()?.station?.id,
      key = registerFavoritesKey(stationId) || 'current-window';
    if (!favoritePreferences.has(key)) {
      let storage;
      try {
        storage = localStorage;
      } catch {}
      const itemIds = readRegisterFavorites(storage, stationId);
      favoritePreferences.set(key, {
        stationId,
        itemIds,
        view: itemIds.length ? 'favorites' : 'all',
        saved: true,
      });
    }
    return favoritePreferences.get(key);
  }
  function keepStationFavorites(preferences, itemIds) {
    preferences.itemIds = itemIds;
    let storage;
    try {
      storage = localStorage;
    } catch {}
    preferences.saved = saveRegisterFavorites(storage, preferences.stationId, itemIds);
  }

  function resetCategory() {
    const favorites = stationFavorites();
    favorites.view = favoriteCatalogItems(getRegister()?.catalog?.items, favorites.itemIds).length
      ? 'favorites'
      : 'all';
    productCategory = '';
  }

  function append(left, { returnFees, scanQueuePanel }) {
    const products = surface('Add items'),
      scan = el('form', undefined, 'register-barcode'),
      search = input('Scan a barcode or find an item', 'register-search', {
        placeholder: 'Barcode or item name',
      }),
      find = el('button', 'Find item', 'secondary-button');
    products.classList.add('register-add-items');
    products.querySelector('h3').prepend(icon('barcode', 25));
    find.type = 'submit';
    scan.append(search.wrap, find);
    const searchHint = el(
      'p',
      returnFees
        ? 'Scan or choose retail items here. They’ll go on the same receipt as the return fees.'
        : 'Scan to add an item. If you type a name, choose the item below.',
      'register-search-hint'
    );
    searchHint.id = 'register-search-hint';
    search.field.setAttribute('aria-describedby', searchHint.id);
    find.title = 'Search by item name, or add a matching barcode.';
    products.append(scan, searchHint, scanQueuePanel());
    const tiles = el('div', undefined, 'register-products'),
      categoryNav = el('div', undefined, 'register-category-shortcuts'),
      categoryLabel = el('label', 'More categories', 'register-category-filter'),
      categorySelect = el('select'),
      productResults = el('p', undefined, 'register-product-results'),
      favoriteHelp = el('p', undefined, 'register-favorites-help'),
      clearSearch = action(
        'Clear search',
        () => {
          search.field.value = '';
          search.field.dispatchEvent(new Event('input', { bubbles: true }));
          search.field.focus();
        },
        'text-button register-clear-search'
      ),
      favorites = stationFavorites();
    let choosingFavorites = false;
    categoryNav.setAttribute('role', 'group');
    categoryNav.setAttribute('aria-label', 'Browse items and favorites');
    productResults.setAttribute('role', 'status');
    favoriteHelp.setAttribute('role', 'status');
    favoriteHelp.hidden = true;
    clearSearch.hidden = true;
    categorySelect.id = 'register-product-category';
    categoryLabel.append(categorySelect);
    const searchTools = el('div', undefined, 'register-search-tools');
    searchTools.append(productResults, clearSearch);
    products.append(categoryNav, categoryLabel, favoriteHelp, searchTools, tiles);
    let catalog = [];
    categorySelect.addEventListener('change', () => {
      favorites.view = 'all';
      productCategory = categorySelect.value;
      showCategories();
      showProducts(search.field.value);
    });
    function showCategories() {
      categoryNav.replaceChildren();
      const options = [...categorySelect.options].filter(option => option.value !== 'uncategorized');
      if (categorySelect.querySelector('option[value=uncategorized]'))
        options.push(categorySelect.querySelector('option[value=uncategorized]'));
      categoryNav.hidden = !catalog.length;
      if (favoriteCatalogItems(catalog, favorites.itemIds).length && !choosingFavorites) {
        const choice = action(
          'Favorites',
          () => {
            favorites.view = 'favorites';
            productCategory = '';
            categorySelect.value = '';
            search.field.value = '';
            showCategories();
            showProducts();
            categoryNav.querySelector('#register-favorites-view')?.focus({ preventScroll: true });
          },
          'register-category-choice register-favorites-view'
        );
        choice.id = 'register-favorites-view';
        choice.prepend(el('span', '★', 'register-favorite-star'));
        choice.querySelector('span').setAttribute('aria-hidden', 'true');
        choice.setAttribute(
          'aria-pressed',
          String(favorites.view === 'favorites' && !productCategory && !search.field.value.trim())
        );
        categoryNav.append(choice);
      }
      for (const option of options.slice(0, 7)) {
        const choice = action(
          option.label,
          () => {
            favorites.view = 'all';
            productCategory = option.value;
            categorySelect.value = option.value;
            showCategories();
            showProducts(search.field.value);
            [...categoryNav.querySelectorAll('.register-category-choice')]
              .find(button => button.getAttribute('aria-pressed') === 'true')
              ?.focus({ preventScroll: true });
          },
          'register-category-choice'
        );
        choice.dataset.categoryValue = option.value;
        if (option.value && option.value !== 'uncategorized') {
          const catObj = (getRegister().catalog?.retailCategories || []).find(group => group.id === option.value);
          if (catObj) {
            const badge = el('span', undefined, 'cv-cat-pill-icon');
            badge.setAttribute('aria-hidden', 'true');
            renderCategoryVisualInto(badge, catObj, getCachedCatalogVisuals(), { iconSize: 15 });
            choice.prepend(badge);
          }
        }
        choice.setAttribute(
          'aria-pressed',
          String(
            productCategory === option.value &&
              (favorites.view !== 'favorites' || choosingFavorites || !!search.field.value.trim())
          )
        );
        categoryNav.append(choice);
      }
      if (catalog.length) {
        const edit = action(
          choosingFavorites
            ? 'Done choosing'
            : favorites.itemIds.length
              ? 'Edit favorites'
              : 'Choose favorites',
          () => {
            choosingFavorites = !choosingFavorites;
            favorites.view = choosingFavorites
              ? 'all'
              : favoriteCatalogItems(catalog, favorites.itemIds).length
                ? 'favorites'
                : 'all';
            productCategory = '';
            categorySelect.value = '';
            search.field.value = '';
            showCategories();
            showProducts();
            categoryNav.querySelector('#register-edit-favorites')?.focus({ preventScroll: true });
          },
          'secondary-button register-favorites-edit'
        );
        edit.id = 'register-edit-favorites';
        edit.setAttribute('aria-pressed', String(choosingFavorites));
        categoryNav.append(edit);
      }
    }
    function updateProducts() {
      const focused = document.activeElement;
      const restoreButton = products.contains(focused) && focused.tagName === 'BUTTON';
      catalog = (getRegister().catalog?.items || []).filter(item => item.active !== false);
      const activePins = favoriteCatalogItems(catalog, favorites.itemIds).map(item => item.id.toLowerCase());
      if (
        Array.isArray(getRegister().catalog?.items) &&
        JSON.stringify(activePins) !== JSON.stringify(favorites.itemIds)
      )
        keepStationFavorites(favorites, activePins);
      if (!activePins.length && favorites.view === 'favorites') favorites.view = 'all';
      const groups = (getRegister().catalog?.retailCategories || []).filter(group =>
        catalog.some(item => item.retailCategoryId === group.id)
      );
      categorySelect.replaceChildren(new Option('All items', ''));
      for (const group of groups) categorySelect.append(new Option(group.name, group.id));
      if (catalog.some(item => !item.retailCategoryId))
        categorySelect.append(new Option('Uncategorized', 'uncategorized'));
      // The last uncategorized item can be assigned to a group at another station.
      if (![...categorySelect.options].some(option => option.value === productCategory)) productCategory = '';
      categorySelect.value = productCategory;
      categoryLabel.hidden = categorySelect.options.length <= 7;
      showCategories();
      showProducts(search.field.value);
      // A shared catalog or artwork update replaces the buttons under the clerk's cursor.
      if (focused === categorySelect && categoryLabel.hidden) {
        // A smaller catalog moves every remaining category onto the shortcut row.
        const activeChoice = categoryNav.querySelector('.register-category-choice[aria-pressed="true"]');
        (categoryNav.hidden || !activeChoice ? search.field : activeChoice).focus();
      } else if (restoreButton && document.activeElement !== focused) {
        const { itemId, categoryValue } = focused.dataset;
        const target = [...products.querySelectorAll('button')].find(button =>
          itemId ? button.dataset.itemId === itemId :
          categoryValue !== undefined ? button.dataset.categoryValue === categoryValue :
          focused.id && button.id === focused.id
        );
        (target || search.field).focus();
      }
    }
    refreshProducts = updateProducts;
    let browseKey = '';
    const moreItems = action(
      'Show more items',
      () => {
        const firstNew = productBrowse.limit;
        productBrowse.limit += PAGE_SIZE;
        showProducts(search.field.value);
        tiles.querySelectorAll('[data-item-id]')[firstNew]?.focus();
      },
      'secondary-button register-more-items'
    );
    moreItems.id = 'register-show-more-items';
    tiles.addEventListener(
      'scroll',
      () => {
        if (tiles.isConnected && productBrowse.key === browseKey) productBrowse.scroll = tiles.scrollTop;
      },
      { passive: true }
    );
    left.addEventListener(
      'scroll',
      () => {
        if (left.isConnected && productBrowse.key === browseKey) productBrowse.columnScroll = left.scrollTop;
      },
      { passive: true }
    );
    function chooseFavorite(item) {
      const next = toggleRegisterFavorite(catalog, favorites.itemIds, item.id);
      if (next.full) {
        favoriteHelp.hidden = false;
        favoriteHelp.textContent =
          'Choose up to ' +
          REGISTER_FAVORITES_LIMIT +
          ' favorites. Remove a star before adding another.';
        return;
      }
      if (!next.changed) return;
      keepStationFavorites(favorites, next.itemIds);
      showCategories();
      showProducts(search.field.value);
      [...tiles.querySelectorAll('[data-favorite-id]')]
        .find(button => button.dataset.favoriteId === item.id)
        ?.focus({ preventScroll: true });
    }

    function productButton(item) {
      const chosen = favorites.itemIds.includes(item.id.toLowerCase()),
        add = action(
          '',
          choosingFavorites ? () => chooseFavorite(item) : () => addItem(item.id),
          'register-product' + (choosingFavorites ? ' register-favorite-choice' : '')
        ),
        picture = el('span', undefined, 'register-product-picture'),
        copy = el('span', undefined, 'register-product-copy');
      if (choosingFavorites) {
        const star = el('span', chosen ? '★' : '☆', 'register-favorite-star');
        star.setAttribute('aria-hidden', 'true');
        picture.append(star);
        add.dataset.favoriteId = item.id;
        add.setAttribute('aria-pressed', String(chosen));
        add.setAttribute(
          'aria-label',
          (chosen ? 'Remove ' : 'Add ') + item.name + (chosen ? ' from favorites' : ' to favorites')
        );
        copy.append(
          el('strong', item.name),
          el('small', chosen ? 'Saved favorite' : 'Choose as favorite', 'register-favorite-choice-label')
        );
      } else {
        renderItemVisualInto(picture, item, getCachedCatalogVisuals(), { iconSize: 28 });
        copy.append(el('strong', item.name), el('small', money(item.unitPriceCents)));
      }
      picture.setAttribute('aria-hidden', 'true');
      add.dataset.registerFocus = 'item:' + item.id;
      add.dataset.itemId = item.id;
      if (!choosingFavorites) add.title = 'Add ' + item.name + ' · ' + money(item.unitPriceCents);
      add.append(picture, copy);
      return add;
    }

    function showProducts(query = '') {
      const text = query.trim().toLowerCase(),
        favoritesOnly = favorites.view === 'favorites' && !text && !productCategory && !choosingFavorites,
        key = JSON.stringify([getCartId(), productCategory, text, favoritesOnly, choosingFavorites]);
      if (productBrowse.key !== key) productBrowse = { key, limit: PAGE_SIZE, scroll: 0, columnScroll: 0 };
      browseKey = key;
      const scroll = productBrowse.scroll;
      tiles.replaceChildren();
      const candidates = favoritesOnly ? favoriteCatalogItems(catalog, favorites.itemIds) : catalog;
      const matching = filterSaleProducts(candidates, {
        category: productCategory,
        text,
        codes: getRegister().catalog?.identifierLookup?.codes || [],
      });
      const visible = Math.min(productBrowse.limit, matching.length);
      for (const item of matching.slice(0, visible)) tiles.append(productButton(item));
      if (!matching.length)
        tiles.append(
          empty(
            catalog.length
              ? 'No matching item. Check the barcode or item name.'
              : 'No products yet. The owner can add items in Items & stock.'
          )
        );
      if (visible < matching.length) {
        moreItems.textContent = 'Show ' + Math.min(PAGE_SIZE, matching.length - visible) + ' more items';
        tiles.append(moreItems);
      }
      clearSearch.hidden = !text;
      favoriteHelp.hidden = !choosingFavorites && favorites.saved;
      favoriteHelp.textContent =
        (choosingFavorites
          ? 'Choose a star for items you sell often, then choose Done choosing. This does not add items to the sale. ' +
            registerOnlyCopy('Your Favorites list')
          : '') +
        (!favorites.saved
          ? ' Favorites are kept in this window, but this browser could not save them for next time.'
          : '');
      productResults.textContent = choosingFavorites
        ? favorites.itemIds.length + ' of ' + REGISTER_FAVORITES_LIMIT + ' favorites chosen'
        : visible < matching.length
          ? 'Showing ' + visible + ' of ' + matching.length + ' items. Scroll down for more.'
          : text
            ? matching.length + ' matching item' + (matching.length === 1 ? '' : 's')
            : favoritesOnly
              ? matching.length + ' favorite' + (matching.length === 1 ? '' : 's') + ' on this register'
              : matching.length > PAGE_SIZE
                ? matching.length + ' items'
                : '';
      tiles.scrollTop = scroll;
    }

    function submitSearch() {
      const query = search.field.value.trim(),
        exact = resolveCatalogIdentifier(getRegister().catalog, query).status === 'matched';
      if (!choosingFavorites && (exact || /^[0-9]{6,}$/.test(query))) {
        if (acceptBarcode(query)) {
          search.field.value = '';
          search.field.dispatchEvent(new Event('input', { bubbles: true }));
          search.field.focus();
        }
      } else {
        showCategories();
        showProducts(query);
      }
    }
    scan.addEventListener('submit', event => {
      event.preventDefault();
      submitSearch();
    });
    search.field.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault();
        submitSearch();
      }
    });
    search.field.addEventListener('input', () => {
      showCategories();
      showProducts(search.field.value);
    });
    updateProducts();
    left.append(products);

    return () => {
      const browseSnapshot = {
        key: productBrowse.key,
        scroll: productBrowse.scroll,
        columnScroll: productBrowse.columnScroll || 0,
      };
      queueMicrotask(() => {
        if (isVisible(tiles) && productBrowse.key === browseSnapshot.key) {
          tiles.scrollTop = browseSnapshot.scroll;
          left.scrollTop = browseSnapshot.columnScroll;
        }
      });
    };
  }

  return { append, resetCategory, refresh: () => refreshProducts?.() };
}
