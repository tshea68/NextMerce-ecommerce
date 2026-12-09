import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
let src=readFileSync(new URL('../app/api/grid/route.ts',import.meta.url),'utf8').replace(/import \{ NextResponse \} from "next\/server";/,'').replace(/import \{ createClient \} from "@supabase\/supabase-js";/,'').replace(/import \{[\s\S]*?\} from "@\/lib\/grid";/,'');
let calls=[];
let mock=`
const NextResponse={json:(body,init)=>({body,init})};
const enrichProductItemsFromTables=async(s,items)=>items;
const enrichComparisonCounts=async(s,items)=>items;
const groupItemsToCanonicalProducts=items=>items;
const createClient=()=>({
  from(table) {
    const call={table,filters:[]};calls.push(call);
    const qb={then(resolve){return Promise.resolve(resolve({data:[],count:123,error:null}));}};
    for (const method of ['select','gt','eq','in','or','order','range','limit']) qb[method]=(...args)=>{call.filters.push([method,...args]);return qb;};
    return qb;
  },
  async rpc(name, args){calls.push({rpc:name,args});return {data:{parts:[],brands:[],appliances:[]},error:null};}
});
`;
globalThis.calls=calls;
process.env.NEXT_PUBLIC_SUPABASE_URL='https://example.invalid';
process.env.SUPABASE_SERVICE_ROLE_KEY='mock-only';
let js=stripTypeScriptTypes(src,{mode:'transform'});
let {GET}=await import('data:text/javascript;base64,'+Buffer.from(mock+js).toString('base64'));
for (let mode of ['all','orderable','in_stock']) {
  for (let flags of ['count_only=true','meta_only=true','']) {
    calls.length=0;
    const r=await GET(new Request('https://example.invalid/api/grid?condition=new&availability='+mode+'&'+flags));
    assert.equal(r.body.ok,true);
    let q=calls.find(c=>c.table==='parts');
    assert.ok(q, JSON.stringify(calls));
    assert.ok(!calls.some(c=>c.table==='grid_all'),JSON.stringify(calls));
    assert.ok(q.filters.some(f=>f[0]==='gt'&&f[1]==='price'&&f[2]===0));
    assert.ok(q.filters.some(f=>mode==='in_stock'?f[0]==='eq'&&f[1]==='availability_rank'&&f[2]===1:f[0]==='in'&&f[1]==='availability_rank'&&JSON.stringify(f[2])==='[1,2]'),JSON.stringify(q));
  }
}
calls.length=0;
await GET(new Request('https://example.invalid/api/grid?condition=refurb&count_only=true'));
assert.ok(calls.some(c=>c.table==='grid_all'&&c.filters.some(f=>f[0]==='eq'&&f[1]==='is_refurb'&&f[2]===true)));
console.log('PASS: 9 new-only count/metadata/list cases and 1 used-count regression');
