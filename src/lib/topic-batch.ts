import { parseCardPairs, type ImportedCard } from './card-pairs';

export type TopicDeck = { name: string; cards: ImportedCard[] };
export type TopicBatch = { subject: string; topic: string; examBoard: string; decks: TopicDeck[]; duplicates: number };
export const nameKey = (s: string) => s.trim().replace(/\s+/g,' ').toLowerCase();

/** A complete ChatGPT response or just its deck headings and Q&A tables. */
export function parseTopicBatch(raw: string): TopicBatch {
  if(raw.length>500000)throw new Error('Paste at most 500,000 characters.');
  const meta={subject:'',topic:'',examBoard:''};
  const sections:{name:string;lines:string[]}[]=[];
  let current:typeof sections[number]|undefined;
  for(const original of raw.split(/\r?\n/)){
    const line=original.trim();
    const plain=line.replace(/^#{1,6}\s+/,'').replace(/\*\*/g,'').trim();
    const heading=plain.match(/^Deck\s+\d+\s*[-–—:]\s*(.+)$/i);
    if(heading){current={name:heading[1].trim(),lines:[]};sections.push(current);continue;}
    if(!current){
      const m=plain.match(/^(Subject|Topic|Exam board)\s*:\s*(.+)$/i);
      if(m){const k=m[1].toLowerCase();meta[k==='exam board'?'examBoard':k==='subject'?'subject':'topic']=m[2].trim();}
      continue;
    }
    // Ignore prose, introductory counts and closing notes; only read actual table rows.
    if(line.startsWith('|')||line.includes('\t')) current.lines.push(line);
  }
  if(!sections.length)throw new Error('No deck headings found. Use headings like Deck 1 — Motion, followed by a Question / Answer table.');
  if(sections.length>60)throw new Error('Import at most 60 decks at a time.');
  const seen=new Set<string>();let duplicates=0;
  const decks=sections.map(s=>{
    if(!s.name||s.name.length>80)throw new Error('Deck names must be 1–80 characters.');
    const k=nameKey(s.name);
    if(seen.has(k))throw new Error('Repeated deck heading: '+s.name);
    seen.add(k);
    const p=parseCardPairs(s.lines.join('\n'));
    if(p.skipped.length)throw new Error('Malformed question/answer row in '+s.name+'. Check its table before importing.');
    if(!p.cards.length)throw new Error('No question/answer pairs found in '+s.name+'.');
    duplicates+=p.duplicates;
    return {name:s.name,cards:p.cards};
  });
  if(decks.reduce((n,d)=>n+d.cards.length,0)>2000)throw new Error('Import at most 2,000 cards at a time.');
  return {...meta,decks,duplicates};
}
