// Audit direct recipe trees against the independently archived flat costs.
export function auditRecipeGraph(records) {
  const memo = new Map(), visiting = new Set(), cycles = new Set(), unknown = new Set();
  const valid = id => typeof id === "string" && /^[A-Za-z0-9_-]{1,180}$/.test(id);
  const currency = id => id === "SC" || id === "HC" || /^ISO8-TIER-.*-CURRENCY$/.test(id);
  function add(map, id, n) {
    if (!valid(id) || !Number.isSafeInteger(n) || n < 0) throw Error("Invalid cost");
    const total = (map.get(id) || 0) + n;
    if (!Number.isSafeInteger(total)) throw Error("Cost overflow");
    map.set(id, total);
  }
  function expand(id) {
    if (visiting.has(id)) { cycles.add(id); return null; }
    if (memo.has(id)) return memo.get(id);
    const record = records[id];
    if (!record) { unknown.add(id); return null; }
    if (!record.directCost?.length) {
      if (!record.listedAsFlatMaterial && !currency(id)) { unknown.add(id); return null; }
      return new Map([[id, 1]]);
    }
    visiting.add(id);
    const result = new Map();
    let complete = true;
    for (const [child, quantity] of record.directCost) {
      if (!valid(child) || !Number.isSafeInteger(quantity) || quantity < 0) throw Error("Invalid cost");
      if (!quantity) continue;
      const parts = expand(child);
      if (!parts) { complete = false; continue; }
      for (const [leaf, count] of parts) add(result, leaf, count * quantity);
    }
    visiting.delete(id);
    const value = complete ? result : null;
    memo.set(id, value);
    return value;
  }
  const result = {direct:0, flat:0, matched:0, mismatched:[], incomplete:[], cycles:[], unknown:[]};
  for (const [id, record] of Object.entries(records)) {
    if (!record.directCost?.length) continue;
    result.direct++;
    if (!record.flatCost?.length) continue;
    result.flat++;
    const expanded = expand(id), flat = new Map();
    for (const [child, quantity] of record.flatCost) add(flat, child, quantity);
    if (!expanded) { result.incomplete.push(id); continue; }
    if ([...new Set([...expanded.keys(), ...flat.keys()])].some(k => (expanded.get(k)||0)!==(flat.get(k)||0)))
      result.mismatched.push(id);
    else result.matched++;
  }
  result.cycles = [...cycles]; result.unknown = [...unknown];
  return result;
}
