import { readFileSync, writeFileSync } from 'node:fs';
const [file,id,qualification,tier,reviewedAt,confirmation]=process.argv.slice(2);
if(!file||!id||!qualification||!tier||!reviewedAt||confirmation!=='--reviewed'){
  console.error('Usage: node scripts/add-reviewed-topic.mjs <markdown-file> <id> <qualification> <tier> <YYYY-MM-DD> --reviewed');
  console.error('Only add original, manually audited public course content. Never use a personal backup or private answers.');
  process.exit(1);
}
if(!/^[a-z0-9-]{1,80}$/.test(id)||!/^\d{4}-\d{2}-\d{2}$/.test(reviewedAt))throw new Error('Invalid id or review date.');
const source=readFileSync(file,'utf8');
if(source.length>500000||!/^Subject:\s*\S+/mi.test(source)||!/^Topic:\s*\S+/mi.test(source)||!/^Exam board:\s*\S+/mi.test(source)||!/^# Deck 1\s*[-–—:]/m.test(source))throw new Error('Expected a Retain whole-topic Markdown payload, not a private export.');
const target=new URL('../src/content/catalog.json',import.meta.url);
const entries=JSON.parse(readFileSync(target,'utf8'));
if(entries.some(e=>e.id===id))throw new Error('This id already exists. Review any replacement manually; existing users keep their own copies.');
entries.push({id,qualification,tier,reviewedAt,source});
writeFileSync(target,JSON.stringify(entries,null,2)+'\n');
console.log('Added to the working-tree catalogue. Review the diff, run npm test, npm run typecheck and npm run build before committing or deploying.');
