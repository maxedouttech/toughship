import test from 'node:test';
import assert from 'node:assert/strict';
import {carrierAuditToCsv} from '../lib/carrier-audit-core.mjs';
import {shipmentHubCsv} from '../lib/shipment-hub.mjs';
import {extrasToday} from '../lib/mail-services-extras.mjs';
import {mailboxIdToday} from '../lib/mailbox-id-report.mjs';
import {notificationDay} from '../lib/notifications-format.mjs';
import {quotedReportCell} from '../lib/report-csv.mjs';

test('reports protect formulas after whitespace and keep the original CSV layouts', () => {
  const name = ' \uFEFF=1+2';
  const shipment = shipmentHubCsv([{customerName: name, recipientName: 'Leigh, "Jr"', service: 'A\r\nB'}]);
  assert.equal(shipment.split('\r\n').length, 3);
  assert.ok(shipment.includes(",'" + name + ',"Leigh, ""Jr""",'));
  assert.ok(shipment.includes(',A B,'));

  const audit = carrierAuditToCsv({items: [{recipient: name, notes: 'line one\nline two'}]});
  assert.ok(audit.includes(",'" + name + ','));
  assert.ok(audit.endsWith(',"line one\nline two"\r\n'));
  assert.equal(quotedReportCell(null), '""');
  assert.equal(quotedReportCell('  @x'), '"\'  @x"');
  assert.equal(quotedReportCell('2" roll'), '"2"" roll"');
});

test('store features agree across midnight and daylight saving, retaining their own validation errors', () => {
  const pacific = 'America/Los_Angeles';
  const at = Date.parse('2026-03-09T06:59:59Z');
  for (const day of [extrasToday, mailboxIdToday, notificationDay]) {
    assert.equal(day(at, pacific), '2026-03-08');
    assert.equal(day(at + 1000, pacific), '2026-03-09');
    assert.equal(day(at, 'America/New_York'), '2026-03-09');
  }
  assert.throws(() => extrasToday(at, 'Unknown/Zone'), {code: 'MAIL_EXTRAS_TIME_ZONE'});
  assert.throws(() => mailboxIdToday(at, 'Unknown/Zone'), {code: 'MAILBOX_ID_TIMEZONE_INVALID'});
  assert.throws(() => notificationDay(at, 'Unknown/Zone'), {code: 'NOTIFICATION_DATE_INVALID'});
});
