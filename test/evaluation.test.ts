import { describe,expect,it } from "vitest";
import { cases } from "../evaluations/synthetic.js";
import { mockExtractor,sourceInput,validateExtraction } from "../src/intelligence.js";
describe("synthetic extraction benchmark",()=>{
  for(const c of cases) it("preserves attribution for "+c.person,async()=>{
    const input=sourceInput.parse({externalId:c.person,domain:c.domain,messages:c.messages});
    const result=validateExtraction(input,await mockExtractor.extract(input));
    expect(result).toHaveLength(c.expectedHuman);
    for (const o of result) {
      const m=input.messages.find(x=>x.id===o.messageId);
      expect(m?.role).toBe("human");
      expect(m?.content).toContain(o.excerpt);
    }
  });
});
