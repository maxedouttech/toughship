// ShipSimple 3.0 Built-in node:sqlite WAL Fast Search & Analytics Index (Zero Dependencies)
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import path from 'node:path';

function cleanStr(v, max = 200) {
  if (v === undefined || v === null) return '';
  return String(v).replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/**
 * Local SQLite WAL search index backed by Node 24's built-in `node:sqlite`.
 * Encrypted DPAPI stores remain the single source of truth; this index accelerates
 * counter lookups across 100,000+ shipments, receipts, drop-offs, and mailbox holds.
 */
export function createSqliteSearchIndex({filename = ':memory:', now = Date.now} = {}) {
  if (filename !== ':memory:') {
    mkdirSync(path.dirname(filename), {recursive: true});
  }
  const db = new DatabaseSync(filename);
  let journalMode = 'memory';
  if (filename !== ':memory:') {
    const row = db.prepare('PRAGMA journal_mode = WAL').get();
    journalMode = String(row?.journal_mode || 'wal');
    db.exec('PRAGMA synchronous = NORMAL; PRAGMA temp_store = MEMORY;');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS records (
      id TEXT NOT NULL,
      kind TEXT NOT NULL,
      code TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL DEFAULT '',
      subtitle TEXT NOT NULL DEFAULT '',
      carrier TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT '',
      search_text TEXT NOT NULL DEFAULT '',
      updated_at INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (kind, id)
    );
    CREATE INDEX IF NOT EXISTS idx_records_code ON records(code);
    CREATE INDEX IF NOT EXISTS idx_records_kind_updated ON records(kind, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_records_search ON records(search_text);
  `);

  const upsertStmt = db.prepare(`
    INSERT INTO records (id, kind, code, title, subtitle, carrier, status, search_text, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(kind, id) DO UPDATE SET
      code = excluded.code,
      title = excluded.title,
      subtitle = excluded.subtitle,
      carrier = excluded.carrier,
      status = excluded.status,
      search_text = excluded.search_text,
      updated_at = excluded.updated_at
  `);

  const searchStmt = db.prepare(`
    SELECT id, kind, code, title, subtitle, carrier, status, updated_at
    FROM records
    WHERE code = ? COLLATE NOCASE
       OR code LIKE ? COLLATE NOCASE
       OR search_text LIKE ? COLLATE NOCASE
    ORDER BY
      CASE WHEN code = ? COLLATE NOCASE THEN 0
           WHEN code LIKE ? COLLATE NOCASE THEN 1
           ELSE 2 END,
      updated_at DESC
    LIMIT ?
  `);

  const statsStmt = db.prepare('SELECT kind, COUNT(*) AS count FROM records GROUP BY kind');
  const totalStmt = db.prepare('SELECT COUNT(*) AS total FROM records');

  let lastRebuiltAt = 0;
  let lastRebuildMs = 0;

  function rebuild({shipments = [], sales = [], intakes = [], mailHolds = [], claims = []} = {}) {
    const started = performance.now();
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec('DELETE FROM records');

      for (const s of shipments) {
        if (!s?.id) continue;
        const tracking = cleanStr(s.trackingNumber || s.trackingNumbers?.[0] || s.boxes?.[0]?.trackingNumber || '');
        const recipient = cleanStr(s.recipient?.name || s.destination?.name || s.toName || '');
        const sender = cleanStr(s.sender?.name || s.fromName || '');
        const carrier = cleanStr(s.carrier || s.quote?.carrier || '').toLowerCase();
        const status = cleanStr(s.status || 'saved');
        const title = recipient ? `${carrier.toUpperCase() || 'SHIP'} → ${recipient}` : (tracking || s.id);
        const subtitle = [tracking, sender ? `From ${sender}` : '', status].filter(Boolean).join(' · ');
        const searchText = [s.id, tracking, recipient, sender, carrier, status, s.destination?.postalCode, s.receiptNumber].filter(Boolean).join(' ').toLowerCase();
        upsertStmt.run(String(s.id), 'shipment', tracking.toUpperCase(), title, subtitle, carrier, status, searchText, Number(s.updatedAt || s.createdAt || 0));
      }

      for (const sale of sales) {
        if (!sale?.id) continue;
        const code = cleanStr(sale.receiptNumber || sale.number || sale.id.slice(0, 8));
        const total = Number.isSafeInteger(sale.totalCents) ? `$${(sale.totalCents / 100).toFixed(2)}` : '';
        const title = `Receipt ${code}${total ? ' · ' + total : ''}`;
        const items = Array.isArray(sale.lines) ? sale.lines.map(l => l.name || l.description).filter(Boolean).slice(0, 3).join(', ') : '';
        const subtitle = [sale.paymentMethod || sale.tender || '', items].filter(Boolean).join(' · ');
        const searchText = [sale.id, code, sale.customerName, items, sale.paymentMethod].filter(Boolean).join(' ').toLowerCase();
        upsertStmt.run(String(sale.id), 'sale', code.toUpperCase(), title, subtitle, '', cleanStr(sale.status || 'paid'), searchText, Number(sale.completedAt || sale.createdAt || 0));
      }

      for (const intake of intakes) {
        if (!intake?.id) continue;
        const tracking = cleanStr(intake.trackingNumbers?.[0] || intake.trackingNumber || '');
        const carrier = cleanStr(intake.carrier || '').toLowerCase();
        const customer = cleanStr(intake.customerName || intake.senderName || 'Drop-Off');
        const title = `${carrier.toUpperCase() || 'DROP-OFF'} · ${tracking || customer}`;
        const subtitle = [customer, intake.status || 'received'].filter(Boolean).join(' · ');
        const searchText = [intake.id, ...(intake.trackingNumbers || []), tracking, carrier, customer, intake.status].filter(Boolean).join(' ').toLowerCase();
        upsertStmt.run(String(intake.id), 'intake', tracking.toUpperCase(), title, subtitle, carrier, cleanStr(intake.status || 'received'), searchText, Number(intake.updatedAt || intake.createdAt || 0));
      }

      for (const hold of mailHolds) {
        if (!hold?.id) continue;
        const box = cleanStr(hold.boxNumber || hold.mailboxNumber || '');
        const tracking = cleanStr(hold.trackingNumber || '');
        const customer = cleanStr(hold.recipientName || hold.customerName || 'Mailbox Customer');
        const title = `${box ? 'Box #' + box + ' · ' : ''}${customer}`;
        const subtitle = [tracking, hold.shelf ? 'Shelf ' + hold.shelf : '', hold.status || 'holding'].filter(Boolean).join(' · ');
        const searchText = [hold.id, box, tracking, customer, hold.carrier, hold.shelf, hold.status].filter(Boolean).join(' ').toLowerCase();
        upsertStmt.run(String(hold.id), 'mailbox', (tracking || box).toUpperCase(), title, subtitle, cleanStr(hold.carrier || '').toLowerCase(), cleanStr(hold.status || 'holding'), searchText, Number(hold.receivedAt || hold.createdAt || 0));
      }

      for (const claim of claims) {
        if (!claim?.id) continue;
        const tracking = cleanStr(claim.trackingNumber || '');
        const title = `Claim · ${claim.carrier?.toUpperCase() || 'CARRIER'} ${tracking}`;
        const subtitle = [claim.customerName, claim.reason, claim.status].filter(Boolean).join(' · ');
        const searchText = [claim.id, tracking, claim.claimCode, claim.carrierClaimNumber, claim.claimNumber, claim.customerName, claim.carrier, claim.status].filter(Boolean).join(' ').toLowerCase();
        upsertStmt.run(String(claim.id), 'claim', tracking.toUpperCase(), title, subtitle, cleanStr(claim.carrier || '').toLowerCase(), cleanStr(claim.status || 'open'), searchText, Number(claim.updatedAt || claim.createdAt || 0));
      }

      db.exec('COMMIT');
    } catch (error) {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      throw error;
    }

    lastRebuiltAt = now();
    lastRebuildMs = Math.round((performance.now() - started) * 100) / 100;
    return stats();
  }

  function search(query, {limit = 25} = {}) {
    const q = cleanStr(query, 120);
    if (!q) return [];
    const safeLimit = Math.max(1, Math.min(100, Number(limit) || 25));
    const exact = q.toUpperCase();
    const prefix = exact + '%';
    const contains = '%' + q.toLowerCase() + '%';
    return searchStmt.all(exact, prefix, contains, exact, prefix, safeLimit);
  }

  function stats() {
    const byKind = {};
    for (const row of statsStmt.all()) byKind[row.kind] = Number(row.count) || 0;
    const total = Number(totalStmt.get()?.total) || 0;
    return {
      engine: 'node:sqlite',
      journalMode,
      persistent: filename !== ':memory:',
      totalRecords: total,
      byKind,
      lastRebuiltAt,
      lastRebuildMs,
    };
  }

  function snapshotTo(destFilename) {
    if (typeof destFilename !== 'string' || !destFilename.trim()) {
      throw new Error('Destination filename is required for SQLite snapshot.');
    }
    const escaped = destFilename.replace(/'/g, "''");
    db.exec(`VACUUM INTO '${escaped}'`);
    return {snapshotPath: destFilename};
  }

  function close() {
    try { db.close(); } catch { /* ignore */ }
  }

  return {rebuild, search, stats, snapshotTo, close};
}
