import {useState,useEffect} from 'react';
import {ShoppingBag} from 'lucide-react';
import {supabase} from '../lib/supabase';
import {money} from '../lib/motor';
import {todayKL,parseMoney} from '../lib/accounting-model';
import './transport.css';
import './purchases.css';

type Purchase={row_key:string;id:string|null;revision:string|null;vehicle_id:number|null;stock_no:number|null;status:string|null;purchased_on:string|null;motor:string;supplier:string;phone:string;amount:number;paid:boolean|null};
const label=(p:boolean|null)=>p===null?'Belum disemak':p?'Sudah bayar':'Belum bayar';
const rank=(r:Purchase)=>r.paid===false?0:r.paid===null?1:2;
const empty=():Purchase=>({row_key:'',id:null,revision:null,vehicle_id:null,stock_no:null,status:null,purchased_on:todayKL(),motor:'',supplier:'',phone:'',amount:0,paid:null});
export function Purchases(){
 const [rows,list]=useState<Purchase[]>([]),[loading,load]=useState(true),[error,fail]=useState(false);
 const [v,refresh]=useState(0),[filter,choose]=useState(location.hash.includes('due=1')?'Belum bayar':'Semua');
 const [query,search]=useState(''),[month,pick]=useState(''),[edit,show]=useState<Purchase|null>(null);
 const [busy,wait]=useState(false),[msg,tell]=useState('');
 useEffect(()=>{
  let live=true;
  async function read(){
   load(true);fail(false);
   const all:Purchase[]=[];
   for(let i=0;live;i+=200){
    const {data,error}=await supabase!.from('purchase_list').select('*').order('row_key').range(i,i+199);
    if(error)throw error;
    all.push(...data);if(data.length<200)break;
   }
   if(live)list(all.sort((a,b)=>rank(a)-rank(b)||(b.purchased_on||'').localeCompare(a.purchased_on||'')||Number(b.stock_no)-Number(a.stock_no)));
  }
  void read().catch(()=>{if(live)fail(true)}).finally(()=>{if(live)load(false)});
  return ()=>{live=false};
 },[v]);
 function start(r:Purchase|null){show(r);tell('');window.scrollTo(0,0)}
 async function save(r:Purchase,f?:FormData){
  if(busy)return;
  wait(true);tell('');
  try{
   const paid=f?f.get('paid')==='yes':!r.paid;
   const fields=f?{purchased_on:String(f.get('date')),motor:String(f.get('motor')).trim(),supplier:String(f.get('supplier')).trim(),phone:String(f.get('phone')).trim(),amount:parseMoney(String(f.get('amount'))),paid}:{paid};
   if('motor' in fields&&(!fields.motor||!fields.supplier))throw Error('Isi butiran motor dan supplier.');
   const table=supabase!.from('stock_purchases');
   const op=r.id?table.update({...fields,revision:crypto.randomUUID()}).eq('id',r.id).eq('revision',r.revision):table.insert({...fields,vehicle_id:r.vehicle_id,id:newId});
   const {data,error}=await op.select('id').maybeSingle();
   if(error||!data)throw Error('Simpanan belum disahkan. Muat semula dan semak rekod sebelum cuba lagi.');
   show(null);tell('Disimpan · '+label(paid));refresh(n=>n+1);
  }catch(e){tell(e instanceof Error?e.message:'Gagal menyimpan.')}finally{wait(false)}
 }
 const [newId,renew]=useState(()=>crypto.randomUUID());
 function open(r:Purchase){renew(crypto.randomUUID());start(r)}
 const due=rows.filter(r=>r.paid===false);
 const sum=(a:Purchase[])=>money(a.reduce((s,r)=>s+r.amount,0));
 const visible=rows.filter(r=>(filter==='Semua'||filter===label(r.paid))&&(!month||r.purchased_on?.startsWith(month))&&[r.motor,r.supplier,r.phone,r.stock_no].join(' ').toLowerCase().replace(/\s/g,'').includes(query.toLowerCase().replace(/\s/g,'')));
 return <main className="transport-page purchases">
 <h1><ShoppingBag/>Belian stok motor</h1>
 {edit&&<section><h2>{edit.id?'Edit belian':edit.vehicle_id?'Sahkan belian stok #'+edit.stock_no:'Tambah belian luar inventori'}</h2>
 <p>{edit.vehicle_id?'Maklumat disimpan dalam rekod belian sahaja.':'Jika motor sudah dalam inventori, pilih motor itu daripada senarai untuk elak rekod berganda.'}</p>
 <form key={newId} onSubmit={e=>{e.preventDefault();void save(edit,new FormData(e.currentTarget))}}><fieldset disabled={busy}>
 <label className="field">Tarikh beli<input type="date" required name="date" max={todayKL()} defaultValue={edit.purchased_on||''}/></label>
 <label className="field">Motor dan no. plat<input required name="motor" maxLength={250} defaultValue={edit.motor}/></label>
 <label className="field">Nama supplier<input name="supplier" required maxLength={150} defaultValue={edit.supplier}/></label>
 <label className="field">Telefon (pilihan)<input type="tel" name="phone" maxLength={40} defaultValue={edit.phone}/></label>
 <label className="field">Harga beli (RM)<input type="number" name="amount" required min=".01" max="1000000" step=".01" inputMode="decimal" defaultValue={edit.amount?(edit.amount/100).toFixed(2):''}/></label>
 <label className="field">Bayaran kepada supplier<select required name="paid" defaultValue={edit.paid===null?'':edit.paid?'yes':'no'}><option value="">Pilih status</option><option value="no">Belum bayar</option><option value="yes">Sudah bayar</option></select></label>
 <div className="action-row"><button className="btn primary">{busy?'Menyimpan…':'Simpan belian'}</button><button type="button" className="btn subtle" onClick={()=>start(null)}>Batal</button></div>
 </fieldset></form></section>}
 {msg&&<p role="status">{msg}</p>}
 <section>
 <div className="action-row"><h2>Bayaran supplier</h2><button className="btn primary" disabled={!!edit||busy} onClick={()=>open(empty())}>+ Tambah belian</button><button className="btn subtle" disabled={busy} onClick={()=>refresh(n=>n+1)}>Muat semula</button></div>
 {loading?<p>Memuatkan…</p>:error?<p role="alert">Rekod gagal dimuatkan. Cuba muat semula.</p>:<>
 <button className="due-box" onClick={()=>{choose('Belum bayar');pick('');search('')}}>Belum bayar · semua bulan · {due.length} biji <b>{sum(due)}</b></button>
 <p>{rows.filter(r=>r.paid===null).length} motor belum disemak dan tidak termasuk dalam jumlah belum bayar.</p>
 <div className="action-row">{['Semua','Belum bayar','Belum disemak','Sudah bayar'].map(x=><button key={x} className={'btn '+(filter===x?'primary':'subtle')} onClick={()=>choose(x)}>{x}</button>)}</div>
 <div className="action-row"><label className="field">Carian<input type="search" placeholder="Plat, model atau supplier" value={query} onChange={e=>search(e.target.value)}/></label><label className="field">Bulan belian<input type="month" value={month} onChange={e=>pick(e.target.value)}/></label><button className="btn subtle" onClick={()=>{choose('Semua');pick('');search('')}}>Reset penapis</button></div>
 <strong>{visible.length} motor · Nilai belian {sum(visible)} · Belum bayar {sum(visible.filter(r=>r.paid===false))}</strong>
 {visible.map(r=><article key={r.row_key} className={'pay'+rank(r)}>
 <div><b className="pay-status">{label(r.paid)}</b><small>{r.purchased_on?.split('-').reverse().join('/')||'Tarikh belum diisi'}</small></div>
 <div><b>{r.motor}</b><small>{r.vehicle_id?'Stok #'+(r.stock_no||r.vehicle_id):'Rekod belian'}{r.status==='sold'?' · Terjual':''}</small></div>
 <div>{r.supplier||'Supplier belum diisi'}<small>{r.phone}</small></div>
 <b>{r.amount?money(r.amount):'—'}</b>
 <div className="action-row">{r.id&&<button disabled={busy||!!edit} className="btn subtle" onClick={()=>{if(confirm('Tanda '+label(!r.paid)+' kepada '+r.supplier+'?\n'+r.motor+' · '+money(r.amount)+'\nStatus sahaja, tiada pindahan wang.'))void save(r)}}>Tanda {label(!r.paid).toLowerCase()}</button>}
 <button className="btn subtle" disabled={busy||!!edit} onClick={()=>open(r)}>{r.id?'Edit':'Semak'}</button></div>
 </article>)}
 {!visible.length&&<p>Tiada motor untuk pilihan ini.</p>}
 </>}
 </section></main>
}
