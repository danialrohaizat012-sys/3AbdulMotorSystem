import {supabase,getStaff} from './supabase';
import {RequestCache} from './request-cache';
import {preparePhoto} from './photo';
import {loadStockNumbers} from './records';
export type AccountingKind='income'|'expense'|'capital'|'drawings'|'transfer'|'adjustment';
export type CashAccount=string;
export type AccountingEntry={source_key:string;source_id:number;source:'Manual'|'Inventori'|'Garaj'|'POS';entry_date:string;kind:AccountingKind;amount:number;account_id:CashAccount|null;to_account_id:CashAccount|null;category:string;description:string;counterparty:string;reference:string;note:string;created_at:string;created_by:string;vehicle_id:number|null;stock_no?:number|null;job_id:number|null;reversal_of:number|null;voided:boolean;reviewed:boolean;version:number;receipt_count:number;fee_amount?:number;settled_on?:string|null;received_on?:string|null;receipt_exemption?:string;cost_scope?:string;payment_method?:string};
export type AccountingAccount={id:CashAccount;name:string;opening_balance:number|null;opening_on:string|null;balance:number|null;account_type:'cash'|'bank'|'ewallet';bank_name:string;account_number:string;active:boolean;version:number;has_activity?:boolean};
export type Reconciliation={id:string;account_id:string;statement_on:string;statement_balance:number;system_balance:number|null;difference:number|null;note:string};
export type AccountingSnapshot={asOf:string;accounts:AccountingAccount[];summary:{income:number;expense:number;net:number;capital:number;drawings:number;refunds:number;adjustments:number;fees:number};unassignedTotal:number;unassignedCount:number;pendingCount:number;unmatched?:AccountingEntry[];reconciliations:Reconciliation[];audit:{id:number;table_name:string;record_key:string;action:string;actor:string;created_at:string}[]};
export type AccountingData={entries:AccountingEntry[];snapshot:AccountingSnapshot};
export type EntryInput={date:string;kind:AccountingKind;amount:number;account:CashAccount;toAccount?:CashAccount;category:string;description:string;counterparty:string;reference:string;note:string;vehicleId?:number;jobId?:number;costScope?:string};
export {expenseCategories,kindLabels,todayKL,entryMovement,needsAttention,parseMoney,accountingCsv} from './accounting-model';
function client(){if(!supabase)throw Error('Sistem belum tersedia.');return supabase}
function message(error:{code?:string;message?:string}){return error.code==='P0001'?error.message||'Semak transaksi.':'Operasi Accounting gagal. Semak akses dan cuba semula.'}
const cache=new RequestCache<AccountingData>(30_000);window.addEventListener('3am-operations-changed',()=>cache.clear());
supabase?.auth.onAuthStateChange(()=>cache.clear());
export async function loadAccounting(month:string,force=false){if(force)cache.clear();if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('Bulan tidak sah.');return cache.get(month,async()=>{
 const {data:snapshot,error}=await client().rpc('accounting_snapshot',{p_month:month+'-01'});if(error)throw Error(message(error));
 const entries:AccountingEntry[]=[];for(let offset=0;;offset+=200){const {data,error}=await client().rpc('accounting_feed_v2',{p_month:month+'-01',p_before:snapshot.asOf}).range(offset,offset+199);if(error)throw Error(message(error));entries.push(...(data as AccountingEntry[]));if(data.length<200)break;}
 const numbers=await loadStockNumbers(entries.filter(e=>e.cost_scope&&e.vehicle_id).map(e=>e.vehicle_id!));
 return {snapshot:snapshot as AccountingSnapshot,entries:entries.map(e=>e.vehicle_id?{...e,stock_no:numbers.get(e.vehicle_id)}:e)};
})}
export async function postEntry(requestId:string,input:EntryInput){const {data,error}=await client().rpc('accounting_post',{p_request:requestId,p_data:input});if(error)throw Error(message(error));cache.clear();window.dispatchEvent(new Event('3am-operations-changed'));return data as number}
export async function reverseEntry(e:AccountingEntry,requestId:string,date:string,reason:string){if(e.source!=='Manual')throw Error('Refund pelanggan perlu direkodkan melalui rekod Inventori atau Garage asal.');const {data,error}=await client().rpc('accounting_reverse',{p_id:e.source_id,p_request:requestId,p_date:date,p_reason:reason});if(error)throw Error(message(error));cache.clear();window.dispatchEvent(new Event('3am-operations-changed'));return data as number}
export async function annotateEntry(e:AccountingEntry,account:CashAccount|null,reviewed:boolean,reason:string,settled:string|null,fee:number,exemption:string){const {error}=await client().rpc('accounting_review',{p_key:e.source_key,p_version:e.version,p_account:e.source==='Manual'?null:account,p_reviewed:reviewed,p_reason:reason,p_settled:settled,p_fee:fee,p_exemption:exemption});if(error)throw Error(message(error));cache.clear();window.dispatchEvent(new Event('3am-operations-changed'))}
export async function saveAccount(input:Pick<AccountingAccount,'id'|'name'|'account_type'|'bank_name'|'account_number'|'active'>,version?:number){input={...input,name:input.name.trim(),bank_name:input.bank_name.trim(),account_number:input.account_number.trim()};if(input.name.length<2)throw Error('Isi nama akaun sekurang-kurangnya 2 aksara.');let q=version===undefined?client().from('accounting_accounts').upsert(input,{onConflict:'id',ignoreDuplicates:true}):client().from('accounting_accounts').update(input).eq('id',input.id).eq('version',version);const {data,error}=await q.select('id');if(error)throw Error(message(error));if(!data?.length){if(version!==undefined)throw Error('Akaun telah berubah. Muat semula.');const {data:existing,error:readError}=await client().from('accounting_accounts').select('id,name,account_type,bank_name,account_number,active').eq('id',input.id).single();if(readError||Object.entries(input).some(([key,value])=>existing[key as keyof typeof existing]!==value))throw Error('Akaun belum dapat disahkan. Muat semula.')}cache.clear();window.dispatchEvent(new Event('3am-operations-changed'))}
export async function saveReconciliation(id:string,account:string,date:string,balance:number,note:string){const input={id,account_id:account,statement_on:date,statement_balance:balance,note,created_by:(await getStaff())?.id};const {data,error}=await client().from('accounting_reconciliations').upsert(input,{onConflict:'id',ignoreDuplicates:true}).select('id');if(error)throw Error(message(error));if(!data?.length){const {data:existing}=await client().from('accounting_reconciliations').select('account_id,statement_on,statement_balance,note').eq('id',id).single();if(!existing||existing.account_id!==account||existing.statement_on!==date||existing.statement_balance!==balance||existing.note!==note)throw Error('Semakan belum dapat disahkan. Muat semula.')}cache.clear();window.dispatchEvent(new Event('3am-operations-changed'))}
export async function configureAccount(id:CashAccount,balance:number,date:string){const {data,error}=await client().from('accounting_accounts').update({opening_balance:balance,opening_on:date}).eq('id',id).is('opening_on',null).select('id').maybeSingle();if(error)throw Error(message(error));if(!data)throw Error('Baki awal telah ditetapkan oleh pengguna lain. Muat semula.');cache.clear();window.dispatchEvent(new Event('3am-operations-changed'))}
export type Receipt={id:string;storage_path:string;original_name:string;created_at:string};
export async function loadReceipts(key:string){const {data,error}=await client().from('accounting_receipts').select('id,storage_path,original_name,created_at').eq('source_key',key).order('created_at');if(error)throw Error(message(error));return data as Receipt[]}
export async function uploadReceipt(key:string,file:File){const staff=await getStaff();if(staff?.role!=='owner')throw Error('Akses owner diperlukan.');let blob:Blob;
 if(file.type==='application/pdf'){if(file.size>2*1024*1024||file.size===0)throw Error('PDF mesti di bawah 2 MB.');if(new TextDecoder().decode(await file.slice(0,5).arrayBuffer())!=='%PDF-')throw Error('Fail PDF tidak sah.');blob=file}else blob=await preparePhoto(file);
 const extension=blob.type==='application/pdf'?'pdf':blob.type==='image/webp'?'webp':'jpg';const path=staff.id+'/'+crypto.randomUUID()+'.'+extension;
 const {error}=await client().storage.from('accounting-receipts').upload(path,blob,{upsert:false,contentType:blob.type,cacheControl:'3600'});if(error)throw Error('Resit gagal dimuat naik. Cuba semula.');
 const {error:attachError}=await client().from('accounting_receipts').insert({source_key:key,storage_path:path,original_name:file.name.slice(0,180)||'Resit',created_by:staff.id});if(attachError){const {data:attached}=await client().from('accounting_receipts').select('id').eq('storage_path',path).maybeSingle();if(!attached){await client().storage.from('accounting-receipts').remove([path]);throw Error('Resit belum dapat dilampirkan. Transaksi asal kekal. Cuba lampir semula.')}}cache.clear();window.dispatchEvent(new Event('3am-operations-changed'))}
export async function openReceipt(path:string){const {data,error}=await client().storage.from('accounting-receipts').createSignedUrl(path,120);if(error)throw Error('Resit tidak dapat dibuka.');return data.signedUrl}

export type ReceiptDraft={id:string;storage_path:string;original_name:string;created_at:string};
export async function loadReceiptInbox(){
 const {data,error}=await client().from('accounting_receipt_inbox').select('id,storage_path,original_name,created_at').order('created_at',{ascending:false});
 if(error)throw Error('Senarai resit belum dapat dimuatkan.');
 return data as ReceiptDraft[];
}
export async function captureReceipt(file:File){
 const staff=await getStaff();
 if(staff?.role!=='owner')throw Error('Akses owner diperlukan.');
 const blob=await preparePhoto(file);
 const id=crypto.randomUUID();
 const path=staff.id+'/'+id+(blob.type==='image/webp'?'.webp':'.jpg');
 const {error}=await client().storage.from('accounting-receipts').upload(path,blob,{contentType:blob.type});
 if(error)throw Error('Gambar resit gagal dimuat naik. Cuba semula.');
 const {error:saveError}=await client().from('accounting_receipt_inbox').insert({id,storage_path:path,original_name:file.name.slice(0,180)||'Resit'});
 if(saveError){
  const {data}=await client().from('accounting_receipt_inbox').select('id').eq('id',id).maybeSingle();
  if(!data){
   await client().storage.from('accounting-receipts').remove([path]);
   throw Error('Gambar resit belum dapat disimpan. Cuba semula.');
  }
 }
 return {id,storage_path:path,original_name:file.name.slice(0,180)||'Resit',created_at:new Date().toISOString()} as ReceiptDraft;
}
export async function postReceiptDraft(id:string,input:EntryInput){
 const {error}=await client().rpc('accounting_post_receipt',{p_id:id,p_data:input});
 if(error)throw Error(message(error));
 cache.clear();
 window.dispatchEvent(new Event('3am-operations-changed'));
}
