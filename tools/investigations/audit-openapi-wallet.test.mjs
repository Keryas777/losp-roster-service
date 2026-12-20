import test from "node:test";
import assert from "node:assert/strict";
import { audit } from "./audit-openapi-wallet.mjs";
test("separates candidate names from evidence", () => {
  const result=audit({info:{version:"fixture"},paths:{
    "/player/v1/inventory":{get:{tags:["inventory"],responses:{"200":{$ref:"#/components/schemas/ItemQuantity"}}}},
    "/game/v1/items":{get:{}}
  },components:{schemas:{ItemQuantity:{properties:{quantity:{},item:{}}},Wallet:{properties:{balance:{}}}}}});
  assert.equal(result.routes.length,1);
  assert.deepEqual(result.routes[0].methods[0].responseRefs,["#/components/schemas/ItemQuantity"]);
  assert.deepEqual(result.candidateRoutes,[]);
  assert.deepEqual(result.candidateSchemas,[{name:"Wallet",fields:["balance"]}]);
});
test("rejects incomplete input",()=>assert.throws(()=>audit({})));
