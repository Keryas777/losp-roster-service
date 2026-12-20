#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import {auditRecipeGraph} from "./msf-recipe-graph.mjs";
const directory = process.argv[2] || "public/msf-reference/v1";
const records = {};
for (let i=0;i<64;i++) {
  const file = "items-" + i.toString(16).padStart(2,"0") + ".json";
  Object.assign(records, JSON.parse(await fs.readFile(path.join(directory,file),"utf8")));
}
const report = auditRecipeGraph(records);
console.log(JSON.stringify(report,null,2));
if (report.mismatched.length || report.incomplete.length || report.cycles.length || report.unknown.length)
  process.exitCode = 1;
