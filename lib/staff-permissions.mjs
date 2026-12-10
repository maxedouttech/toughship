/** Exact exceptions for routine tasks that the owner can delegate. */
export function delegatedStaffTask(method, url) {
  const route = url.pathname;
  if (method === 'GET' && route === '/api/store-day-closeout')
    return { permission: 'reports', ownerOnly: url.searchParams.get('square') === '1' };
  if (method !== 'POST') return null;
  if (route === '/api/printer/sample') return { permission: 'printer_test' };
  if (
    /^\/api\/(?:customer-accounts\/customers\/[a-f0-9-]{36}\/archive|mail-services-extras\/forwarding\/[a-f0-9-]{36}\/cancel)$/i.test(
      route
    )
  )
    return { permission: 'customer_admin', counter: true };
  return null;
}

/** Business routes share one staff gate. Owner checks inside each API remain. */
export function staffPermission(method, url) {
  if (url.pathname.startsWith('/api/app-updates/')) return 'owner';
  const p = url.pathname;
  if (p === '/api/register/retail-reports/comparison') return 'reports';
  if (/^\/api\/shipments\/[a-f0-9-]{36}\/cancellation-(?:status|checks\/[a-f0-9-]{36})$/.test(p))
    return 'owner';
  if (p.startsWith('/api/contents-reviews'))
    return method === 'POST' && /^\/api\/contents-reviews\/[a-f0-9-]{36}\/decision$/.test(p)
      ? 'owner'
      : 'counter';
  if (p.startsWith('/api/carrier-programs'))
    return p === '/api/carrier-programs/shortcuts' ? 'counter' : 'owner';
  if (p === '/api/owner-health' || p === '/api/owner-health/support') return 'owner';
  if (p.startsWith('/api/retail-tag-batches')) return 'owner';
  if (p.startsWith('/api/register/inventory/mappings') || /^\/api\/counter-workspaces(?:\/|$)/.test(p))
    return 'owner';
  if (
    [
      '/api/work-drafts/capacity',
      '/api/work-drafts/prune',
      '/api/work-drafts/recovery',
      '/api/work-drafts/handover',
    ].includes(p)
  )
    return 'owner';
  if (
    (p === '/api/owner-security/recovery-status' && method === 'GET') ||
    (p === '/api/owner-security/recover' && method === 'POST')
  )
    return null;
  if (p.startsWith('/api/owner-security/')) return 'owner';
  if (p === '/api/staff/history' || /^\/api\/staff\/requests\/[a-f0-9-]{36}$/.test(p)) return 'owner';
  if (p === '/api/setup-guide/status' && method === 'GET') return null;
  if (p.startsWith('/api/setup-guide/')) return 'owner';
  if (
    !p.startsWith('/api/') ||
    p.startsWith('/api/staff') ||
    ['/api/session', '/api/health', '/api/setup', '/api/unlock', '/api/lock', '/api/owner/activity'].includes(
      p
    )
  )
    return null;
  if (p === '/api/return-charges/settings') return method === 'GET' ? 'counter' : 'owner';
  if (p.startsWith('/api/address-database/')) return 'owner';
  if (p.startsWith('/api/rescue/') || p.startsWith('/api/store-trial/')) return 'owner';
  if (p === '/api/store-appearance') return 'owner';
  if (p === '/api/printers' && method === 'GET') return 'owner';
  if (p === '/api/receipt-branding') return method === 'GET' ? 'counter' : 'owner';
  if (p.startsWith('/api/store-network')) return p === '/api/store-network/changes' ? null : 'owner';
  if (p.startsWith('/api/continuity'))
    return p === '/api/continuity/status' && method === 'GET' ? null : 'owner';
  if (
    p.startsWith('/api/reports') ||
    p.startsWith('/api/shipping-overview') ||
    (p === '/api/packing/catalog' && method === 'GET' && url.searchParams.get('costs') === '1')
  )
    return 'cost_view';
  if (
    p.startsWith('/api/carrier-billing') ||
    p.startsWith('/api/square-terminal/') ||
    p.startsWith('/api/stripe-terminal/')
  )
    return 'owner';
  if (
    p.startsWith('/api/backups') ||
    p.startsWith('/api/providers') ||
    p.startsWith('/api/carriers') ||
    p === '/api/settings' ||
    p === '/api/readiness' ||
    p === '/api/shipping-pricing' ||
    p === '/api/shipping-assistance' ||
    p === '/api/shipping/setup' ||
    p.startsWith('/api/shipping/printer')
  )
    return 'owner';
  if (
    p.startsWith('/api/customer-import') ||
    p === '/api/mail-services/mailboxes/change' ||
    (p === '/api/mail-services/mailbox-wall' && method === 'POST')
  )
    return 'owner';
  if (
    /^\/api\/mail-services\/leases\/[a-f0-9-]{36}\/square-billing(?:-(?:review|check|link|unlink))?$/.test(p)
  )
    return 'owner';
  if (p.startsWith('/api/stocktakes/'))
    return [
      '/api/stocktakes/post',
      '/api/stocktakes/recovery',
      '/api/stocktakes/handover',
      '/api/stocktakes/resolve',
      '/api/stocktakes/cleanup',
    ].includes(p)
      ? 'owner'
      : 'stock_count';
  if (
    p.startsWith('/api/inventory-purchasing') &&
    (p.includes('/export/') ||
      (method === 'POST' && (p.endsWith('/suppliers') || /\/(approve|cancel)$/.test(p))))
  )
    return 'owner';
  if (p.startsWith('/api/inventory-purchasing'))
    return (method === 'GET' && !p.includes('/export/')) || /\/(receive|recover)$/.test(p)
      ? 'inventory_receive'
      : 'catalog';
  if (
    p.startsWith('/api/label-designer/templates') ||
    p === '/api/label-designer/layout-preview' ||
    p === '/api/carrier-closeout/settings'
  )
    return 'owner';
  if (
    ['/api/notifications/settings', '/api/notifications/verify', '/api/notifications/policy'].includes(p) ||
    (p === '/api/notifications/templates' && method === 'POST') ||
    /^\/api\/notifications\/messages\/[a-f0-9-]{36}\/(reconcile|retry)$/.test(p)
  )
    return 'owner';
  if (
    p.startsWith('/api/mailbox-forms') ||
    p.startsWith('/api/mailbox-id-report') ||
    p.startsWith('/api/accounting-export') ||
    p.startsWith('/api/shipping-overview')
  )
    return 'owner';
  if (p.startsWith('/api/catalog-visuals') || p === '/api/easypost-services')
    return method === 'GET' ? 'counter' : 'owner';
  if (p.startsWith('/api/register')) {
    if (p.startsWith('/api/register/inventory/identifiers')) return 'owner';
    if (
      p.startsWith('/api/register/history') ||
      ['/api/register/inventory/retired', '/api/register/inventory/reference'].includes(p)
    )
      return 'owner';
    if (p.startsWith('/api/register/inventory/') && method === 'POST') return 'owner';
    if (p === '/api/register/catalog' && method === 'GET' && url.searchParams.get('costs') === '1')
      return 'cost_view';
    if (p === '/api/register/settings' || (p === '/api/register/catalog' && method !== 'GET')) return 'owner';
    if (p.includes('/refunds')) return 'refunds';
    if (p.includes('/till') || p.includes('/settlements')) return 'cash_management';
    if (p.includes('/reports') || p === '/api/register/retail-reports') return 'reports';
    if (p.endsWith('/discount')) return 'discounts';
    return 'counter';
  }
  if (
    p.startsWith('/api/counter-utilities/catalog') ||
    (p === '/api/packing/catalog' && (method !== 'GET' || url.searchParams.get('costs') === '1'))
  )
    return 'catalog';
  if (p === '/api/notary-log/export') return 'reports';
  if (p.startsWith('/api/notary-log')) return 'counter';
  if (p.includes('/reports') || p.includes('/report')) return 'reports';
  return 'counter';
}

// The permission above determines who may start the request. This second check
// binds private replies to the original employee, register and (when required)
// owner lease, including across a delayed request body or a lazy service load.
const privateOwnerPaths = new Set([
  '/api/printers',
  '/api/readiness',
  '/api/providers/easypost/accounts',
  '/api/address-database/status',
]);
const privateOwnerFamilies = new Set([
  'customer-import',
  'mailbox-forms',
  'carrier-billing',
  'mailbox-id-report',
  'shipping-overview',
]);
const privateStaffFamilies = new Set([
  'claims',
  'search',
  'customer-accounts',
  'notifications',
  'label-designer',
  'mail-services',
  'mail-services-extras',
  'carrier-closeout',
  'counter-utilities',
  'operations',
]);

const ownerOutput = Object.freeze({ owner: true });
const staffOutput = Object.freeze({ owner: false, checkOwnerOnDemand: true });
const delegatedOutput = Object.freeze({ owner: false });

export function privateOutputPolicy(path, permission, { staffTask, staffTaskOwner } = {}) {
  // Delegation carries its own exact permission. A general family rule must not
  // replace that grant or silently adopt a later owner unlock.
  if (staffTask) return staffTaskOwner ? ownerOutput : delegatedOutput;
  if (path.startsWith('/api/imported-labels')) return delegatedOutput;
  if (path.startsWith('/api/accounting-export') || privateOwnerPaths.has(path)) return ownerOutput;

  const family = /^\/api\/([^/]+)(?:\/|$)/.exec(path)?.[1];
  if (family === 'reports' || privateOwnerFamilies.has(family)) return ownerOutput;
  if (family === 'mail-services-extras' && path.endsWith('/export')) return ownerOutput;

  if (
    privateStaffFamilies.has(family) ||
    path === '/api/register/retail-reports/comparison' ||
    path === '/api/kiosk/queue' ||
    path.startsWith('/api/kiosk/queue/')
  ) {
    return permission === 'owner' ? ownerOutput : staffOutput;
  }
  return null;
}
