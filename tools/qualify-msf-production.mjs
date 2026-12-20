// Read-only production smoke test. Never sends credentials or follows Access redirects.
import assert from "node:assert/strict";
const origin = "https://losp-roster-service.deliriousfan7.workers.dev";
const options = {redirect:"manual", signal:AbortSignal.timeout(20000), cache:"no-store"};
const response = await fetch(origin + "/msf-reference/v1/items-15.json", options);
assert.equal(response.status, 200, "Public reference shard unavailable");
const records = await response.json();
const recipe = records.GEAR_PURPLE_MYSTIC_FOCUS_MAT;
assert.ok(recipe?.directCost?.length, "Intermediate recipe absent");
assert.equal(recipe.sources?.itemRecipe?.path, "/game/v1/items/GEAR_PURPLE_MYSTIC_FOCUS_MAT");
const admin = await fetch(origin + "/admin/scopely-explorer", options);
assert.ok([302,303,307,308,401,403].includes(admin.status), "Admin route is not protected");
console.log(JSON.stringify({referenceStatus:response.status,recipePresent:true,adminStatus:admin.status}));
