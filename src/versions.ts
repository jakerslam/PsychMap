import { createHash } from "node:crypto";
import { z } from "zod";
import type { Construct } from "./modeling.js";

export const reconciliationSchema=z.discriminatedUnion("kind",[
  z.object({kind:z.literal("merge"),constructIds:z.array(z.string().uuid()).min(2).max(10),description:z.string().min(1).max(2000),reason:z.string().min(1).max(1000)}).strict(),
  z.object({kind:z.literal("split"),constructId:z.string().uuid(),parts:z.array(z.object({description:z.string().min(1).max(2000),evidenceIds:z.array(z.string().uuid()).min(1).max(20)}).strict()).min(2).max(10),reason:z.string().min(1).max(1000)}).strict(),
  z.object({kind:z.literal("qualify"),constructId:z.string().uuid(),description:z.string().min(1).max(2000),conditions:z.array(z.string().min(1).max(200)).max(10),reason:z.string().min(1).max(1000)}).strict(),
  z.object({kind:z.literal("temporal"),constructId:z.string().uuid(),description:z.string().min(1).max(2000),validFrom:z.string().datetime(),reason:z.string().min(1).max(1000)}).strict()
]);
export type Reconciliation=z.infer<typeof reconciliationSchema>;
export type Plan={id:string;subject:string;operation:Reconciliation;constructIds:string[];fingerprint:string;status:"proposed"|"applied"|"rejected";createdAt:string;appliedIds?:string[];correctionSourceId?:string};
export type ProfileVersion={id:string;subject:string;label:string;createdAt:string;framework:string;constructs:Construct[];fingerprint:string;active:boolean;invalidated?:boolean;parentId?:string};
export function fingerprint(constructs:Construct[]) {
  return createHash("sha256").update(JSON.stringify([...constructs].sort((a,b)=>a.id.localeCompare(b.id)))).digest("hex");
}
export function planIds(op:Reconciliation) {
  return op.kind==="merge"?op.constructIds:[op.constructId];
}
