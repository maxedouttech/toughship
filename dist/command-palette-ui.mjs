import {icon} from './counter-icons.mjs';
import {staffNavigationAllows} from './staff-policy-core.mjs';

// The dock and Quick Jump display the same shortcuts that the keyboard handler uses.
export const counterShortcuts = Object.freeze({
  ship: 'Alt+1', hub: 'Alt+2', register: 'Alt+3', dropoff: 'Alt+4',
  claims: 'Alt+5', analytics: 'Alt+6', 'z-report': 'Alt+7', 'box-fitter': 'Alt+B'
});

const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = String(text);
  if (cls) n.className = cls;
  return n;
};

let instance;
export const openCommandPalette = () => instance?.open();

function normalizeSearch(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function scoreCommand(cmd, rawQuery) {
  const q = normalizeSearch(rawQuery);
  if (!q) return String(rawQuery || '').trim() ? 0 : 1;
  const shortcut = normalizeSearch(cmd.shortcut);
  if (shortcut && shortcut.replace(/ /g, '') === q.replace(/ /g, '')) return 6;
  const label = normalizeSearch(cmd.label);
  const subtitle = normalizeSearch(cmd.subtitle || '');
  const group = normalizeSearch(cmd.group || '');
  const keywords = normalizeSearch(cmd.keywords || '');
  const hay = `${label} ${subtitle} ${group} ${keywords} ${shortcut}`;
  const hayCompact = hay.replace(/\s+/g, '');
  const parts = q.split(/\s+/).filter(Boolean);
  if (!parts.every(p => hay.includes(p) || hayCompact.includes(p))) return 0;
  if (label.startsWith(q)) return 5;
  if (label.includes(q)) return 4;
  if (parts.every(p => label.includes(p))) return 3;
  return 2;
}

export function initCommandPalette({
  getContext = () => ({}),
  shipmentDrafts,
  openDropoffs,
  openShipmentHub,
  openClaims,
  openBoxFitter,
  openQuoteSheet,
  openCustomsInvoice,
  openAnalytics,
  openPickupAlerts,
  openFreightCrating,
  openZReport,
  openRegister,
  openBackups,
  openKioskQueue,
  openKioskTablet,
  toggleKioskLan,
  printKioskQrSign,
  isKioskLanEnabled,
  openShreddingScale,
  openClosingChecklist,
  openPrinterRouting,
  openDevices,
  openScanBar,
  openInventory,
  openStocktake,
  openPurchasing,
  openCmraRenewal,
  openMailboxForms,
  openMailboxIdReport,
  openCarrierAudit,
  openCarrierBilling,
  openCarrierPaperwork,
  openEasyPostServices,
  openPostagePrices,
  openStaffClock,
  openStaffSetup,
  openBookkeeper,
  openStoreDayCloseout,
  openShippingOverview,
  openStoreNetwork,
  openContinuity,
  openOwnerHealth,
  openReadiness,
  openSetupGuide,
  openHowDoI,
  openLabelDesigner,
  openImportedLabels,
  openCustomerMessages,
  openCustomerImport,
  openHistoryCare,
  openOwnerSettings,
  openCounterWorkspace,
  openStoreTrial,
  toggleFullFrame,
  isFullFrame,
  toggleEasyMode,
  isEasyMode,
  announce
} = {}) {
  if (instance) return instance;

  if (!document.getElementById('command-palette-style')) {
    const link = el('link');
    link.id = 'command-palette-style';
    link.rel = 'stylesheet';
    link.href = new URL('./command-palette-ui.css', import.meta.url).href;
    document.head.append(link);
  }

  const clickId = id => () => {
    const node = document.getElementById(id);
    if (node && !node.disabled) {
      node.click();
      return true;
    }
    return false;
  };

  const toggleDisplayCheckbox = (checkboxId, onMsg, offMsg) => () => {
    const cb = document.getElementById(checkboxId);
    if (!cb) return false;
    cb.checked = !cb.checked;
    cb.dispatchEvent(new Event('change', { bubbles: true }));
    announce?.(cb.checked ? onMsg : offMsg);
    return true;
  };

  const toggleTheme = () => {
    const sel = document.getElementById('counter-theme');
    if (sel) {
      const next = sel.value === 'dark' ? 'light' : 'dark';
      sel.value = next;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      announce?.(next === 'dark' ? 'Switched to Dark Mode.' : 'Switched to Light Mode.');
      return true;
    }
    const cur = document.documentElement.dataset.counterTheme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.counterTheme = cur;
    announce?.(cur === 'dark' ? 'Switched to Dark Mode.' : 'Switched to Light Mode.');
    return true;
  };

  const openAllToolsMenu = () => {
    const details = document.getElementById('fast-more-tools');
    if (details) {
      details.open = true;
      document.getElementById('cs-tools-filter')?.focus({ preventScroll: true });
      return true;
    }
    return false;
  };

  const commands = [
    // Everyday Counter
    {
      id: 'ship',
      permission: 'counter',
      group: 'Everyday Counter',
      label: 'New shipment',
      subtitle: 'Start a fresh package quote or buy a shipping label',
      keywords: 'ship package label create quote send parcel',
      shortcut: counterShortcuts.ship,
      iconName: 'parcel',
      run: () => { clickId('station-new-shipment')(); document.getElementById('counter-sender-name')?.focus({ preventScroll: true }); }
    },
    {
      id: 'register',
      permission: 'counter',
      group: 'Everyday Counter',
      label: 'Open Register POS',
      subtitle: 'Ring up retail items, notary, shredding, cash or card payment',
      keywords: 'pos checkout pay cash card cart sale ring up till',
      shortcut: counterShortcuts.register,
      iconName: 'register',
      run: openRegister ?? clickId('station-register')
    },
    {
      id: 'notary-shredding',
      permission: 'counter',
      group: 'Everyday Counter',
      label: 'Notary, Shredding & Quick Services',
      subtitle: '1-tap notary signatures, passport photos, fax, copies, scans & shredding',
      keywords: 'notary shred shredding passport photo fax scan copy quick services scale stamp fee',
      shortcut: '',
      iconName: 'stamp',
      run: () => openShreddingScale?.()
    },
    {
      id: 'hub',
      permission: 'counter',
      group: 'Everyday Counter',
      label: 'All Shipments (Shipment Hub)',
      subtitle: 'View ready labels, tracking status, clone/repeat shipments & manifests',
      keywords: 'nexus all shipments board status tracking ready clone repeat ship again',
      shortcut: counterShortcuts.hub,
      iconName: 'compare',
      run: () => openShipmentHub?.()
    },
    {
      id: 'dropoff',
      permission: 'counter',
      group: 'Everyday Counter',
      label: 'Drop-Offs & Prepaid Returns',
      subtitle: 'Scan UPS, FedEx, USPS, DHL drop-offs & Amazon QR returns',
      keywords: 'dropoff drop off ups fedex usps dhl receive prepaid receipt return amazon qr code label happy returns intake',
      shortcut: counterShortcuts.dropoff,
      iconName: 'return',
      run: openDropoffs
    },
    {
      id: 'mailboxes',
      permission: 'counter',
      group: 'Everyday Counter',
      label: 'Mailboxes & Incoming Packages',
      subtitle: 'Log incoming mail, release held packages & manage mailbox rentals',
      keywords: 'cmra mailbox hold pickup mail incoming package pmbs rental',
      shortcut: '',
      iconName: 'mailbox',
      run: clickId('station-mail-services')
    },
    {
      id: 'scan-barcode',
      permission: 'counter',
      group: 'Everyday Counter',
      label: 'Scan Barcode / Universal Lookup',
      subtitle: 'Scan or type any tracking number, product barcode, mailbox or receipt',
      keywords: 'scan barcode upc sku tracking qr lookup universal scanner',
      shortcut: '/',
      iconName: 'barcode',
      run: () => openScanBar ? openScanBar() : clickId('ss3-scan-trigger')()
    },
    {
      id: 'find-anything',
      permission: 'counter',
      group: 'Everyday Counter',
      label: 'Find Anything (Receipts, Shipments, Customers)',
      subtitle: 'Search across saved receipts, tracking numbers, mail & customers',
      keywords: 'find search lookup receipt customer tracking package history',
      shortcut: '',
      iconName: 'search',
      run: () => clickId('find-anything-open')() || clickId('fa-open-button')()
    },
    {
      id: 'hold-customer',
      permission: 'counter',
      group: 'Everyday Counter',
      label: 'Hold Current Customer & Help Next (Saved Drafts)',
      subtitle: 'Save the current shipment and clear the form for the next customer',
      keywords: 'hold park pause draft saved drafts resume next customer save for later',
      shortcut: '',
      iconName: 'clock',
      unavailable: () => !shipmentDrafts?.canHold() || !!document.querySelector('dialog[open]:not(#command-palette-dialog)'),
      disabledHint: 'Enter shipment details on Ship before holding a customer.',
      announcesResult: true,
      run: () => shipmentDrafts.hold()
    },
    {
      id: 'closing-checklist',
      group: 'Everyday Counter',
      label: 'Close the Store (5-Step End-of-Day Checklist)',
      subtitle: 'Guided closing steps: carrier closeout, open carts, cash drawer, Z-report & backup',
      keywords: 'close store closing checklist end of day eod night lockup shut down closeout',
      shortcut: '',
      iconName: 'clock',
      run: () => openClosingChecklist?.()
    },

    // Kiosk, Displays & Mode Switches
    {
      id: 'kiosk-queue',
      permission: 'counter',
      group: 'Kiosk, Screens & Mode Switches',
      label: 'Walk-In Kiosk Line & Phone Wi-Fi QR',
      subtitle: 'View waiting walk-in customers, open tablet kiosk or switch Phone Wi-Fi QR',
      keywords: 'kiosk kiosk mode walk in line queue tablet qr lan wifi switch toggle customer check in self service',
      shortcut: '',
      iconName: 'customers',
      badge: () => (isKioskLanEnabled?.() ? 'Wi-Fi ON' : 'Local only'),
      run: () => openKioskQueue?.()
    },
    {
      id: 'kiosk-lan-switch',
      group: 'Kiosk, Screens & Mode Switches',
      label: 'Toggle Phone Wi-Fi Kiosk Mode Switch',
      subtitle: 'Turn isolated store Wi-Fi QR check-in ON or OFF for customer phones',
      keywords: 'kiosk kiosk mode switch toggle phone wifi wi fi lan qr enable disable turn on turn off',
      shortcut: '',
      iconName: 'international',
      badge: () => (isKioskLanEnabled?.() ? 'ON' : 'OFF'),
      run: () => toggleKioskLan?.()
    },
    {
      id: 'kiosk-tablet-screen',
      group: 'Kiosk, Screens & Mode Switches',
      label: 'Open Customer Kiosk Tablet Screen',
      subtitle: 'Launch self-service Express Check-In screen (/kiosk.html) in a new window',
      keywords: 'kiosk kiosk mode tablet screen self service customer check in open launch ipad',
      shortcut: '',
      iconName: 'eye',
      run: () => openKioskTablet ? openKioskTablet() : window.open('/kiosk.html', 'shipsimple-kiosk', 'noopener')
    },
    {
      id: 'kiosk-qr-sign',
      group: 'Kiosk, Screens & Mode Switches',
      label: 'Print Counter Kiosk QR Tent Sign',
      subtitle: 'Print a counter sign so walk-in customers can scan & type their address',
      keywords: 'kiosk qr sign tent card print counter check in poster',
      shortcut: '',
      iconName: 'printer',
      run: printKioskQrSign ?? openKioskQueue
    },
    {
      id: 'display',
      group: 'Kiosk, Screens & Mode Switches',
      label: 'Open Customer Display (Monitor 2)',
      subtitle: 'Second screen for live shipping rates, hazmat terms & address signature',
      keywords: 'second screen pole display monitor 2 customer display dual screen hazmat signature',
      shortcut: '',
      iconName: 'eye',
      run: () => { window.open('./customer-display.html', 'shipsimple-customer-display'); }
    },
    {
      id: 'window-mode-switch',
      group: 'Kiosk, Screens & Mode Switches',
      label: 'Switch Window Mode (Full Screen / Popups)',
      subtitle: 'Switch between full-screen kiosk workspace layout and floating popup dialogs',
      keywords: 'kiosk mode full screen fullscreen fullframe window popup layout mode switch toggle',
      shortcut: '',
      iconName: 'store',
      badge: () => (isFullFrame?.() ? 'Full Screen' : 'Popups'),
      run: () => toggleFullFrame?.()
    },
    {
      id: 'easy-mode-switch',
      group: 'Kiosk, Screens & Mode Switches',
      label: 'Switch Easy Mode / Compact Mode',
      subtitle: 'Show or hide the 4 big quick-start buttons and live step-by-step coach',
      keywords: 'easy mode compact mode beginner simple grandpa clerk guide coach strip switch toggle',
      shortcut: '',
      iconName: 'help',
      badge: () => (isEasyMode?.() ? 'ON' : 'OFF'),
      run: () => toggleEasyMode?.()
    },
    {
      id: 'theme-switch',
      group: 'Kiosk, Screens & Mode Switches',
      label: 'Switch Screen Colors (Light / Dark Mode)',
      subtitle: 'Toggle between bright daytime colors and dim-room dark theme',
      keywords: 'dark mode light mode theme colors contrast night dim screen switch toggle',
      shortcut: '',
      iconName: 'eye',
      badge: () => (document.documentElement.dataset.counterTheme === 'dark' ? 'Dark' : 'Light'),
      run: toggleTheme
    },
    {
      id: 'large-text-switch',
      group: 'Kiosk, Screens & Mode Switches',
      label: 'Toggle Large Text & Bigger Buttons',
      subtitle: 'Make text and counter buttons larger for easier reading and tapping',
      keywords: 'large text big font zoom accessibility bigger buttons readable switch toggle',
      shortcut: '',
      iconName: 'eye',
      badge: () => (document.documentElement.dataset.counterLarge === 'true' ? 'ON' : 'OFF'),
      run: toggleDisplayCheckbox('counter-large-text', 'Large text and buttons enabled.', 'Standard text size restored.')
    },
    {
      id: 'number-pad-switch',
      group: 'Kiosk, Screens & Mode Switches',
      label: 'Toggle On-Screen Number Pad',
      subtitle: 'Pop up large touch keys when clicking weight, size or price fields',
      keywords: 'number pad numpad keypad touchscreen tablet touch screen switch toggle',
      shortcut: '',
      iconName: 'register',
      badge: () => (document.getElementById('counter-enable-number-pad')?.checked ? 'ON' : 'OFF'),
      run: toggleDisplayCheckbox('counter-enable-number-pad', 'On-screen number pad enabled.', 'On-screen number pad turned off.')
    },

    // Shipping & Carrier Tools
    {
      id: 'easypost-services',
      group: 'Shipping & Carrier Tools',
      label: 'Add / Remove EasyPost Shipping Services',
      subtitle: 'Turn carriers or individual services on/off or add custom services on Prices & Payment',
      keywords: 'easypost shipping services add remove hide show carriers usps ups fedex dhl prices payment rate filter',
      shortcut: '',
      iconName: 'compare',
      run: () => openEasyPostServices?.()
    },
    {
      id: 'box-fitter',
      group: 'Shipping & Carrier Tools',
      label: 'Smart Box Fitter & DIM Weight Optimizer',
      subtitle: 'Find the cheapest store box and avoid dimensional weight surcharges',
      keywords: 'box size fit dimensions dim surcharge packing optimizer',
      shortcut: counterShortcuts['box-fitter'],
      iconName: 'packing',
      run: () => openBoxFitter?.()
    },
    {
      id: 'quote-sheet',
      group: 'Shipping & Carrier Tools',
      label: 'Print / Copy Customer Quote Sheet',
      subtitle: 'Hand a customer a printed rate comparison sheet to take with them',
      keywords: 'estimate compare prices print customer quote sheet handout',
      shortcut: '',
      iconName: 'document',
      run: () => openQuoteSheet?.()
    },
    {
      id: 'postage-prices',
      group: 'Shipping & Carrier Tools',
      label: 'Postage & Retail Prices Lookup',
      subtitle: 'Quick reference for stamps, flat-rate boxes and USPS retail prices',
      keywords: 'postage prices rates stamps flat rate usps reference chart',
      shortcut: '',
      iconName: 'cash',
      run: openPostagePrices ?? clickId('station-postage-prices')
    },
    {
      id: 'pickup',
      group: 'Shipping & Carrier Tools',
      label: 'Carrier Pickup Checklist & Driver Handover',
      subtitle: 'Verify outbound boxes handed to UPS, FedEx, USPS or DHL drivers',
      keywords: 'driver handover scan pickup outbound checklist',
      shortcut: '',
      iconName: 'truck',
      run: clickId('station-pickups')
    },
    {
      id: 'manifest',
      group: 'Shipping & Carrier Tools',
      label: 'Print End-of-Day Carrier Manifest',
      subtitle: 'Open Shipment Hub and print the daily driver handover manifest',
      keywords: 'eod handover scan closeout driver manifest scan form',
      shortcut: '',
      iconName: 'printer',
      run: () => openShipmentHub?.({manifest: true})
    },
    {
      id: 'carrier-paperwork',
      group: 'Shipping & Carrier Tools',
      label: 'Prepare Carrier Closeout Paperwork',
      subtitle: 'Generate carrier pickup manifests and end-of-day sheets',
      keywords: 'carrier paperwork closeout manifest pickup end of day',
      shortcut: '',
      iconName: 'truck',
      run: () => openCarrierPaperwork?.()
    },
    {
      id: 'claims',
      permission: 'counter',
      group: 'Shipping & Carrier Tools',
      label: 'Carrier Claims Manager (Damage / Loss)',
      subtitle: 'Track damaged or lost package claims, deadlines and reimbursements',
      keywords: 'claim damaged lost insurance reimbursement deadline dispute',
      shortcut: counterShortcuts.claims,
      iconName: 'shield',
      run: () => openClaims?.()
    },
    {
      id: 'customs-invoice',
      group: 'Shipping & Carrier Tools',
      label: 'Commercial Invoice & HS Tariff Helper',
      subtitle: 'Prepare international customs paperwork and tariff codes',
      keywords: 'international customs hs tariff schedule b duty invoice export',
      shortcut: '',
      iconName: 'international',
      run: () => openCustomsInvoice?.()
    },
    {
      id: 'freight-crating',
      group: 'Shipping & Carrier Tools',
      label: 'Freight / LTL & Custom Crating Calculator',
      subtitle: 'Calculate freight class, density, pallet and custom wood crating prices',
      keywords: 'freight ltl pallet crate nmfc class density oversize lumber',
      shortcut: '',
      iconName: 'truck',
      run: () => openFreightCrating?.()
    },
    {
      id: 'address-confirm',
      group: 'Shipping & Carrier Tools',
      label: 'Send Delivery Address to Customer Display',
      subtitle: 'Ask the customer to verify & sign their shipping address on Monitor 2',
      keywords: 'verify signature monitor confirm address customer display',
      shortcut: '',
      iconName: 'check',
      run: clickId('send-address-confirm')
    },
    {
      id: 'history',
      group: 'Shipping & Carrier Tools',
      label: 'Saved shipments, reprints & label refunds',
      subtitle: 'Find a shipment by receipt or tracking number to reprint a label or request a postage refund',
      keywords: 'history reprint void cancel refund postage tracking past shipments labels',
      shortcut: '',
      iconName: 'history',
      run: clickId('station-history')
    },
    {
      id: 'imported-labels',
      group: 'Shipping & Carrier Tools',
      label: 'Print an Existing Shipping Label (PDF / Image)',
      subtitle: 'Crop and print a customer-provided PDF or image label on the 4x6 printer',
      keywords: 'import label existing pdf image print prepaid crop 4x6',
      shortcut: '',
      iconName: 'printer',
      run: () => openImportedLabels?.()
    },
    {
      id: 'packages-board',
      group: 'Shipping & Carrier Tools',
      label: 'Package Board & Active Intakes',
      subtitle: 'See waiting parcels to pack, drop-offs and pickup queue',
      keywords: 'packages intake board waiting shelf parcel queue',
      shortcut: '',
      iconName: 'parcels',
      run: clickId('station-packages')
    },

    // Retail, Inventory & Customers
    {
      id: 'inventory',
      group: 'Retail, Inventory & Customers',
      label: 'Retail Items, Photos, Icons & Stock',
      subtitle: 'Add item photos, built-in icons, tile colors, prices, barcodes & stock',
      keywords: 'retail inventory items products photos pictures icons colors catalog barcodes prices stock',
      shortcut: '',
      iconName: 'store',
      run: openInventory ?? clickId('station-inventory')
    },
    {
      id: 'stocktake',
      group: 'Retail, Inventory & Customers',
      label: 'Count Stock (Inventory Stocktake)',
      subtitle: 'Scan shelves and reconcile physical retail item counts',
      keywords: 'stocktake count stock inventory audit cycle count shelves',
      shortcut: '',
      iconName: 'stock',
      run: openStocktake ?? clickId('station-stocktake')
    },
    {
      id: 'purchasing',
      group: 'Retail, Inventory & Customers',
      label: 'Stock & Supplier Purchase Orders',
      subtitle: 'Create reorder lists and receive incoming supplier deliveries into stock',
      keywords: 'purchase order supplier reorder deliveries restock stock orders',
      shortcut: '',
      iconName: 'supplier',
      run: () => openPurchasing?.()
    },
    {
      id: 'customers',
      group: 'Retail, Inventory & Customers',
      label: 'Customer Accounts & House Billing (A/R)',
      subtitle: 'Manage repeat customers, house accounts, invoices and service prices',
      keywords: 'customers invoice aging account house billing ar balance',
      shortcut: '',
      iconName: 'customers',
      run: clickId('station-customers')
    },
    {
      id: 'pickup-alerts',
      group: 'Retail, Inventory & Customers',
      label: 'Customer Pickup & Hold Alert Center',
      subtitle: 'Notify mailbox and package customers of arrivals or overdue holds',
      keywords: 'sms email notify alert arrival hold overdue mailbox pickup',
      shortcut: '',
      iconName: 'email',
      run: () => openPickupAlerts?.()
    },
    {
      id: 'cmra-renewals',
      group: 'Retail, Inventory & Customers',
      label: 'Mailbox IDs & Monthly Renewals (CMRA)',
      subtitle: 'Track expiring Form 1583 customer IDs and monthly mailbox renewals',
      keywords: 'cmra 1583 mailbox renewal id expiring compliance usps rent',
      shortcut: '',
      iconName: 'calendar',
      run: () => openCmraRenewal?.()
    },
    {
      id: 'mailbox-forms',
      group: 'Retail, Inventory & Customers',
      label: 'Prepare Mailbox Form 1583 Draft',
      subtitle: 'Fill out USPS Form 1583 customer mailbox paperwork',
      keywords: 'form 1583 mailbox paperwork usps ps1583 application',
      shortcut: '',
      iconName: 'document',
      run: () => openMailboxForms?.()
    },
    {
      id: 'mailbox-id-report',
      group: 'Retail, Inventory & Customers',
      label: 'Check Mailbox ID Review Dates',
      subtitle: 'Audit upcoming and expired customer identification dates',
      keywords: 'mailbox id review dates expired identity report',
      shortcut: '',
      iconName: 'calendar',
      run: () => openMailboxIdReport?.()
    },
    {
      id: 'customer-messages',
      group: 'Retail, Inventory & Customers',
      label: 'Customer Emails & Receipt Message Templates',
      subtitle: 'Send notifications or customize receipt and email wording',
      keywords: 'email message template notification receipt footer wording',
      shortcut: '',
      iconName: 'email',
      run: () => openCustomerMessages?.()
    },
    {
      id: 'customer-import',
      group: 'Retail, Inventory & Customers',
      label: 'Import / Export Customer Contacts (CSV)',
      subtitle: 'Move customer address books in or out via spreadsheet CSV',
      keywords: 'import export customer contacts csv spreadsheet address book',
      shortcut: '',
      iconName: 'upload',
      run: () => openCustomerImport?.()
    },
    {
      id: 'label-designer',
      group: 'Retail, Inventory & Customers',
      label: 'Make a Store Label (Label Designer)',
      subtitle: 'Design custom shelf tags, price stickers or store labels',
      keywords: 'label designer custom label shelf tag sticker barcode',
      shortcut: '',
      iconName: 'edit',
      run: () => openLabelDesigner?.()
    },
    {
      id: 'utilities',
      group: 'Retail, Inventory & Customers',
      label: 'Notary Logbook, Handling Labels & Counter Calculators',
      subtitle: 'Notary journal entries, Fragile/This Side Up stickers & packing tools',
      keywords: 'notary logbook journal fragile handling sticker packing calculator utilities',
      shortcut: '',
      iconName: 'tools',
      run: clickId('station-utilities')
    },

    // Closing, Cash & Reports
    {
      id: 'z-report',
      group: 'Closing, Cash & Reports',
      label: 'End-of-Shift Z-Report & Cash Drawer Counter',
      subtitle: 'Count bills and coins, check over/short and print shift Z-Report',
      keywords: 'z report closeout cash drawer bills coins over short safe deposit shift',
      shortcut: counterShortcuts['z-report'],
      iconName: 'register',
      run: () => openZReport?.()
    },
    {
      id: 'analytics',
      group: 'Closing, Cash & Reports',
      label: 'Store Analytics Dashboard (Revenue & Peak Hours)',
      subtitle: 'Visual revenue trends, carrier mix and busiest counter hours',
      keywords: 'analytics dashboard chart trend carrier share heatmap peak hours',
      shortcut: counterShortcuts.analytics,
      iconName: 'chart',
      run: () => openAnalytics?.()
    },
    {
      id: 'reports',
      permission: 'reports',
      group: 'Closing, Cash & Reports',
      label: 'Reports Hub & Drop-Off Commissions',
      subtitle: 'Item sales, tax summaries, refunds, stock history & access point commissions',
      keywords: 'sales cogs margin commissions access point hal reports hub item sales',
      shortcut: '',
      iconName: 'chart',
      run: clickId('station-reports')
    },
    {
      id: 'store-day-closeout',
      permission: 'reports',
      group: 'Closing, Cash & Reports',
      label: 'Store Day Closeout Summary',
      subtitle: 'Review daily totals across shipping, retail, mailboxes and register',
      keywords: 'day closeout daily summary end of day totals',
      shortcut: '',
      iconName: 'document',
      run: () => openStoreDayCloseout?.()
    },
    {
      id: 'shipping-overview',
      group: 'Closing, Cash & Reports',
      label: 'Shipping Sales & Carrier Costs Report',
      subtitle: 'Compare customer shipping charges against carrier postage costs',
      keywords: 'shipping sales costs profit margin carrier overview report',
      shortcut: '',
      iconName: 'compare',
      run: () => openShippingOverview?.()
    },
    {
      id: 'carrier-audit',
      group: 'Closing, Cash & Reports',
      label: 'Check Carrier Bills & Surcharge Audit',
      subtitle: 'Upload weekly UPS/FedEx CSVs to catch unexpected surcharges & overcharges',
      keywords: 'carrier bills audit surcharge invoice ups fedex csv overcharge reconciliation',
      shortcut: '',
      iconName: 'shield',
      run: () => openCarrierAudit?.()
    },
    {
      id: 'carrier-billing',
      group: 'Closing, Cash & Reports',
      label: 'Carrier Billing Statements & Reconciliation',
      subtitle: 'Compare imported carrier statements with saved store shipments',
      keywords: 'carrier billing statements postage costs invoice reconciliation',
      shortcut: '',
      iconName: 'cash',
      run: () => openCarrierBilling?.()
    },
    {
      id: 'bookkeeper',
      group: 'Closing, Cash & Reports',
      label: 'Bookkeeper / Accounting Export (CSV)',
      subtitle: 'Download clean tax, sales and deposit records for your accountant',
      keywords: 'bookkeeper accounting quickbooks export tax csv ledger accountant',
      shortcut: '',
      iconName: 'download',
      run: () => openBookkeeper?.()
    },

    // Hardware, Staff & Store Setup
    {
      id: 'printer-routing',
      group: 'Hardware, Staff & Store Setup',
      label: 'Printers & Cash Drawer Routing',
      subtitle: 'Assign thermal label, receipt & letter printers or pop the cash drawer',
      keywords: 'printer label printer receipt printer cash drawer kick open drawer zebra dymo rollo routing',
      shortcut: '',
      iconName: 'printer',
      run: () => openPrinterRouting?.()
    },
    {
      id: 'devices',
      group: 'Hardware, Staff & Store Setup',
      label: 'Printers, Card Readers & Scale Equipment Check',
      subtitle: 'Test Zebra printers, USB scales, barcode scanners, Stripe & Square readers',
      keywords: 'devices equipment hardware usb scale scanner stripe square terminal test printer',
      shortcut: '',
      iconName: 'scale',
      run: openDevices ?? clickId('station-devices')
    },
    {
      id: 'staff-clock',
      group: 'Hardware, Staff & Store Setup',
      label: 'Time Clock & Employee Shift',
      subtitle: 'Clock in, start/end break, clock out or switch signed-in employee',
      keywords: 'time clock clock in clock out break staff employee shift sign out switch user',
      shortcut: '',
      iconName: 'clock',
      run: openStaffClock ?? clickId('station-staff')
    },
    {
      id: 'staff-setup',
      group: 'Hardware, Staff & Store Setup',
      label: 'Manage Staff, PINs & Permissions',
      subtitle: 'Add employees, change PINs, set supervisor roles and review timesheets',
      keywords: 'staff setup employees pin permissions roles cashier supervisor timesheet hours',
      shortcut: '',
      iconName: 'customers',
      run: () => openStaffSetup?.()
    },
    {
      id: 'settings',
      group: 'Hardware, Staff & Store Setup',
      label: 'Store Setup & Owner Settings',
      subtitle: 'Store address, markup, EasyPost, tax, Stripe/Square, logo & security',
      keywords: 'owner settings setup markup tax printer stripe square easypost logo pin',
      shortcut: '',
      iconName: 'settings',
      run: openOwnerSettings ?? clickId('settings-button')
    },
    {
      id: 'backups',
      group: 'Hardware, Staff & Store Setup',
      label: 'Back Up or Restore Store Records (USB / Cloud)',
      subtitle: 'Save an encrypted backup copy or restore store data safely',
      keywords: 'backup restore usb onedrive encrypted recovery copy',
      shortcut: '',
      iconName: 'backup',
      run: () => openBackups?.()
    },
    {
      id: 'store-network',
      group: 'Hardware, Staff & Store Setup',
      label: 'Store Network & Second Register Setup',
      subtitle: 'Connect additional counter PCs or mobile staff devices on store Wi-Fi',
      keywords: 'network second register multi station lan wifi pair mobile staff hub client',
      shortcut: '',
      iconName: 'international',
      run: () => openStoreNetwork?.()
    },
    {
      id: 'continuity',
      group: 'Hardware, Staff & Store Setup',
      label: 'Store Continuity & Failover Backup PC',
      subtitle: 'Configure automatic standby backup so the counter keeps running if main PC stops',
      keywords: 'continuity failover standby offline keep running backup pc witness',
      shortcut: '',
      iconName: 'shield',
      run: () => openContinuity?.()
    },
    {
      id: 'owner-health',
      group: 'Hardware, Staff & Store Setup',
      label: 'Store Health, Readiness & Support Diagnostics',
      subtitle: 'Check store readiness checklist, saved issues & support summary',
      keywords: 'health support diagnostics readiness checklist trial check store',
      shortcut: '',
      iconName: 'check',
      run: openOwnerHealth ?? openReadiness
    },
    {
      id: 'counter-workspace',
      group: 'Hardware, Staff & Store Setup',
      label: 'Counter Workspace Layout Preset',
      subtitle: 'Put Shipping, Retail or Mailboxes first for the store or an employee',
      keywords: 'workspace preset layout home navigation shortcuts shipping retail mailboxes',
      shortcut: '',
      iconName: 'store',
      run: () => openCounterWorkspace?.()
    },
    {
      id: 'history-care',
      group: 'Hardware, Staff & Store Setup',
      label: 'Saved History & Disk Space Care',
      subtitle: 'Archive older records safely and check local storage space',
      keywords: 'saved history space storage disk archive cleanup capacity',
      shortcut: '',
      iconName: 'history',
      run: () => openHistoryCare?.()
    },
    {
      id: 'setup-guide',
      group: 'Hardware, Staff & Store Setup',
      label: 'Friendly Setup Guide (Step-by-Step)',
      subtitle: 'Walk through store setup one step at a time with saved progress',
      keywords: 'setup guide wizard onboarding first time getting started walkthrough',
      shortcut: '',
      iconName: 'practice',
      run: openSetupGuide ?? clickId('station-setup-guide')
    },
    {
      id: 'how-do-i',
      group: 'Hardware, Staff & Store Setup',
      label: 'How Do I…? Plain-English Clerk Guide',
      subtitle: 'Step-by-step instructions for everyday counter jobs and Easy Mode toggle',
      keywords: 'how do i help guide new clerk training instructions easy mode',
      shortcut: '',
      iconName: 'help',
      run: () => openHowDoI?.()
    },
    {
      id: 'practice',
      group: 'Hardware, Staff & Store Setup',
      label: 'Practice / Training Mode',
      subtitle: 'Train new employees safely with temporary sample shipments & sales',
      keywords: 'practice training mode sandbox demo learn test employee',
      shortcut: '',
      iconName: 'practice',
      run: () => clickId('open-practice')() || openStoreTrial?.()
    },
    {
      id: 'help',
      group: 'Hardware, Staff & Store Setup',
      label: 'Quick Guide, Display Preferences & Shortcuts',
      subtitle: 'Screen colors, large text, number pad and keyboard shortcuts',
      keywords: 'help quick guide shortcuts display preferences f1',
      shortcut: 'F1',
      iconName: 'help',
      run: clickId('help-button')
    },
    {
      id: 'all-tools',
      group: 'Hardware, Staff & Store Setup',
      label: 'Open Tools & Setup Popover Menu',
      subtitle: 'Open the full Tools & setup menu and jump to its filter box',
      keywords: 'all tools more tools menu setup popover',
      shortcut: '',
      iconName: 'tools',
      run: openAllToolsMenu
    }
  ];

  // Add compact "Ctrl+K" button inside the masthead utilities strip (stays on 1 clean row)
  const utilities = document.querySelector('.cs-masthead .cs-utilities');
  const masthead = utilities || document.querySelector('.cs-masthead') || document.querySelector('.topbar');
  if (masthead && !document.getElementById('cmd-palette-open')) {
    const trigger = el('button', undefined, 'cmd-trigger');
    trigger.type = 'button';
    trigger.id = 'cmd-palette-open';
    trigger.title = 'Open Quick Command Palette (Ctrl+K or F2)';
    trigger.append(icon('search', 16), el('span', 'Quick jump'), el('kbd', 'Ctrl+K'));
    trigger.addEventListener('click', () => open());
    if (utilities) utilities.prepend(trigger);
    else {
      const nav = masthead.querySelector('nav, .cs-utility-actions');
      if (nav) nav.before(trigger);
      else masthead.append(trigger);
    }
  }

  const dialog = el('dialog', undefined, 'cmd-dialog');
  dialog.id = 'command-palette-dialog';
  dialog.setAttribute('aria-label', 'Quick Command Palette');

  const inputRow = el('div', undefined, 'cmd-input-row');
  inputRow.append(icon('search', 20));
  const input = el('input');
  input.id = 'cmd-palette-input';
  input.type = 'search';
  input.autocomplete = 'off';
  input.placeholder = 'Search tools or shortcuts…';
  input.setAttribute('aria-label', 'Search counter commands');
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-controls', 'cmd-palette-list');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-expanded', 'false');
  const escHint = el('button', 'Esc', 'cmd-esc');
  escHint.type = 'button';
  escHint.setAttribute('aria-label', 'Close Quick Jump (Esc)');
  escHint.addEventListener('click', () => dialog.close());
  inputRow.append(input, escHint);

  const list = el('div', undefined, 'cmd-list');
  list.id = 'cmd-palette-list';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Counter commands');

  const footer = el('footer', undefined, 'cmd-footer');
  const count = el('span', '', 'cmd-count');
  count.setAttribute('role', 'status');
  const shortcutHint = el('span', '', 'cmd-shortcuts');
  const hintLabels = {ship: 'Ship', hub: 'All Shipments', register: 'Register', dropoff: 'Drop-Offs', 'box-fitter': 'Box Fitter'};
  footer.append(el('span', '↑↓ Move · Enter Open'), count, shortcutHint);

  dialog.append(inputRow, list, footer);
  document.body.append(dialog);

  let filtered = [...commands];
  let activeIndex = 0;

  const isLocked = () => document.body.dataset.staffEntryRequired === 'true' || getContext()?.state?.staff?.signInRequired === true;

  const available = cmd => !cmd.permission || staffNavigationAllows(getContext()?.state?.staff, cmd.permission);

  function getActiveCommands() {
    const base = commands.filter(available);
    const seenLabels = new Set(base.map(c => normalizeSearch(c.label)));
    const toolsRoot = document.getElementById('cs-tools-content');
    if (toolsRoot) {
      for (const btn of toolsRoot.querySelectorAll('button[id]')) {
        if (btn.matches(':disabled,[hidden]') || btn.dataset.staffHidden === 'true') continue;
        const text = (btn.querySelector('.ss-icon-label')?.textContent || btn.textContent || '').replace(/\s+/g, ' ').trim();
        const norm = normalizeSearch(text);
        if (!norm || seenLabels.has(norm)) continue;
        // Skip buttons already wired to an explicit command by DOM ID
        if ([
          'station-new-shipment', 'station-register', 'station-returns', 'station-dropoffs',
          'station-history', 'station-packages', 'station-pickups', 'station-mailboxes',
          'station-mail-services', 'station-customers', 'station-claims', 'station-utilities',
          'station-postage-prices', 'station-pickup-alerts', 'station-inventory',
          'station-reports', 'station-devices', 'settings-button', 'station-z-report',
          'station-stocktake', 'station-customs-invoice', 'station-freight-crating',
          'station-setup-guide', 'help-button'
        ].includes(btn.id)) continue;
        seenLabels.add(norm);
        base.push({
          id: `dom-${btn.id}`,
          group: 'More Counter Tools',
          label: text,
          subtitle: btn.title || 'Counter tool',
          keywords: `${text} ${btn.id.replace(/[-_]+/g, ' ')} ${btn.title || ''}`,
          shortcut: '',
          iconName: 'tools',
          run: () => {
            if (!btn.isConnected || btn.matches(':disabled,[hidden]') || btn.dataset.staffHidden === 'true') return false;
            btn.click();
          }
        });
      }
    }
    return base;
  }

  function selectOption(index, scroll = true) {
    const item = document.getElementById('cmd-option-' + index);
    if (!item) return;
    activeIndex = index;
    const previous = list.querySelector('.is-active');
    previous?.classList.remove('is-active');
    previous?.setAttribute('aria-selected', 'false');
    item.classList.add('is-active');
    item.setAttribute('aria-selected', 'true');
    input.setAttribute('aria-activedescendant', item.id);
    if (scroll) item.scrollIntoView({block: 'nearest'});
  }

  function render() {
    const q = input.value.trim();
    const all = getActiveCommands();
    const shortcuts = all.filter(cmd => Object.hasOwn(hintLabels, cmd.id) && cmd.shortcut)
      .sort((a, b) => a.shortcut.localeCompare(b.shortcut));
    shortcutHint.hidden = !!q || !shortcuts.length;
    shortcutHint.replaceChildren(...shortcuts.map(cmd => el('span', cmd.shortcut + ' ' + hintLabels[cmd.id])));
    filtered = all
      .map((c, order) => ({ c, order, score: scoreCommand(c, q) }))
      .filter(x => x.score > 0)
      .sort((a, b) => (b.score - a.score) || (a.order - b.order))
      .map(x => x.c);

    count.textContent = filtered.length === 1 ? '1 action' : filtered.length + ' actions';
    if (activeIndex >= filtered.length) activeIndex = 0;
    list.replaceChildren();
    input.removeAttribute('aria-activedescendant');

    if (!filtered.length) {
      list.append(el('p', 'No matching actions. Try "kiosk", "notary", "dark mode", "easypost", "printer", or "close".', 'cmd-empty'));
      return;
    }

    let lastGroup = '';
    filtered.forEach((cmd, idx) => {
      if (!q && cmd.group !== lastGroup) {
        lastGroup = cmd.group;
        const group = el('div', cmd.group, 'cmd-group-label');
        group.setAttribute('aria-hidden', 'true');
        list.append(group);
      }
      const item = el('button', undefined, 'cmd-item');
      item.id = 'cmd-option-' + idx;
      item.tabIndex = -1;
      item.type = 'button';
      item.role = 'option';
      item.setAttribute('aria-selected', 'false');
      const disabled = cmd.unavailable?.();
      if (disabled) item.setAttribute('aria-disabled', 'true');
      item.dataset.cmdId = cmd.id;
      const left = el('span', undefined, 'cmd-item-left');
      const textWrap = el('span', undefined, 'cmd-item-text');
      textWrap.append(el('strong', cmd.label, 'cmd-item-title'));
      const subtitle = disabled ? cmd.disabledHint : cmd.subtitle;
      if (subtitle) textWrap.append(el('small', subtitle, 'cmd-item-sub'));
      left.append(icon(cmd.iconName || 'tools', 18), textWrap);
      item.append(left);

      const right = el('span', undefined, 'cmd-item-right');
      const badgeText = typeof cmd.badge === 'function' ? cmd.badge() : cmd.badge;
      if (badgeText) {
        const badge = el('span', badgeText, 'cmd-badge');
        if (/^(on|wi-fi on|full screen|dark)$/i.test(badgeText)) badge.classList.add('is-on');
        right.append(badge);
      }
      if (cmd.shortcut) right.append(el('kbd', cmd.shortcut));
      if (right.childNodes.length) item.append(right);

      item.addEventListener('mousedown', event => event.preventDefault());
      item.addEventListener('pointermove', () => {
        if (idx !== activeIndex) selectOption(idx, false);
      });
      item.addEventListener('click', () => execute(cmd));
      list.append(item);
    });
    selectOption(activeIndex);
  }

  async function execute(cmd) {
    if (!cmd || isLocked() || !available(cmd)) return;
    if (cmd.unavailable?.()) {
      render();
      announce?.(cmd.disabledHint);
      return;
    }
    dialog.close();
    try {
      const result = await cmd.run?.();
      if (!isLocked() && !cmd.badge && !cmd.announcesResult && result !== false) announce?.(`Opened ${cmd.label}.`);
    } catch (error) {
      if (!isLocked()) announce?.(error?.message || 'Unable to run this command.');
    }
  }

  function open() {
    if (isLocked()) return false;
    input.value = '';
    activeIndex = 0;
    if (!dialog.open) dialog.showModal();
    input.setAttribute('aria-expanded', 'true');
    render();
    input.focus();
    return true;
  }

  input.addEventListener('input', () => { activeIndex = 0; render(); });
  input.addEventListener('keydown', e => {
    if (e.isComposing) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      dialog.close();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filtered.length) selectOption((activeIndex + 1) % filtered.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filtered.length) selectOption((activeIndex - 1 + filtered.length) % filtered.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      execute(filtered[activeIndex]);
    }
  });

  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    input.value = '';
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  });
  document.addEventListener('shipsimple:staff-entry', () => dialog.close());
  dialog.addEventListener('click', e => {
    if (e.target === dialog) dialog.close();
  });

  document.addEventListener('keydown', e => {
    if (isLocked() || e.defaultPrevented || e.isComposing) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (dialog.open) dialog.close();
      else open();
      return;
    }
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || document.activeElement?.isContentEditable;
    if (!typing && e.key === 'F2' && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      open();
      return;
    }
    if (e.altKey && !e.ctrlKey && !e.metaKey) {
      const shortcut = 'Alt+' + e.key.toUpperCase();
      const cmd = commands.find(command => command.shortcut === shortcut);
      if (cmd) {
        e.preventDefault();
        if (!e.repeat) void execute(cmd);
      }
    }
  });

  instance = { open, close: () => dialog.close(), dialog, commands };
  return instance;
}
