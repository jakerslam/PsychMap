import {randomUUID} from "node:crypto";
import {llmSynthesis} from "../src/synthesis.js";
import {compatibleExtractor,sourceInput,validateExtraction} from "../src/intelligence.js";
const url=process.env.PSYCHMAP_SMOKE_MODEL_URL ?? "http://127.0.0.1:11434/v1";
const model=process.env.PSYCHMAP_SMOKE_MODEL ?? "qwen2.5:0.5b";
const input=sourceInput.parse({externalId:"fiction",domain:"preferences",messages:[{id:"1",role:"human",content:"I prefer small prototypes before committing."}]});
const extraction=validateExtraction(input,await compatibleExtractor(url,model).extract(input));
const observations=extraction.map(e=>({id:randomUUID(),subject:"fiction",app:"owner",sourceId:randomUUID(),
  statement:e.statement,source_excerpt:e.excerpt,observation_type:e.type,domain:e.domain,context:"technical",
  external_source_id:"fiction",createdAt:new Date().toISOString(),status:"proposed" as const,engine:"smoke"}));
const proposals=await llmSynthesis(url,model).propose(observations,[]);
console.log(JSON.stringify({extracted:extraction.length,proposals:proposals.length,model}));
