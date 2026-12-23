import {RequestCache} from './request-cache';
import {preparePhoto} from './photo';
import {supabase,getStaff} from './supabase';
import type {Vehicle,Job,Payment,AuditEntry,Overview} from './motor';
import type {BusinessSettings} from './business';
export function mapFields(row:Record<string,unknown>){const data:Record<string,unknown>={};for(const [k,v] of Object.entries(row))data[k.replace(/_([a-z])/g,(_,l:string)=>l.toUpperCase())]=['items','inspection','prep_items'].includes(k)?JSON.stringify(v):k==='published'?(v?1:0):v;return data}
export const mapRow=(row:Record<string,unknown>)=>mapFields(row) as Vehicle|Job;
const brandsCache=new RequestCache<string[]>(5*60_000);
const recordCache=new RequestCache<(Vehicle|Job)[]>(30_000);
const photoCache=new RequestCache<Record<string,string>>(45*60_000);
const settingsCache=new RequestCache<BusinessSettings>(60_000);
function clearCaches(){brandsCache.clear();recordCache.clear();photoCache.clear();settingsCache.clear()}
supabase?.auth.onAuthStateChange(event=>{if(['SIGNED_IN','SIGNED_OUT','USER_UPDATED'].includes(event))clearCaches()});
function client(){if(!supabase)throw Error('Sistem belum tersedia.');return supabase}
export function photoKey(value:string){if(!value)return '';if(!value.startsWith('https://'))return value;const path=value.split('/vehicle-photos/')[1]?.split('?')[0];if(!path)throw Error('Foto tidak sah.');return decodeURIComponent(path)}
export function photoPaths(v:Vehicle){return [...new Set((v.photos?.length?v.photos:[v.photo]).filter(Boolean).map(photoKey))]}
export async function signPhotos(paths:string[]){if(!paths.length)return {} as Record<string,string>;const unique=[...new Set(paths.map(photoKey))].sort();return photoCache.get(JSON.stringify(unique),async()=>{const {data,error}=await client().storage.from('vehicle-photos').createSignedUrls(unique,3600);if(error)throw Error('Foto gagal dimuatkan. Cuba muat semula.');return Object.fromEntries((data??[]).filter(p=>p.signedUrl&&p.path).map(p=>[p.path!,p.signedUrl!]))})}
async function decorate(rows:Record<string,unknown>[]){const mapped=rows.map(mapRow);const urls=await signPhotos(mapped.flatMap(r=>'photo'in r&&r.photo?[r.photo]:[]));return mapped.map(r=>'photo'in r&&r.photo?{...r,photo:urls[r.photo]??''}:r)}
export async function loadRecords(kind:string,force=false):Promise<(Vehicle|Job)[]>{if(!['catalogue','vehicles','jobs'].includes(kind))throw Error('Rekod tidak sah.');if(force)recordCache.clear();const result=await recordCache.get(kind,async()=>{const rows:Record<string,unknown>[]=[];for(let offset=0;;offset+=250){let query=client().from(kind).select('*').order('id',{ascending:false}).range(offset,offset+249);if(kind==='jobs')query=query.neq('status','collected');const {data,error}=await query;if(error)throw Error('Rekod gagal dimuatkan. Cuba semula.');rows.push(...data);if(data.length<250)break;}return decorate(rows)});return result.map(r=>({...r}))}
export type VehicleSaleRow={
 id:number;stockNo:number|null;brand:string;model:string;plate:string;
 buyer:string;buyerPhone:string;price:number;soldAt:string;saleSeller:string|null;
};
export async function loadVehicleSales(from:Date,to:Date):Promise<VehicleSaleRow[]>{
 const sales:VehicleSaleRow[]=[];
 for(let offset=0;;offset+=250){
  const {data,error}=await client().from('vehicles')
   .select('id,stock_no,brand,model,plate,buyer,buyer_phone,price,sold_at,sale_seller')
   .eq('status','sold').gte('sold_at',from.toISOString()).lt('sold_at',to.toISOString())
   .order('sold_at',{ascending:false}).order('id',{ascending:false}).range(offset,offset+249);
  if(error)throw Error('Rekod jualan motosikal gagal dimuatkan.');
  sales.push(...data.map(row=>({id:row.id,stockNo:row.stock_no,brand:row.brand,model:row.model,plate:row.plate,buyer:row.buyer,buyerPhone:row.buyer_phone,price:row.price,soldAt:row.sold_at,saleSeller:row.sale_seller})));
  if(data.length<250)return sales;
 }
}
export async function getRecord(kind:'vehicles'|'jobs'|'catalogue',id:number){const {data,error}=await client().from(kind).select('*').eq('id',id).maybeSingle();if(error||!data)throw Error('Rekod tidak tersedia atau akses tidak dibenarkan.');return (await decorate([data]))[0]}
function errorMessage(error:{code?:string;message:string}){if(error.code==='23505')return 'Nombor casis ini sudah digunakan dalam stok aktif.';if(error.code==='P0001'||error.code==='23514')return error.message;return 'Operasi gagal. Semak akses dan maklumat, kemudian cuba semula.'}
export async function deleteUnusedVehicle(vehicle:Vehicle){
 const {error}=await client().rpc('delete_unused_vehicle',{p_vehicle:vehicle.id,p_version:vehicle.version??0});
 if(error)throw Error(errorMessage(error));
 recordCache.clear();
 window.dispatchEvent(new Event('3am-operations-changed'));
}
export async function saveRecord(kind:'vehicles'|'jobs',value:Vehicle|Job,update:boolean){if(!await getStaff())throw Error('Akses admin tidak dibenarkan.');let candidate={...value};if('photo'in candidate){const paths=photoPaths(candidate);candidate={...candidate,photo:paths[0]??'',photos:paths,prep:JSON.parse(candidate.prepItems||'[]').reduce((s:number,l:{qty:number;rate:number})=>s+l.qty*l.rate,0)}}// Validation (zod) loads only when staff save, keeping it out of the public catalogue bundle.
 const {vehicle,job}=await import('./validation');const parsed=(kind==='vehicles'?vehicle:job).safeParse(candidate);if(!parsed.success)throw Error(parsed.error.issues[0]?.message||'Semak maklumat.');const payload:Record<string,unknown>={};for(const [k,v] of Object.entries(parsed.data)){if(k==='paid')continue;payload[k.replace(/[A-Z]/g,m=>'_'+m.toLowerCase())]=['items','inspection','prepItems'].includes(k)?JSON.parse(v as string):k==='published'?!!v:v;}
let query=update?client().from(kind).update(payload).eq('id',value.id).eq('version',value.version??0):client().from(kind).insert(payload);const {data,error}=await query.select('*').maybeSingle();if(error)throw Error(errorMessage(error));if(!data)throw Error('Rekod telah berubah oleh staf lain. Muat semula dan semak sebelum menyimpan.');recordCache.clear();window.dispatchEvent(new Event('3am-operations-changed'));return mapRow(data)}
export async function uploadPhoto(file:File){const photo=await preparePhoto(file);const key=crypto.randomUUID()+(photo.type==='image/webp'?'.webp':'.jpg');const {error}=await client().storage.from('vehicle-photos').upload(key,photo,{upsert:false,cacheControl:'3600',contentType:photo.type});if(error)throw Error('Foto gagal dimuat naik. Cuba semula.');return key}
export async function removeUnusedPhotos(paths:string[]){if(!paths.length)return;const keys=[...new Set(paths.filter(Boolean).map(photoKey))];const {error}=await client().storage.from('vehicle-photos').remove(keys);if(error)throw Error('Pembersihan foto belum berjaya. Cuba butang Bersihkan foto di inventori.');photoCache.clear()}
export async function cleanupOldPhotos(){const referenced=new Set<string>();const all=await loadRecords('vehicles',true);for(const r of all)for(const key of photoPaths(r as Vehicle))referenced.add(key);let names:string[]=[];for(let offset=0;;offset+=100){const {data,error}=await client().storage.from('vehicle-photos').list('',{limit:100,offset,sortBy:{column:'name',order:'asc'}});if(error)throw Error('Foto belum dapat disenaraikan.');for(const p of data)if(p.id&&p.created_at&&!referenced.has(p.name)&&new Date(p.created_at).getTime()<Date.now()-2*3600_000)names.push(p.name);if(data.length<100)break;}
for(let i=0;i<names.length;i+=50)await removeUnusedPhotos(names.slice(i,i+50));return names.length}
export async function loadSettings(force=false){if(force)settingsCache.clear();return settingsCache.get('business',async()=>{const {data,error}=await client().from('business_settings').select('*').eq('id',1).single();if(error)throw Error('Tetapan WhatsApp belum dapat dimuatkan.');return mapFields(data) as BusinessSettings})}
export async function saveSettings(value:BusinessSettings,includeFooter=false){const {data,error}=await client().from('business_settings').update({whatsapp_phone:value.whatsappPhone,whatsapp_template:value.whatsappTemplate,...(includeFooter?{tiktok_url:value.tiktokUrl||'',facebook_url:value.facebookUrl||'',maps_url:value.mapsUrl||'',footer_whatsapp_url:value.footerWhatsappUrl||''}:{}),...(includeFooter&&value.loanDownPct!==undefined?{loan_rate_bp:value.loanRateBp??null,loan_down_pct:value.loanDownPct,loan_max_months:value.loanMaxMonths??60}:{}),...(includeFooter&&value.posLabourMax!==undefined?{pos_labour_max:value.posLabourMax}:{})}).eq('id',1).eq('version',value.version).select('*').maybeSingle();if(error)throw Error(errorMessage(error));if(!data)throw Error('Tetapan telah berubah. Muat semula sebelum menyimpan.');settingsCache.clear();const next=mapFields(data) as BusinessSettings;window.dispatchEvent(new CustomEvent('3am-settings-changed',{detail:next}));return next}
export async function loadPayments(kind:'vehicles'|'jobs',id:number){const rows:Payment[]=[];for(let offset=0;;offset+=250){const {data,error}=await client().from('payments').select('*').eq(kind==='vehicles'?'vehicle_id':'job_id',id).order('id',{ascending:false}).range(offset,offset+249);if(error)throw Error('Sejarah bayaran gagal dimuatkan.');rows.push(...data.map(r=>mapFields(r) as Payment));if(data.length<250)break;}return rows}
export type PaymentInput={requestId:string;amount:number;method:string;purpose:string;paidAt:string;note:string;reversesId?:number};
export async function addPayment(kind:'vehicles'|'jobs',id:number,input:PaymentInput){const staff=await getStaff();if(!staff)throw Error('Akses staf diperlukan.');const payload={request_id:input.requestId,[kind==='vehicles'?'vehicle_id':'job_id']:id,amount:input.amount,method:input.method,purpose:input.amount<0?'refund':input.purpose,paid_at:input.paidAt,note:input.note,reverses_id:input.reversesId??null,created_by:staff.id};const {error}=await client().from('payments').insert(payload);if(error){if(error.code==='23505'){const {data}=await client().from('payments').select('id,amount,vehicle_id,job_id').eq('request_id',input.requestId).maybeSingle();if(!data||data.amount!==input.amount||data[kind==='vehicles'?'vehicle_id':'job_id']!==id)throw Error('Rujukan transaksi tidak sepadan.');}else throw Error(errorMessage(error));}recordCache.clear();window.dispatchEvent(new Event('3am-operations-changed'))}
export async function serviceHistory(search:string){const {data,error}=await client().rpc('service_history',{search_text:search});if(error)throw Error(errorMessage(error));return (data as Record<string,unknown>[]).map(r=>mapRow(r) as Job)}
export async function loadOverview(){const {data,error}=await client().rpc('owner_overview');if(error)throw Error(errorMessage(error));return data as Overview}
export async function loadAudit(){const {data,error}=await client().from('audit_log').select('id,record_kind,record_id,action,changed_fields,actor_name,created_at').order('id',{ascending:false}).limit(40);if(error)throw Error('Log perubahan belum dapat dimuatkan.');const ids=[...new Set(data.filter(r=>r.record_kind==='vehicles').map(r=>r.record_id))];const numbers=new Map<number,number>();if(ids.length){const {data:stock}=await client().from('vehicles').select('id,stock_no').in('id',ids);for(const v of stock||[])numbers.set(v.id,v.stock_no)}return data.map(r=>({...mapFields(r),stockNo:numbers.get(r.record_id)}) as AuditEntry)}

export async function setCatalogueVisibility(record:Vehicle,published:boolean){const controller=new AbortController();const timer=window.setTimeout(()=>controller.abort(),15_000);try{const {data,error}=await client().from('vehicles').update({published}).eq('id',record.id).eq('version',record.version??0).select('*').abortSignal(controller.signal).maybeSingle();if(controller.signal.aborted)throw Error('Sambungan terlalu lama. Tutup dan buka semula stok untuk semak status sebelum cuba lagi.');if(error)throw Error(errorMessage(error));if(!data)throw Error('Stok telah berubah. Tutup dan buka semula rekod sebelum cuba lagi.');recordCache.clear();return mapRow(data) as Vehicle}finally{window.clearTimeout(timer)}}

export function normalizeBrand(name:string){return name.trim().replace(/\s+/g,' ').toUpperCase()}
export async function loadBrands(force=false){if(force)brandsCache.clear();return brandsCache.get('brands',async()=>{const {data,error}=await client().from('vehicle_brands').select('name').order('name');if(error)throw Error('Senarai jenama gagal dimuatkan. Cuba semula.');return data.map(b=>b.name as string)})}
export async function addBrand(name:string){const value=normalizeBrand(name);if(value.length<2||value.length>80)throw Error('Nama jenama mesti 2–80 aksara.');const {error}=await client().from('vehicle_brands').upsert({name:value},{onConflict:'name',ignoreDuplicates:true});if(error)throw Error(errorMessage(error));brandsCache.clear();return value}

export type SaleInput={loan?:{rate:number;months:number;lender:string};seller?:string;buyer:string;buyerPhone:string;price:number;discount?:number;amount:number;method:'cash'|'transfer'|'card'|'split';cashAmount?:number;paidAt:string;note:string};
export type SaleResult={status:string;paid:number;price:number;balance:number;paymentId:number|null;transferPaymentId?:number|null};
/** One-step sale. Uses the atomic sell_vehicle RPC; until that migration is applied, falls back to the
 * same existing steps (save buyer → record payment → mark Sold), each still guarded by the database. */
export async function sellVehicle(v:Vehicle,input:SaleInput,requestId:string):Promise<SaleResult>{
 const payload={loan:input.loan,seller:input.seller,buyer:input.buyer,buyer_phone:input.buyerPhone,price:input.price,discount:input.discount,amount:input.amount,method:input.method,cash_amount:input.cashAmount,paid_at:input.paidAt,note:input.note};
 const {data,error}=await client().rpc('sell_vehicle',{p_vehicle:v.id,p_version:v.version??0,p_request:requestId,p_data:payload});
 if(!error){recordCache.clear();window.dispatchEvent(new Event('3am-operations-changed'));return {status:data.status,paid:data.paid,price:data.price,balance:data.balance,paymentId:data.payment_id,transferPaymentId:data.transfer_payment_id}}
 if(error.code!=='PGRST202'&&error.code!=='42883')throw Error(errorMessage(error));
 if(input.loan)throw Error('Fungsi loan belum tersedia.');
 if(input.seller)throw Error('Rekod seller memerlukan kemas kini pangkalan data.');
 if(input.discount)throw Error('Diskaun jualan memerlukan kemas kini pangkalan data.');
 if(input.method==='split')throw Error('Bayaran Tunai + Transfer memerlukan kemas kini pangkalan data.');
 let fresh=await saveRecord('vehicles',{...v,buyer:input.buyer.trim(),buyerPhone:input.buyerPhone.trim(),price:input.price,status:'reserved'},true) as Vehicle;
 if(input.amount>0){await addPayment('vehicles',v.id,{requestId,amount:input.amount,method:input.method,purpose:fresh.paid+input.amount>=fresh.price?'balance':'deposit',paidAt:input.paidAt,note:input.note});fresh=await getRecord('vehicles',v.id) as Vehicle}
 if(fresh.paid===fresh.price)fresh=await saveRecord('vehicles',{...fresh,status:'sold'},true) as Vehicle;
 return {status:fresh.status,paid:fresh.paid,price:fresh.price,balance:fresh.price-fresh.paid,paymentId:null};
}

/** Take spare parts from POS stock for this motorcycle's preparation (cost added at average cost). */
export async function takeVehiclePart(v:Vehicle,productId:number,qty:number,requestId:string){const {error}=await client().rpc('vehicle_use_part',{p_vehicle:v.id,p_version:v.version??0,p_request:requestId,p_product:productId,p_qty:qty});if(error)throw Error(error.code==='PGRST202'?'Jalankan supabase/vehicle-parts.sql dahulu untuk ciri ini.':errorMessage(error));recordCache.clear()}
export async function returnVehiclePart(v:Vehicle,moveId:number,requestId:string){const {error}=await client().rpc('vehicle_return_part',{p_vehicle:v.id,p_version:v.version??0,p_move:moveId,p_request:requestId});if(error)throw Error(errorMessage(error));recordCache.clear()}

// Select references only, in bounded batches; never download vehicle photos for accounting.
export async function cancelMotorSale(id:number,soldAt:string,price:number,reason:string){
 const {error}=await client().rpc('cancel_motor_sale',{p_vehicle:id,p_sold_at:soldAt,p_price:price,p_reason:reason.trim()});
 if(error)throw Error(error.message);
 clearCaches();
 window.dispatchEvent(new Event('3am-operations-changed'));
}

export async function loadStockNumbers(ids:number[]){const unique=[...new Set(ids)];const numbers=new Map<number,number>();for(let offset=0;offset<unique.length;offset+=200){const {data,error}=await client().from('vehicles').select('id,stock_no').in('id',unique.slice(offset,offset+200));if(error)throw Error('Rujukan stok gagal dimuatkan. Cuba semula.');for(const row of data||[])if(row.stock_no!=null)numbers.set(row.id,row.stock_no)}return numbers}

