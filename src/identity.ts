import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { z } from "zod";
import type { Identity } from "./core.js";
const unauthorized=()=>Object.assign(new Error("Unauthorized"),{statusCode:401});
const mappingSchema=z.array(z.object({
  tokenSubject:z.string().min(1), clientId:z.string().min(1), subject:z.string().min(1),
  app:z.string().min(1), owner:z.boolean().default(false)
}).strict().refine(m=>m.owner ? m.app==="owner" : m.app!=="owner"));
export type OidcConfig={issuer:string;audience:string;keys:JWTVerifyGetKey; mappings:z.infer<typeof mappingSchema>};
export async function verifyAccessToken(token:string,config:OidcConfig):Promise<Identity> {
  try {
    const {payload,protectedHeader}=await jwtVerify(token,config.keys,{issuer:config.issuer,audience:config.audience,
      algorithms:["RS256","ES256"],requiredClaims:["exp","iat","sub"]});
    if (protectedHeader.typ!=="at+jwt" && payload.token_use!=="access") throw unauthorized();
    const clientId=typeof payload.client_id==="string"?payload.client_id:payload.azp;
    const matches=config.mappings.filter(m=>m.tokenSubject===payload.sub && m.clientId===clientId);
    if (matches.length!==1) throw unauthorized();
    const m=matches[0];
    return {subject:m.subject,app:m.app,owner:m.owner};
  } catch {throw unauthorized();}
}
let oidc:OidcConfig|undefined;
function oidcConfig() {
  if (oidc) return oidc;
  const issuer=process.env.PSYCHMAP_OIDC_ISSUER, audience=process.env.PSYCHMAP_OIDC_AUDIENCE, jwks=process.env.PSYCHMAP_OIDC_JWKS_URL;
  if (!issuer || !audience || !jwks || !process.env.PSYCHMAP_OIDC_IDENTITIES) throw new Error("OIDC configuration incomplete");
  for (const value of [issuer,jwks]) {
    const u=new URL(value);
    if (u.protocol!=="https:" && !(process.env.NODE_ENV!=="production" && u.hostname==="127.0.0.1" && u.protocol==="http:"))
      throw new Error("OIDC requires HTTPS");
  }
  return oidc={issuer,audience,keys:createRemoteJWKSet(new URL(jwks)),mappings:mappingSchema.parse(JSON.parse(process.env.PSYCHMAP_OIDC_IDENTITIES))};
}
export async function authenticate(token:string|undefined):Promise<Identity> {
  if (!token) throw unauthorized();
  if (process.env.PSYCHMAP_AUTH_MODE==="oidc") return verifyAccessToken(token,oidcConfig());
  if (process.env.NODE_ENV==="production") throw unauthorized();
  const identities=JSON.parse(process.env.PSYCHMAP_DEV_IDENTITIES ?? "{}") as Record<string,{subject:string;app:string}>;
  const entry=Object.hasOwn(identities,token)?identities[token]:undefined;
  if (!entry?.subject || !entry.app) throw unauthorized();
  return {subject:entry.subject,app:entry.app,owner:entry.app==="owner"};
}
