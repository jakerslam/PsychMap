import {readFile} from "node:fs/promises";
// Transparent lexical proxy. These terms do not establish decision alignment.
const markers:Record<string,string[][]>={
  Mira:[["prototype","prototype"],["rollback","reversible","reverse"]],
  Theo:[["test","trial","pilot"],["purchase","equipment","buy"]],
  Anika:[["example"],["practice","exercise"]],
  Luis:[["written","write"],["brief","short","concise","bullet"]],
  Nora:[["market","demand"],["test","validate","validation"]]
};
const data=JSON.parse(await readFile(process.argv[2] ?? "phase3-predictions-local.json","utf8")) as {
  model:string;predictions:{person:string;variant:string;text:string;usage?:{prompt_tokens?:number;completion_tokens?:number};latencyMs:number}[]
};
const totals:Record<string,{hits:number;total:number;latency:number;inputTokens:number;outputTokens:number}>={};
for (const p of data.predictions) {
  const t=totals[p.variant] ??= {hits:0,total:0,latency:0,inputTokens:0,outputTokens:0};
  const hits=markers[p.person].every(group=>group.some(word=>p.text.toLowerCase().includes(word)));
  t.hits+=Number(hits);t.total++;t.latency+=p.latencyMs;
  t.inputTokens+=p.usage?.prompt_tokens ?? 0;t.outputTokens+=p.usage?.completion_tokens ?? 0;
}
console.log(JSON.stringify({model:data.model,metric:"All required lexical markers present; ignores negation and nuance",totals},null,2));
