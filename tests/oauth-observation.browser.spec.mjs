import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createSign,generateKeyPairSync} from "node:crypto";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {createServer} from "node:https";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {chromium,webkit} from "playwright";
import worker from "../src/index.js";

const APP_ORIGIN="https://losp-roster-service.deliriousfan7.workers.dev";
const PROVIDER_ORIGIN="https://hydra-public.prod.m3.scopelypv.com";
const domain="losp-observation-test.cloudflareaccess.com",audience="a".repeat(64);
const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
const jwk=publicKey.export({format:"jwk"});jwk.kid="observation-test";jwk.alg="RS256";jwk.use="sig";
const {privateKey:idPrivateKey,publicKey:idPublicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
const idJwk={...idPublicKey.export({format:"jwk"}),kid:"oauth-observation-signing-key",
  alg:"RS256",use:"sig",key_ops:["verify"],ext:true};
const base64=value=>Buffer.from(JSON.stringify(value)).toString("base64url");
function adminAssertion(){
  const now=Math.floor(Date.now()/1000),head=base64({alg:"RS256",kid:jwk.kid,typ:"JWT"});
  const claims=base64({iss:"https://"+domain,aud:[audience],email:"admin@example.test",iat:now-5,exp:now+600});
  const signed=head+"."+claims;
  return signed+"."+createSign("RSA-SHA256").update(signed).end().sign(privateKey).toString("base64url");
}
const idClaims={iss:"https://hydra-public.prod.m3.scopelypv.com/",sub:"private-subject",
  aud:"test-client",iat:Math.floor(Date.now()/1000)-5,exp:Math.floor(Date.now()/1000)+600};
const idInput=base64({alg:"RS256",kid:idJwk.kid,typ:"JWT"})+"."+base64(idClaims);
const idToken=idInput+"."+createSign("RSA-SHA256").update(idInput).end()
  .sign(idPrivateKey).toString("base64url");
const providerCalls=[];
const env={MSF_ADMIN_ENABLED:"true",CF_ACCESS_TEAM_DOMAIN:domain,CF_ACCESS_AUD:audience,
  MSF_ADMIN_EMAILS:"admin@example.test",SCOPELY_CLIENT_ID:"test-client",
  SCOPELY_CLIENT_SECRET:"test-secret",CAPTAIN_ENCRYPTION_KEY_HEX:"c".repeat(64)};
const certDir=mkdtempSync(join(tmpdir(),"losp-oauth-observation-"));
const certPath=join(certDir,"localhost.pem"),keyPath=join(certDir,"localhost-key.pem");
execFileSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes","-keyout",keyPath,
  "-out",certPath,"-days","1","-subj","/CN=localhost",
  "-addext","subjectAltName=DNS:localhost,IP:127.0.0.1"],{stdio:"ignore"});

const originalFetch=globalThis.fetch;
globalThis.fetch=async (input,init={})=>{
  const url=String(input);providerCalls.push(url);
  if(url==="https://"+domain+"/cdn-cgi/access/certs")return Response.json({keys:[jwk]});
  if(url===PROVIDER_ORIGIN+"/.well-known/openid-configuration")return Response.json({
    issuer:"https://hydra-public.prod.m3.scopelypv.com/",
    authorization_endpoint:PROVIDER_ORIGIN+"/oauth2/auth",
    token_endpoint:PROVIDER_ORIGIN+"/oauth2/token",
    jwks_uri:PROVIDER_ORIGIN+"/.well-known/jwks.json",
    response_types_supported:["code"],id_token_signing_alg_values_supported:["RS256"]
  });
  if(url===PROVIDER_ORIGIN+"/.well-known/jwks.json")return Response.json({keys:[idJwk]});
  if(url===PROVIDER_ORIGIN+"/oauth2/token")return Response.json({access_token:"private-access",
    token_type:"Bearer",id_token:idToken});
  throw new Error("Unexpected outbound request");
};

const server=createServer({key:readFileSync(keyPath),cert:readFileSync(certPath)},async(req,res)=>{
  const host=req.headers.host||"",port=host.split(":").at(-1);
  if(req.url.startsWith("/mock-provider")){
    const authorize=new URL(req.url,"http://127.0.0.1");
    const state=authorize.searchParams.get("state");
    res.writeHead(302,{Location:`https://localhost:${port}/oauth/callback?state=${state}&code=synthetic-code`});
    return res.end();
  }
  try{
    const headers=new Headers();
    for(const [name,value] of Object.entries(req.headers))if(value)headers.set(name,Array.isArray(value)?value.join(", "):value);
    const request=new Request(APP_ORIGIN+req.url,{method:req.method,headers});
    const response=await worker.fetch(request,env);
    const outputHeaders=new Headers(response.headers);
    const location=outputHeaders.get("location");
    if(location?.startsWith(PROVIDER_ORIGIN+"/oauth2/auth")){
      const authorize=new URL(location);
      outputHeaders.set("Location",`https://127.0.0.1:${port}/mock-provider${authorize.search}`);
    }else if(location?.startsWith(APP_ORIGIN)){
      outputHeaders.set("Location",location.replace(APP_ORIGIN,`https://localhost:${port}`));
    }
    const setCookies=response.headers.getSetCookie();
    const body=await response.arrayBuffer();
    const outgoing={};for(const [name,value] of outputHeaders)if(!["content-length","transfer-encoding"].includes(name.toLowerCase()))outgoing[name]=value;
    if(setCookies.length)outgoing["Set-Cookie"]=setCookies;
    res.writeHead(response.status,outgoing);res.end(Buffer.from(body));
  }catch{
    res.writeHead(500,{"Cache-Control":"no-store"});res.end("test harness error");
  }
});

try{
  await new Promise(resolve=>server.listen(0,"0.0.0.0",resolve));
  const port=server.address().port;
  const browsers=process.env.BROWSER==="chromium"?[["chromium",chromium]]:
    process.env.BROWSER==="webkit"?[["webkit",webkit]]:[["chromium",chromium],["webkit",webkit]];
  for(const [name,type] of browsers){
    const callsBefore=providerCalls.length;
    const browser=await type.launch({headless:true});
    try{
      const context=await browser.newContext({ignoreHTTPSErrors:true,
        extraHTTPHeaders:{"Cf-Access-Jwt-Assertion":adminAssertion()}});
      const page=await context.newPage();
      const response=await page.goto(`https://localhost:${port}/admin/login/oauth-observation`);
      assert.equal(response.status(),200,`${name} diagnostic response`);
      assert.match(await response.text(),/Afficher le diagnostic/);
      await page.getByRole("link",{name:"Afficher le diagnostic"}).click();
      const payload=JSON.parse(await page.locator("body").innerText());
      assert.equal(payload.status,"observed");
      assert.equal(payload.oauthObservation.idTokenReceived,"yes");
      assert.equal(payload.oauthObservation.issuerPresent,true);
      assert.equal(payload.oauthObservation.subjectPresent,true);
      assert.equal(payload.oauthObservation.algorithm,"RS256");
      assert.equal(payload.oauthObservation.cryptographicallyVerified,true);
      assert.equal(payload.oauthObservation.verificationStatus,"verified");
      assert.equal(payload.oauthObservation.issuerAudienceTimeValid,true);
      assert.equal(payload.oauthObservation.identityAvailable,
        "claims-cryptographically-verified-not-mapped-to-msf");
      assert.equal(payload.oauthObservation.stability,"not-verifiable");
      assert.doesNotMatch(JSON.stringify(payload),/private-subject|private-issuer|private-audience|private-access/);
      const cookies=await context.cookies(`https://localhost:${port}`);
      assert.equal(cookies.some(cookie=>cookie.name.startsWith("__Host-losp_oidc_observation")),false,
        `${name} consumes both one-use cookies`);
      const currentCalls=providerCalls.slice(callsBefore);
      assert.equal(currentCalls.filter(url=>url.includes("/oauth2/token")).length,1);
      assert.equal(currentCalls.filter(url=>url.includes("/.well-known/")).length,2);
      assert.equal(currentCalls.some(url=>/\/(player|roster|inventory)\/v1\//.test(url)),false,
        `${name} made no player-data request`);
      console.log(`${name}: normal OAuth redirect, safe indicators, Access gate and one-use cookie passed`);
    }finally{await browser.close();}
  }
}finally{
  server.close();globalThis.fetch=originalFetch;rmSync(certDir,{recursive:true,force:true});
}
