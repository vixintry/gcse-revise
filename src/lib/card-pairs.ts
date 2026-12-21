export type ImportedCard = { front: string; back: string };

const key = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

/** Parse two-column Markdown tables or tab-separated question/answer pairs, locally. */
export function parseCardPairs(text: string, existing: string[] = []) {
  if (text.length > 200000) throw new Error('Paste fewer than 200,000 characters at a time.');
  const cards: ImportedCard[] = [];
  const skipped: number[] = [];
  const seen = new Set(existing.map(key));
  let duplicates = 0;
  for (const [i, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line || /^#{1,6}\s/.test(line)) continue;
    let fields: string[];
    if (line.startsWith('|') && line.endsWith('|')) fields = line.slice(1,-1).split(/(?<!\\)\|/).map(s=>s.trim().replace(/\\\|/g,'|'));
    else fields = line.split('\t').map(s=>s.trim());
    if (fields.length !== 2 || !fields[0] || !fields[1]) { skipped.push(i+1); continue; }
    const [front,back] = fields;
    if (['question','front'].includes(key(front)) && ['answer','back'].includes(key(back))) continue;
    if (fields.every(s=>/^:?-{3,}:?$/.test(s))) continue;
    if (seen.has(key(front))) { duplicates++; continue; }
    if (front.length > 600 || back.length > 6000) { skipped.push(i+1); continue; }
    seen.add(key(front)); cards.push({front,back});
  }
  if (cards.length > 300) throw new Error('Import at most 300 cards at a time.');
  return {cards,duplicates,skipped};
}
