import test from "node:test";
import assert from "node:assert/strict";
import {diagnoseAdminAuth} from "../src/admin-auth.js";
import {accessJwt,accessFetch,ACCESS_OWNER,ACCESS_DOMAIN,ACCESS_AUD} from "./event-planner/access-fixtures.mjs";

test("verified Access cache never accepts altered, expired or no-longer-allowed tokens",async()=>{
  const token=await accessJwt(),now=Date.now();
  const env={MSF_ADMIN_ENABLED:"true",CF_ACCESS_TEAM_DOMAIN:ACCESS_DOMAIN,
    CF_ACCESS_AUD:ACCESS_AUD,MSF_ADMIN_EMAILS:ACCESS_OWNER};
  const request=t=>new Request("https://example.test/",{headers:{"Cf-Access-Jwt-Assertion":t}});
  const fetchImpl=accessFetch();
  assert.equal(await diagnoseAdminAuth(request(token),env,fetchImpl,now),"ok");
  assert.equal(await diagnoseAdminAuth(request(token),env,fetchImpl,now+1),"ok");
  const parts=token.split(".");
  parts[2]=(parts[2][0]==="A"?"B":"A")+parts[2].slice(1);
  assert.notEqual(await diagnoseAdminAuth(request(parts.join(".")),env,fetchImpl,now+2),"ok");
  assert.notEqual(await diagnoseAdminAuth(request(token),{...env,MSF_ADMIN_EMAILS:"other@example.test"},fetchImpl,now+3),"ok");
  assert.notEqual(await diagnoseAdminAuth(request(token),env,fetchImpl,now+301000),"ok");
});
