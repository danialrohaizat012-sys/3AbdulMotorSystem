import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const source=ts.transpileModule(readFileSync(new URL('../src/lib/investor-model.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText;
const {investorTotals,investorStatus,investorDate}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const row={capital_amount:500000,purchase_cost:500000,additional_cost:30000,sale_price:600000,sold_on:'2026-12-22',sent_amount:0,received_amount:0};
const stock={status:'sold',price:600000,sold_at:'2026-12-21T17:00:00Z'};
test('subtracts aggregate costs and splits net profit 60/40 in sen',()=>{
 assert.deepEqual(investorTotals(row),{profit:70000,store:42000,investor:28000,expectedSent:570000,remainingStore:42000,settled:false});
});
test('settlement checks both actual transfers, including partial and mismatched amounts',()=>{
 assert.equal(investorStatus(row,stock),'Belum cukup transfer');
 assert.equal(investorStatus({...row,sent_amount:570000,received_amount:20000},stock),'Tunggu pulangan 60%');
 assert.equal(investorStatus({...row,sent_amount:570000,received_amount:42000},stock),'Selesai');
 assert.equal(investorStatus({...row,sent_amount:571000,received_amount:42000},stock),'Semak amaun');
 assert.equal(investorStatus({...row,sent_amount:570000,received_amount:42100},stock),'Semak amaun');
});
test('unsold, loss, reversal, and change to sale price never show false settlement',()=>{
 assert.equal(investorTotals({...row,sale_price:null}),null);
 assert.equal(investorStatus({...row,sale_price:null},stock),'Rekod jualan');
 assert.equal(investorStatus({...row,sale_price:null},{...stock,status:'available'}),'Belum terjual');
 assert.equal(investorStatus({...row,sale_price:520000},{...stock,price:520000}),'Rugi · semakan');
 assert.equal(investorStatus({...row,sent_amount:570000,received_amount:42000},{...stock,status:'available'}),'Semak inventori');
 assert.equal(investorStatus({...row,sent_amount:570000,received_amount:42000},{...stock,price:610000}),'Semak inventori');
});
test('rounding preserves each sen, zero-profit may settle without a return, dates follow Malaysia',()=>{
 const total=investorTotals({...row,sale_price:530003});assert.equal(total.store+total.investor,3);assert.equal(total.store,2);
 assert.equal(investorTotals({...row,sale_price:530000,sent_amount:500000}).settled,true);
 assert.equal(investorDate('2026-12-21T17:00:00Z'),'2026-12-22');
});
