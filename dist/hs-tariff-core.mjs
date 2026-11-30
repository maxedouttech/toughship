/**
 * Offline International HS Tariff / Schedule B Code Reference & Country De Minimis Helper.
 * Helps pack-and-ship counter staff find accurate 6-digit Harmonized System codes,
 * flag restricted/lithium/food items, and preview destination duty-free thresholds.
 */

export const HS_TARIFF_CATALOG = Object.freeze([
  { code: '6109.10', category: 'Apparel', title: 'Cotton T-shirts & singlets (knitted)', keywords: 'shirt tshirt tee cotton top apparel clothing' },
  { code: '6203.42', category: 'Apparel', title: 'Men’s / boys’ cotton trousers & jeans', keywords: 'jeans pants trousers denim men clothing' },
  { code: '6204.42', category: 'Apparel', title: 'Women’s / girls’ cotton dresses', keywords: 'dress gown women apparel clothing' },
  { code: '6110.20', category: 'Apparel', title: 'Cotton sweaters, pullovers & hoodies', keywords: 'sweater hoodie sweatshirt pullover fleece' },
  { code: '6201.93', category: 'Apparel', title: 'Synthetic jackets, coats & windbreakers', keywords: 'jacket coat parka outerwear winter' },
  { code: '6404.11', category: 'Footwear', title: 'Sports footwear, sneakers & athletic shoes', keywords: 'shoes sneakers trainers running athletic footwear' },
  { code: '6403.99', category: 'Footwear', title: 'Leather shoes & boots', keywords: 'boots leather shoes dress footwear' },
  { code: '4202.21', category: 'Bags & Leather', title: 'Leather handbags, purses & wallets', keywords: 'purse handbag bag wallet leather tote' },
  { code: '4202.92', category: 'Bags & Leather', title: 'Backpacks, duffel bags & textile luggage', keywords: 'backpack luggage suitcase duffel bag' },
  { code: '8471.30', category: 'Electronics', title: 'Laptops, tablets & portable computers', keywords: 'laptop macbook ipad tablet computer notebook', caution: 'Contains lithium-ion battery — check carrier PI967 limits & battery declaration.' },
  { code: '8517.13', category: 'Electronics', title: 'Smartphones & cellular phones', keywords: 'phone iphone android smartphone cell mobile', caution: 'Contains lithium-ion battery — installed in device only; no loose spare batteries.' },
  { code: '8518.30', category: 'Electronics', title: 'Headphones, earbuds & microphones', keywords: 'headphones airpods earbuds audio headset', caution: 'Wireless models contain small lithium batteries — declare per carrier rules.' },
  { code: '8504.40', category: 'Electronics', title: 'Power adapters, chargers & converters', keywords: 'charger power adapter brick cable supply' },
  { code: '9006.59', category: 'Electronics', title: 'Cameras & photographic equipment', keywords: 'camera lens dslr photography video' },
  { code: '9504.50', category: 'Electronics', title: 'Video game consoles & controllers', keywords: 'xbox playstation nintendo console gaming controller' },
  { code: '4901.99', category: 'Books & Print', title: 'Printed books, manuals & brochures', keywords: 'book textbook novel manual magazine print' },
  { code: '4911.99', category: 'Books & Print', title: 'Printed photographs, calendars & documents', keywords: 'photos prints posters documents flyers paperwork' },
  { code: '3304.99', category: 'Beauty & Care', title: 'Skincare creams, lotions & cosmetics', keywords: 'cosmetics makeup lotion cream skincare beauty', caution: 'Liquids/aerosols/perfumes with alcohol may be restricted or hazmat.' },
  { code: '3305.10', category: 'Beauty & Care', title: 'Shampoos & hair care preparations', keywords: 'shampoo conditioner haircare soap toiletries', caution: 'Seal liquids inside leak-proof inner bag.' },
  { code: '2106.90', category: 'Health & Food', title: 'Dietary supplements & vitamins', keywords: 'vitamins supplements protein powder nutrition', caution: 'Many countries restrict supplements or require ingredient lists / import permits.' },
  { code: '0901.21', category: 'Health & Food', title: 'Roasted coffee beans & ground coffee', keywords: 'coffee beans espresso roast food gift', caution: 'Must be commercially sealed; check destination agricultural rules.' },
  { code: '1806.90', category: 'Health & Food', title: 'Chocolate & confectionery snacks', keywords: 'chocolate candy sweets snacks treats food', caution: 'Perishable/meltable; commercially sealed retail packages only.' },
  { code: '9503.00', category: 'Toys & Hobbies', title: 'Toys, dolls, puzzles & action figures', keywords: 'toy lego doll puzzle plush action figure kids' },
  { code: '9504.90', category: 'Toys & Hobbies', title: 'Board games & playing cards', keywords: 'board game cards poker chess tabletop' },
  { code: '9506.99', category: 'Sports', title: 'Sports & outdoor fitness equipment', keywords: 'sports gym fitness golf camping bike gear' },
  { code: '8708.99', category: 'Auto Parts', title: 'Motor vehicle replacement parts & accessories', keywords: 'car auto truck vehicle parts brake filter motor', caution: 'Used engine/fuel parts containing oil or fuel residue are strictly prohibited.' },
  { code: '8205.59', category: 'Tools & Hardware', title: 'Hand tools (wrenches, screwdrivers, pliers)', keywords: 'tools wrench screwdriver hammer hardware workshop' },
  { code: '8467.29', category: 'Tools & Hardware', title: 'Electric power tools', keywords: 'drill saw sander power tool', caution: 'Cordless batteries may require lithium-ion hazmat handling.' },
  { code: '7113.19', category: 'Jewelry & Watches', title: 'Precious metal jewelry (gold/silver)', keywords: 'jewelry ring necklace bracelet gold silver', caution: 'High-value jewelry often has low carrier liability caps — verify declared value limits.' },
  { code: '7117.90', category: 'Jewelry & Watches', title: 'Costume / fashion jewelry (non-precious)', keywords: 'costume jewelry fashion beads earrings' },
  { code: '9102.11', category: 'Jewelry & Watches', title: 'Wristwatches (battery / mechanical)', keywords: 'watch wristwatch timepiece rolex apple watch' },
  { code: '6912.00', category: 'Home & Kitchen', title: 'Ceramic tableware, mugs & dishware', keywords: 'mug cup plate ceramic dish kitchenware pottery', caution: 'Fragile — use minimum 2" bubble/cushioning on all sides.' },
  { code: '7013.49', category: 'Home & Kitchen', title: 'Glassware, vases & drinking glasses', keywords: 'glass glassware vase crystal fragile home', caution: 'Fragile — double-box recommended for international transit.' },
  { code: '6302.60', category: 'Home & Kitchen', title: 'Towels, bedding & household linens', keywords: 'towel blanket sheets pillow linen bedding' },
  { code: '9202.90', category: 'Music & Art', title: 'Stringed musical instruments (guitars, violins)', keywords: 'guitar violin ukulele music instrument', caution: 'Check CITES restrictions for rosewood/exotic woods.' },
  { code: '9701.91', category: 'Music & Art', title: 'Original paintings, drawings & artwork', keywords: 'art painting drawing canvas frame portrait', caution: 'Original fine art often has special carrier value caps.' },
  { code: '9021.39', category: 'Medical', title: 'Orthopedic appliances & medical supplies', keywords: 'medical brace cpap health device supplies', caution: 'Prescription medications & biological samples are restricted.' },
  { code: '3926.90', category: 'General', title: 'Plastic household articles & accessories', keywords: 'plastic container organizer case holder general' },
  { code: '7326.90', category: 'General', title: 'Steel / metal hardware & fabricated parts', keywords: 'metal steel aluminum bracket mount part' },
  { code: '4820.10', category: 'Office', title: 'Notebooks, planners, diaries & stationery', keywords: 'notebook journal stationery planner office paper' }
]);

export const DESTINATION_DE_MINIMIS = Object.freeze({
  CA: { country: 'Canada', dutyFreeUsd: 15, taxFreeUsd: 15, note: 'Courier shipments over CAD $20 (~$15 USD) may incur GST/HST & brokerage fees.' },
  MX: { country: 'Mexico', dutyFreeUsd: 50, taxFreeUsd: 50, note: 'Shipments over $50 USD generally incur IVA (16%) and duties; RFC/CURP tax ID often requested.' },
  GB: { country: 'United Kingdom', dutyFreeUsd: 170, taxFreeUsd: 0, note: 'UK VAT (20%) applies to commercial goods; customs duty threshold is £135 (~$170 USD).' },
  DE: { country: 'Germany (EU)', dutyFreeUsd: 160, taxFreeUsd: 0, note: 'EU VAT applies to all commercial imports; customs duty threshold is €150 (~$160 USD). Gift exemption €45.' },
  FR: { country: 'France (EU)', dutyFreeUsd: 160, taxFreeUsd: 0, note: 'EU VAT applies to all commercial imports; customs duty threshold is €150 (~$160 USD). Gift exemption €45.' },
  AU: { country: 'Australia', dutyFreeUsd: 650, taxFreeUsd: 650, note: 'High AUD $1,000 (~$650 USD) duty threshold; strict biosecurity rules on food/wood/plant items.' },
  JP: { country: 'Japan', dutyFreeUsd: 65, taxFreeUsd: 65, note: 'Personal imports under ¥10,000 (~$65 USD) are typically duty/tax exempt (leather/knitwear excluded).' },
  DEFAULT: { country: 'International destination', dutyFreeUsd: 50, taxFreeUsd: 0, note: 'Most countries assess VAT/GST and carrier brokerage fees on commercial shipments above local thresholds.' }
});

export function searchHsTariffCodes(query = '', limit = 12) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return HS_TARIFF_CATALOG.slice(0, limit);
  const tokens = q.split(/\s+/).filter(Boolean);
  return HS_TARIFF_CATALOG
    .map(item => {
      const hay = `${item.code} ${item.category} ${item.title} ${item.keywords}`.toLowerCase();
      if (!tokens.every(t => hay.includes(t))) return null;
      let score = 1;
      if (item.code.startsWith(q)) score += 5;
      if (item.title.toLowerCase().includes(q)) score += 3;
      if (item.keywords.includes(q)) score += 2;
      return { item, score };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(x => x.item);
}

export function estimateCustomsSummary({ items = [], countryCode = 'CA', incoterms = 'DAP' } = {}) {
  let totalQuantity = 0;
  let totalValueCents = 0;
  let totalWeightLb = 0;
  const cautions = [];
  const cleanItems = [];

  for (const row of items || []) {
    if (!row) continue;
    const qty = Math.max(1, Math.round(Number(row.quantity) || 1));
    const unitVal = Math.max(0, Number(row.unitValueUsd) || 0);
    const unitCents = Math.round(unitVal * 100);
    const lineCents = qty * unitCents;
    const wt = Math.max(0, Number(row.weightLb) || 0);
    totalQuantity += qty;
    totalValueCents += lineCents;
    totalWeightLb += wt * qty;
    const hsCode = String(row.hsCode || '').trim();
    const matched = HS_TARIFF_CATALOG.find(h => h.code === hsCode);
    if (matched?.caution && !cautions.includes(matched.caution)) cautions.push(matched.caution);
    cleanItems.push({
      description: String(row.description || '').trim() || 'Merchandise',
      hsCode,
      originCountry: String(row.originCountry || 'US').toUpperCase().slice(0, 2),
      quantity: qty,
      unitValueCents: unitCents,
      lineValueCents: lineCents,
      weightLb: Math.round(wt * 100) / 100
    });
  }

  const code = String(countryCode || 'DEFAULT').toUpperCase().slice(0, 2);
  const deMinimis = DESTINATION_DE_MINIMIS[code] || DESTINATION_DE_MINIMIS.DEFAULT;
  const totalUsd = totalValueCents / 100;
  const likelyDutiable = totalUsd > deMinimis.dutyFreeUsd;

  return {
    items: cleanItems,
    totalQuantity,
    totalValueCents,
    totalWeightLb: Math.round(totalWeightLb * 100) / 100,
    incoterms: incoterms === 'DDP' ? 'DDP' : 'DAP',
    deMinimis,
    likelyDutiable,
    cautions
  };
}
