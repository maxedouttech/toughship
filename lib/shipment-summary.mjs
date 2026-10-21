// Public package metadata deliberately excludes contacts, addresses and label data.
const cleanTracking = value => typeof value === 'string' && !/[\u0000-\u001f\u007f-\u009f<>]/.test(value) ? value.trim().slice(0, 100) : '';
export function shipmentPackageCount(record) {
  const value = record.packageCount ?? record.shipment?.packages?.length ?? record.packages?.length ?? 1;
  return Number.isInteger(value) && value >= 1 && value <= 20 ? value : 1;
}
export function shipmentPackageSummaries(record) {
  const count = shipmentPackageCount(record), shipment = record.shipment || {};
  return Array.from({length: count}, (_, index) => {
    const sequenceNumber = index + 1;
    const saved = record.packages?.find(item => item.sequenceNumber === sequenceNumber);
    const source = shipment.packages?.[index] || (count === 1 && (shipment.weight || shipment.weightLb !== undefined) ? shipment : saved || {});
    const recovery = record.recovery?.packages?.find(item => item.sequenceNumber === sequenceNumber);
    const result = {sequenceNumber, trackingNumber: cleanTracking(saved?.trackingNumber || recovery?.trackingNumber || (count === 1 ? record.trackingNumber || record.recovery?.trackingNumber : '')) || null};
    const pounds = source.weight?.pounds ?? (Number(source.weightLb || 0) + Number(source.weightOz || 0) / 16);
    if (Number.isFinite(pounds) && pounds > 0) result.weight = {pounds};
    const dimensions = source.dimensions || source;
    if (['length', 'width', 'height'].every(key => Number.isFinite(Number(dimensions[key])) && Number(dimensions[key]) > 0)) result.dimensions = Object.fromEntries([...['length', 'width', 'height'].map(key => [key, Number(dimensions[key])]), ['unit', 'IN']]);
    return result;
  });
}
export function shipmentTrackingNumbers(record) {
  const values = shipmentPackageSummaries(record).map(item => item.trackingNumber).filter(Boolean);
  for (const item of record.trackingNumbers || []) {const tracking = cleanTracking(item); if (tracking) values.push(tracking);}
  // Unmapped recovery candidates remain separate, so they cannot look like
  // additional boxes or silently replace a known per-box tracking number.
  return [...new Set(values)].slice(0, shipmentPackageCount(record));
}
export function shipmentRecoveryTrackingNumbers(record) {
  return [...new Set([record.recovery?.trackingNumber, ...(record.recovery?.trackingNumbers || record.recoveryTrackingNumbers || [])].map(cleanTracking).filter(Boolean))].slice(0, 41);
}
