import React, { useEffect, useRef } from "react";
import cytoscape from "cytoscape";
export type Construct = { id:string; name:string; description:string; domain:string; status:string; evidenceIds:string[]; contexts:string[]; possibleConflicts?:string[] };
export function Graph({items,onSelect,relationships}:{items:Construct[];onSelect:(c:Construct)=>void;relationships:{id:string;sourceId:string;targetId:string;type:string}[]}) {
  const ref=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if (!ref.current) return;
    const groups=[...new Set(items.map(c=>c.domain))];
    const cy=cytoscape({container:ref.current, elements:[
      ...groups.map(d=>({data:{id:"domain:"+d,label:d.replaceAll("_"," "),kind:"domain"}})),
      ...items.map(c=>({data:{id:c.id,label:c.name.slice(0,48),kind:c.status}})),
      ...items.map(c=>({data:{id:"edge:"+c.id,source:"domain:"+c.domain,target:c.id}})),
      ...relationships.filter(r=>items.some(c=>c.id===r.sourceId)&&items.some(c=>c.id===r.targetId)).map(r=>({data:{id:r.id,source:r.sourceId,target:r.targetId,kind:"relationship",label:r.type}})),
      ...items.flatMap(c=>(c.possibleConflicts ?? []).filter(id=>id>c.id && items.some(x=>x.id===id)).map(id=>({data:{id:"conflict:"+c.id+id,source:c.id,target:id,kind:"conflict"}})))
    ], style:[
      {selector:"node",style:{label:"data(label)","font-size":11,"text-wrap":"wrap","text-max-width":"110px","text-valign":"bottom","text-margin-y":7,"background-color":"#a5b9c8",width:24,height:24,color:"#25394f"}},
      {selector:'node[kind = "domain"]',style:{"background-color":"#346a84",width:36,height:36,shape:"round-rectangle"}},
      {selector:'node[kind = "confirmed"]',style:{"background-color":"#39846c"}},
      {selector:"edge",style:{width:1,"line-color":"#b9c9d5","curve-style":"bezier"}},
      {selector:'edge[kind = "conflict"]',style:{"line-style":"dashed","line-color":"#b47143"}},
      {selector:"node:selected",style:{"border-width":3,"border-color":"#3567b3"}}
      ,{selector:'edge[kind = "relationship"]',style:{"line-color":"#39846c","target-arrow-color":"#39846c","target-arrow-shape":"triangle",width:2}}
    ],layout:{name:"cose",animate:false,idealEdgeLength:110}});
    cy.on("tap","node",evt=>{const c=items.find(x=>x.id===evt.target.id()); if(c) onSelect(c);});
    return ()=>cy.destroy();
  },[items,onSelect,relationships]);
  return <div className="graph" ref={ref} aria-label="Interactive domain and construct graph"/>;
}
