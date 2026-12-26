import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const transpile=name=>ts.transpileModule(readFileSync(new URL('../src/lib/'+name+'.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText;
const uri=code=>'data:text/javascript;base64,'+Buffer.from(code).toString('base64');
const source=transpile('admin-navigation').replace("'./staff'",JSON.stringify(uri(transpile('staff'))));
const {adminLinks,posTabForHash,activeSection,posTabs,posTabHash}=await import(uri(source));
const owner={id:'owner',role:'owner',enabled:true,must_change_password:false,permissions:{}};
const staff={...owner,role:'both',permissions:{inventory_edit:true,pos_sell:true}};
test('owner has all main links, staff receives only permitted operational links',()=>{
 assert.ok(adminLinks(owner).some(l=>l.id==='accounting'));
 assert.ok(adminLinks(owner).some(l=>l.id==='staff'));
 const ids=adminLinks(staff).map(l=>l.id);
 assert.deepEqual(ids,['dashboard','inventory','vehicles','garage','sales','attendance','leave','catalogue']);
 assert.equal(adminLinks({...staff,permissions:{...staff.permissions,accounting_view:true}}).find(l=>l.id==='accounting').href,'#accounting');
});
test('POS opens motor sales for authorised staff and honours legacy and explicit deep links',()=>{
 assert.equal(posTabForHash('#pos',owner),'vehicles');
 assert.equal(posTabForHash('#pos?service=1',staff),'garage');
 assert.equal(posTabForHash('#pos?tab=sales',staff),'sales');
 assert.equal(posTabForHash('#pos?sale=12',staff),'sales');
 assert.equal(activeSection('#pos?tab=vehicles',owner),'vehicles');
 assert.equal(activeSection('#pos?service=1',owner),'garage');
 assert.equal(posTabHash('garage'),'#pos?service=1');
});
test('staff without inventory edit cannot open vehicle sales and managers retain advanced options',()=>{
 const cashier={...staff,role:'garage',permissions:{pos_sell:true}};
 assert.equal(posTabForHash('#pos?tab=vehicles',cashier),'garage');
 assert.ok(!posTabs(cashier).includes('vehicles'));
 const manager={...staff,permissions:{pos_manage:true}};
 assert.deepEqual(posTabs(manager),['sales','products']);
 assert.equal(posTabForHash('#pos?service=1',manager),'sales');
 assert.equal(adminLinks({...staff,enabled:false}).filter(l=>l.id!=='catalogue').length,0);
});

test('annual leave is available without POS or accounting rights',()=>{
 const basic={...staff,permissions:{}};
 assert.equal(adminLinks(basic).find(l=>l.id==='leave').href,'#leave');
 assert.equal(activeSection('#leave',basic),'leave');
 assert.equal(adminLinks({...basic,must_change_password:true}).some(l=>l.id==='leave'),false);
});
test('attendance is available to active staff without POS rights',()=>{
 const user={role:'garage',enabled:true,permissions:{},must_change_password:false};
 assert.equal(adminLinks(user).find(x=>x.id==='attendance').href,'#attendance');
 assert.equal(activeSection('#attendance',user),'attendance');
 assert.ok(!adminLinks({...user,enabled:false}).some(x=>x.id==='attendance'));
});
test('attendance login screen does not mount the scanner before profile verification',()=>{
 const app=readFileSync(new URL('../src/main.tsx',import.meta.url),'utf8');
 const login=app.slice(app.indexOf('AKSES ADMIN'));
 assert.match(login,/Kehadiran Staf/);
 assert.doesNotMatch(login,/<Attendance\b|profile!\.id/);
 assert.equal(app.match(/<Attendance\b/g)?.length,1);
});
test('staff start on their own dashboard even without POS access',()=>{
 const basic={...staff,permissions:{},role:'garage'};
 assert.equal(adminLinks(basic)[0].label,'Dashboard Saya');
 assert.equal(adminLinks(basic)[0].href,'#dashboard');
 assert.ok(!adminLinks({...basic,enabled:false}).some(x=>x.id==='dashboard'));
 assert.equal(adminLinks(owner)[0].label,'Dashboard');
});
test('single operation roles cannot open the other counter via links or hashes',()=>{
 const motor={...staff,role:'inventory',permissions:{...staff.permissions,pos_manage:true}};
 const garage={...staff,role:'garage'};
 assert.deepEqual(posTabs(motor),['vehicles','sales']);
 assert.deepEqual(posTabs(garage),['garage','sales','shift']);
 assert.equal(posTabForHash('#pos?service=1',motor),'vehicles');
 assert.equal(posTabForHash('#pos?tab=vehicles',garage),'garage');
 assert.ok(!adminLinks(motor).some(l=>l.id==='garage'));
 assert.ok(!adminLinks(garage).some(l=>['inventory','vehicles','purchases'].includes(l.id)));
});
