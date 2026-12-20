import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

function refs(value, found = new Set()) {
  if (!value || typeof value !== "object") return [...found];
  if (typeof value.$ref === "string" && value.$ref.startsWith("#/components/schemas/")) found.add(value.$ref);
  for (const child of Object.values(value)) refs(child, found);
  return [...found];
}
const interest = /balance|currenc|wallet|resource|econom|entitlement/i;
export function audit(spec) {
  if (!spec || !spec.paths || !spec.components?.schemas) throw new Error("OpenAPI incomplet");
  const routes = Object.entries(spec.paths).filter(([p]) => p.startsWith("/player/v1/"))
    .map(([path, ops]) => ({
      path,
      methods: Object.entries(ops).filter(([k]) => ["get","post","put","patch","delete"].includes(k))
        .map(([method, op]) => ({method, tags:op.tags ?? [],
          responseRefs:refs(op.responses)}))
    }));
  const schemas = Object.entries(spec.components.schemas).flatMap(([name,schema]) => {
    const fields = Object.keys(schema.properties ?? {}).filter(k => interest.test(k));
    return interest.test(name) || fields.length ? [{name,fields}] : [];
  });
  return {version:spec.info?.version ?? null, routes,
    candidateRoutes:routes.filter(r => interest.test(r.path)), candidateSchemas:schemas,
    caution:"Correspondance textuelle uniquement, aucune preuve de solde personnel."};
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) {console.error("Usage: node audit-openapi-wallet.mjs msf-api.json"); process.exit(2);}
  console.log(JSON.stringify(audit(JSON.parse(await readFile(process.argv[2],"utf8"))),null,2));
}
