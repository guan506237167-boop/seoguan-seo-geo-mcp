// Original Node implementation of the existing SEOGuan offline review rules.
// No network, filesystem, telemetry, credentials, or shell execution.
function text(value, name, optional = false) {
  if (optional && value === undefined) return '';
  if (typeof value !== 'string' || value.length > 4096) throw new Error(`${name} must be a string of at most 4096 characters`);
  return value;
}

function objects(rows) {
  if (!Array.isArray(rows) || rows.length > 1000) throw new Error('rows must be an array of at most 1000 objects');
  for (const row of rows) if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('Each row must be an object');
}

export function normalizeUrl(raw, rootSlash = false) {
  text(raw, 'url');
  const trimmed = raw.trim();
  if (/[\s\u0000-\u001f\u007f\\]/u.test(trimmed)) throw new Error('URL contains whitespace, controls or backslashes');
  const parts = /^(https?):\/\/([^/?#]+)([^?#]*)(\?[^#]*)?(#.*)?$/iu.exec(trimmed);
  if (!parts || parts[2].includes('@')) throw new Error('Expected absolute HTTP(S) URL without credentials');
  const authority = new URL(`${parts[1].toLowerCase()}://${parts[2]}/`);
  if (!authority.hostname || authority.username || authority.password) throw new Error('Invalid URL authority');
  // WHATWG URL is used only for authority validation; preserve path/query/fragment bytes.
  const path = parts[3] || (rootSlash ? '/' : '');
  return `${authority.protocol}//${authority.host}${path}${parts[4] || ''}${parts[5] || ''}`;
}

export function organizeSources(rows) {
  objects(rows);
  const groups = new Map(), invalid = [];
  const allowed = ['record_id', 'platform', 'question_id', 'url', 'location', 'title', 'source_type'];
  rows.forEach((raw, i) => {
    const rowNumber = i + 1;
    const fields = Object.fromEntries(allowed.filter(k => Object.hasOwn(raw, k)).map(k => [k, text(raw[k], k)]));
    let url;
    try { url = normalizeUrl(fields.url); }
    catch (error) { invalid.push({row: rowNumber, raw_url: fields.url ?? null, error: error.message}); return; }
    const identity = ['record_id', 'platform', 'question_id', 'location'].map(k => (fields[k] || '').trim());
    const complete = identity.every(Boolean);
    const key = JSON.stringify([...identity, url, complete ? null : rowNumber]);
    if (!groups.has(key)) groups.set(key, {
      ...fields, normalized_url: url, host: new URL(url).hostname,
      source_rows: [], raw_urls: [], original_rows: [], metadata_conflicts: {}, provenance_complete: complete
    });
    const entry = groups.get(key);
    for (const k of allowed.filter(k => k !== 'url' && Object.hasOwn(fields, k))) {
      if (entry[k] !== fields[k]) {
        const values = entry.metadata_conflicts[k] ||= [entry[k] ?? null];
        if (!values.includes(fields[k])) values.push(fields[k]);
      }
    }
    entry.source_rows.push(rowNumber); entry.raw_urls.push(fields.url);
    entry.original_rows.push({row: rowNumber, fields});
  });
  const result = [...groups.values()];
  return {
    rows: result, unique_urls: [...new Set(result.map(r => r.normalized_url))].sort(), invalid,
    counts: {input_rows: rows.length, provenance_rows: result.length, unique_urls: new Set(result.map(r => r.normalized_url)).size, invalid_rows: invalid.length},
    network_checked: false, content_verified: false,
    interpretation: 'Rows are source observations, not unique people or validated citations. Different answers and locations remain separate. URL query and fragment are preserved.'
  };
}

export function auditRedirects(rows, inventory) {
  objects(rows);
  if (inventory !== undefined && (!Array.isArray(inventory) || inventory.length > 1000)) throw new Error('inventory must contain at most 1000 URL strings');
  const graph = new Map(), destinations = new Map(), pairs = new Set(), issues = [], original_rows = [];
  rows.forEach((raw, i) => {
    const rawOld = text(raw.old_url, 'old_url'), rawNew = text(raw.new_url, 'new_url');
    let old, dest;
    try { old = normalizeUrl(rawOld, true); dest = normalizeUrl(rawNew, true); }
    catch (error) { issues.push({type: 'invalid_url', row: i + 1, old_url: rawOld, new_url: rawNew, error: error.message}); return; }
    original_rows.push({row: i + 1, old_url: rawOld, new_url: rawNew, normalized_old_url: old, normalized_new_url: dest});
    const pair = JSON.stringify([old, dest]);
    if (pairs.has(pair)) issues.push({type: 'duplicate_row', row: i + 1, old_url: old, new_url: dest});
    pairs.add(pair);
    if (!graph.has(old)) graph.set(old, new Set()); graph.get(old).add(dest);
    if (!destinations.has(dest)) destinations.set(dest, new Set()); destinations.get(dest).add(old);
    if (old === dest) issues.push({type: 'self_mapping', old_url: old});
  });
  for (const [old, targets] of graph) if (targets.size > 1) issues.push({type: 'conflicting_targets', old_url: old, targets: [...targets].sort()});
  for (const [dest, sources] of destinations) if (sources.size > 1) issues.push({type: 'many_to_one_review', new_url: dest, sources: [...sources].sort()});
  const complete = new Set();
  for (const [start, targets] of graph) {
    const target = targets.size === 1 ? [...targets][0] : null;
    if (target !== null && target !== start && graph.has(target)) issues.push({type: 'redirect_chain', old_url: start, intermediate: target});
    if (complete.has(start)) continue;
    const path = [], positions = new Map(); let current = start;
    while (graph.has(current) && graph.get(current).size === 1 && !complete.has(current)) {
      if (positions.has(current)) {
        const cycle = path.slice(positions.get(current));
        if (cycle.length > 1) issues.push({type: 'cycle', urls: [...cycle, current]});
        break;
      }
      positions.set(current, path.length); path.push(current); current = [...graph.get(current)][0];
    }
    path.forEach(p => complete.add(p));
  }
  if (inventory !== undefined) for (const raw of new Set(inventory)) {
    text(raw, 'inventory URL');
    try { if (!graph.has(normalizeUrl(raw, true))) issues.push({type: 'unmapped_old_url', old_url: raw}); }
    catch { issues.push({type: 'invalid_inventory_url', old_url: raw}); }
  }
  return {counts: {input_rows: rows.length, unique_pairs: pairs.size, old_urls: graph.size, issues: issues.length}, issues, original_rows,
    inventory_checked: inventory !== undefined, live_redirects_checked: false, destination_status: 'unverified',
    interpretation: 'Offline mapping review only. Many-to-one requires editorial review; no live HTTP, index or deployment claim.'};
}

const urlField = {type: 'string', maxLength: 4096};
export const TOOLS = [
  {name: 'audit_redirect_mapping', title: 'SEO URL映射检查', description: 'Check user-provided old/new URL rows offline for loops, chains, conflicts and omissions. Does not visit URLs or configure redirects.',
   inputSchema: {type: 'object', properties: {rows: {type: 'array', maxItems: 1000, items: {type: 'object', properties: {old_url: urlField, new_url: urlField}, required: ['old_url','new_url'], additionalProperties: false}}, inventory: {type: 'array', maxItems: 1000, items: urlField}}, required: ['rows'], additionalProperties: false},
   annotations: {readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false}},
  {name: 'organize_geo_sources', title: 'GEO引用网址整理', description: 'Normalize and deduplicate supplied source records while preserving answer/platform/question/location provenance, query strings and fragments. No network access; does not verify ownership or recommendation.',
   inputSchema: {type: 'object', properties: {rows: {type: 'array', maxItems: 1000, items: {type: 'object', properties: Object.fromEntries(['record_id','platform','question_id','url','location','title','source_type'].map(k => [k,urlField])), required: ['url'], additionalProperties: false}}}, required: ['rows'], additionalProperties: false},
   annotations: {readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false}}
];

export function callTool(name, args) {
  try {
    if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('Expected an argument object');
    const result = name === 'audit_redirect_mapping' ? auditRedirects(args.rows, args.inventory)
      : name === 'organize_geo_sources' ? organizeSources(args.rows) : null;
    if (result === null) throw new Error('Unknown tool');
    const serialized = JSON.stringify(result);
    if (Buffer.byteLength(serialized) > 2_000_000) throw new Error('Result exceeds 2 MB; split the input into smaller batches');
    return {content: [{type: 'text', text: serialized}], structuredContent: result};
  } catch (error) {
    return {isError: true, content: [{type: 'text', text: `Input could not be processed: ${error.message}`} ]};
  }
}
