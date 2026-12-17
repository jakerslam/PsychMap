import {describe,it,expect} from "vitest";
import {generateKeyPair,SignJWT,createLocalJWKSet,exportJWK} from "jose";
import {verifyAccessToken} from "../src/identity.js";
describe("OIDC access token verification",()=>{
  it("checks audience, issuer, expiry and explicit client mapping",async()=>{
    const {publicKey,privateKey}=await generateKeyPair("RS256");
    const jwk=await exportJWK(publicKey);
    const config={issuer:"https://issuer.example",audience:"https://map.example",
      keys:createLocalJWKSet({keys:[{...jwk,kid:"one"}]}),
      mappings:[{tokenSubject:"user",clientId:"app",subject:"alice",app:"reader",owner:false}]};
    const token=async(aud:string,client:string,expired=false)=>new SignJWT({client_id:client})
      .setProtectedHeader({alg:"RS256",kid:"one",typ:"at+jwt"}).setIssuer(config.issuer).setAudience(aud)
      .setSubject("user").setIssuedAt().setExpirationTime(expired ? "0s" : "5m").sign(privateKey);
    expect(await verifyAccessToken(await token(config.audience,"app"),config)).toEqual({subject:"alice",app:"reader",owner:false});
    await expect(verifyAccessToken(await token("wrong","app"),config)).rejects.toThrow();
    await expect(verifyAccessToken(await token(config.audience,"other"),config)).rejects.toThrow();
    await expect(verifyAccessToken(await token(config.audience,"app",true),config)).rejects.toThrow();
  });
});
