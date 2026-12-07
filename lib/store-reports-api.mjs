// The caller captures the original owner, employee and station for each request.
// Recheck that access after reading the stores and immediately before sending.
export function createStoreReportsApi({
  getSettings, getRegister, getOperations, getMail, getShipments, now, send
}) {
  async function margin(params, checkAccess) {
    const {buildRecordedMarginReport, recordedMarginCsv} = await import('./margin-report.mjs');
    const register = await getRegister();
    checkAccess();
    const settings = getSettings();
    const report = buildRecordedMarginReport(register.read(), {
      from: params.get('from') || '',
      to: params.get('to') || '',
      stationId: params.get('stationId') || 'all',
      timeZone: settings?.origin?.timeZone || 'America/Los_Angeles',
      businessName: settings?.businessName || 'ShipSimple',
      now: now()
    });
    if (params.get('format') !== 'csv') return report;
    const {filename, csv} = recordedMarginCsv(report);
    return {filename, csv};
  }

  async function dropoffCommission(params, checkAccess) {
    const {buildDropoffCommissionReport, dropoffCommissionCsv, COMMISSION_CARRIERS} = await import('./dropoff-commission.mjs');
    const operations = await getOperations();
    checkAccess();
    const ratesCents = {};
    for (const carrier of COMMISSION_CARRIERS) {
      const value = params.get('rate_' + carrier);
      if (value !== null && value !== '') ratesCents[carrier] = Number(value);
    }
    const report = buildDropoffCommissionReport({
      intakes: operations.read()?.intakes || [],
      from: params.get('from') || '',
      to: params.get('to') || '',
      ratesCents,
      timeZone: getSettings()?.origin?.timeZone || 'America/Los_Angeles',
      now: now()
    });
    if (params.get('format') !== 'csv') return report;
    return {
      filename: `shipsimple-dropoff-commissions-${report.filters.from}-to-${report.filters.to}.csv`,
      csv: dropoffCommissionCsv(report)
    };
  }

  async function mailboxRenewals(params, checkAccess) {
    const {buildCmraRenewalHubReport} = await import('./mailbox-renewal-batch.mjs');
    const mail = await getMail();
    checkAccess();
    return buildCmraRenewalHubReport({
      mailServices: mail?.snapshot?.() || mail?.read?.() || {mailboxes: [], leases: [], plans: []},
      business: getSettings() || {},
      daysAhead: Number(params.get('daysAhead') || 60),
      graceDays: Number(params.get('graceDays') || 5),
      lateFeeCents: Number(params.get('lateFeeCents') || 1500),
      now: now()
    });
  }

  async function analytics(params, checkAccess) {
    const {buildStoreAnalytics, storeAnalyticsCsv} = await import('./store-analytics.mjs');
    const register = await getRegister();
    checkAccess();
    const operations = await getOperations();
    checkAccess();
    const mail = await getMail();
    checkAccess();
    const shipments = await getShipments();
    checkAccess();
    const settings = getSettings();
    const report = buildStoreAnalytics({
      registerState: register.read(),
      operationsState: operations.read(),
      mailState: mail?.snapshot?.() || mail?.read?.() || {},
      shipments,
      days: Number(params.get('days') || 30),
      timeZone: settings?.origin?.timeZone || 'America/Los_Angeles',
      businessName: settings?.businessName || 'ShipSimple Counter',
      now: now()
    });
    if (params.get('format') !== 'csv') return report;
    return {
      filename: `shipsimple-analytics-${report.windowDays}d-${report.filters.to}.csv`,
      csv: storeAnalyticsCsv(report)
    };
  }

  const readReports = new Map([
    ['/api/reports/margin', margin],
    ['/api/reports/dropoff-commission', dropoffCommission],
    ['/api/reports/cmra-renewal-hub', mailboxRenewals],
    ['/api/reports/analytics', analytics]
  ]);

  return {
    async read(res, url, checkAccess) {
      const build = readReports.get(url.pathname);
      if (!build) return false;
      checkAccess();
      const report = await build(url.searchParams, checkAccess);
      checkAccess();
      send(res, 200, report);
      return true;
    },

    async carrierAudit(res, payload, checkAccess) {
      checkAccess();
      const {buildCarrierInvoiceAudit, carrierAuditToCsv} = await import('./carrier-audit-core.mjs');
      const shipments = await getShipments();
      checkAccess();
      const report = buildCarrierInvoiceAudit({
        csvText: payload?.csvText || '',
        shipments,
        carrierHint: payload?.carrierHint || '',
        businessName: getSettings()?.businessName || 'ShipSimple Counter',
        now: now()
      });
      const csv = carrierAuditToCsv(report);
      const filename = `shipsimple-carrier-audit-${new Date(now()).toISOString().slice(0, 10)}.csv`;
      checkAccess();
      send(res, 200, {report, csv, filename});
      return true;
    }
  };
}
