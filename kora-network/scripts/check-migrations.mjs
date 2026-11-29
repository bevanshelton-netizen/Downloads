import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const files = await readdir(join(here, '..', 'supabase'));
const numbered = files.map(name => ({name,match:name.match(/^(\d{3})_.+\.sql$/)})).filter(x=>x.match).map(x=>({name:x.name,number:Number(x.match[1])})).filter(x=>x.number>=2).sort((a,b)=>a.number-b.number);
const seen = new Set();
for (const item of numbered) { if(seen.has(item.number)) throw new Error(`Duplicate migration number ${item.number}: ${item.name}`); seen.add(item.number); }
const latest=26;
for(let n=2;n<=latest;n++) if(!seen.has(n)) throw new Error(`Missing KORA migration ${String(n).padStart(3,'0')}`);
if(numbered.at(-1)?.number!==latest) throw new Error(`Update migration validator latest version; found ${numbered.at(-1)?.number??'none'}, expected ${latest}`);
console.log(`KORA migration sequence validated: 002 through ${String(latest).padStart(3,'0')}.`);
