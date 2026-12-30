import { readFile } from "node:fs/promises";
import path from "node:path";

const profilePath = process.argv[2];
if (!profilePath) throw new Error("Usage: node summarize-heap-profile.mjs <profile.heapprofile>");

const profile = JSON.parse(await readFile(profilePath, "utf8"));
if (!profile.head || !Array.isArray(profile.samples)) {
  throw new Error("Input is not a V8 sampling heap profile");
}

const sites = new Map();
let nodeCount = 0;
let sampledBytes = 0;
let sampledObjects = 0;

function visit(node) {
  nodeCount++;
  const frame = node.callFrame || {};
  const bytes = Number(node.selfSize) || 0;
  const objects = Number(node.selfCount) || 0;
  sampledBytes += bytes;
  sampledObjects += objects;
  if (bytes > 0 || objects > 0) {
    const key = [
      frame.url || "",
      frame.functionName || "(anonymous)",
      Number(frame.lineNumber) + 1,
      Number(frame.columnNumber) + 1
    ].join(":");
    const site = sites.get(key) || {
      url: frame.url || "",
      functionName: frame.functionName || "(anonymous)",
      line: Number(frame.lineNumber) + 1,
      column: Number(frame.columnNumber) + 1,
      sampledBytes: 0,
      sampledObjects: 0,
      profileNodes: 0
    };
    site.sampledBytes += bytes;
    site.sampledObjects += objects;
    site.profileNodes++;
    sites.set(key, site);
  }
  for (const child of node.children || []) visit(child);
}

visit(profile.head);
const topAllocationSites = [...sites.values()]
  .sort((a, b) => b.sampledBytes - a.sampledBytes || b.sampledObjects - a.sampledObjects)
  .slice(0, 40);

process.stdout.write(JSON.stringify({
  schema: "maddoxx-v11-v8-heap-profile-summary-v1",
  sourceFile: path.basename(profilePath),
  interpretation: "V8 sampled heap allocation profile; sampled bytes are estimates, not exact allocation totals",
  profileSampleCount: profile.samples.length,
  profileTreeNodeCount: nodeCount,
  sampledBytesInTree: sampledBytes,
  sampledObjectsInTree: sampledObjects,
  topAllocationSites
}, null, 2) + "\n");
