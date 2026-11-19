import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeUrl, organizeSources, auditRedirects, callTool } from '../lib.mjs';

test('URL identity keeps path case, parameters, fragment, encoded and dot segments', () => {
  assert.equal(normalizeUrl('HTTPS://EXAMPLE.com:443/A/../B%2f?lang=en#part'), 'https://example.com/A/../B%2f?lang=en#part');
  assert.notEqual(normalizeUrl('https://example.com?a=1'),normalizeUrl('https://example.com?a=2'));
  assert.equal(normalizeUrl('https://example.com'), 'https://example.com');
  assert.equal(normalizeUrl('https://example.com',true), 'https://example.com/');
});
test('reject credentials, relative URLs, whitespace, invalid ports and script URLs', () => {
  for (const url of ['https://a:b@example.com','https://@example.com','/a','javascript:alert(1)','https://a.example/one two','https://a.example:99999','https://a.example\\private']) assert.throws(()=>normalizeUrl(url));
});
test('source duplicates retain original evidence and differing metadata', () => {
  const a={record_id:'R1',platform:'doubao',question_id:'Q1',location:'source_panel',url:'https://EXAMPLE.com/a',title:'First'};
  const input=[a,{...a,url:'https://example.com/a',title:'Second'},{...a,record_id:'R2',platform:'yuanbao'},{...a,url:'https://example.com/a?lang=en'},{...a,url:'not-a-url'}];
  const original=JSON.stringify(input);const r=organizeSources(input);
  assert.equal(JSON.stringify(input),original);assert.equal(r.rows.length,3);assert.equal(r.unique_urls.length,2);assert.equal(r.invalid.length,1);
  assert.deepEqual(r.rows[0].source_rows,[1,2]);assert.deepEqual(r.rows[0].metadata_conflicts.title,['First','Second']);
  assert.equal(r.network_checked,false);assert.equal(r.content_verified,false);
});
test('missing provenance stays separate; body and source panel stay separate', () => {
  const a={url:'https://example.com/a'};
  assert.equal(organizeSources([a,a]).rows.length,2);
  const b={...a,record_id:'R1',question_id:'Q1',platform:'p',location:'body'};
  assert.equal(organizeSources([b,{...b,location:'source_panel'}]).rows.length,2);
});
test('redirect cycles, conflicts, omissions, duplicates and many-to-one are reported', () => {
  const p=x=>'https://example.com/'+x;
  const rows=[['a','b'],['b','a'],['c','d'],['c','e'],['d','e'],['a','b'],['self','self']].map(([a,b])=>({old_url:p(a),new_url:p(b)}));
  const r=auditRedirects(rows,[p('a'),p('missing'),'bad']);const types=new Set(r.issues.map(x=>x.type));
  for(const t of ['cycle','redirect_chain','conflicting_targets','unmapped_old_url','invalid_inventory_url','duplicate_row','self_mapping','many_to_one_review'])assert.ok(types.has(t),t);
  assert.equal(r.live_redirects_checked,false);assert.equal(r.destination_status,'unverified');
});
test('valid mapping is not a live deployment claim and inventory absence remains explicit', () => {
  const r=auditRedirects([{old_url:'https://EXAMPLE.com:443',new_url:'https://example.com/new'}]);
  assert.equal(r.issues.length,0);assert.equal(r.inventory_checked,false);assert.equal(r.original_rows[0].normalized_old_url,'https://example.com/');
});
test('malformed input and unknown tool produce a tool error rather than a fabricated report', () => {
  for(const [name,args] of [['unknown',{}],['audit_redirect_mapping',{rows:[{}]}],['organize_geo_sources',{rows:'bad'}],['organize_geo_sources',{rows:Array(1001).fill({})}]])assert.equal(callTool(name,args).isError,true);
});
test('long linear mapping is bounded and can be processed without recursive overflow', () => {
  const rows=Array.from({length:1000},(_,i)=>({old_url:`https://example.com/${i}`,new_url:`https://example.com/${i+1}`}));
  const r=auditRedirects(rows);assert.equal(r.counts.old_urls,1000);assert.equal(r.issues.filter(x=>x.type==='cycle').length,0);
});
