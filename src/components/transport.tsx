import {useEffect,useState} from 'react';
import {Truck} from 'lucide-react';
import {supabase} from '../lib/supabase';
import {todayKL,parseMoney} from '../lib/accounting-model';
import {money} from '../lib/motor';
import './transport.css';

type Arrival={id:string;arrived_on:string;details:string;bikes:number;amount:number;revision:string};
const fresh=()=>({id:String(crypto.randomUUID()),arrived_on:todayKL(),details:'',bikes:'',amount:'',revision:''});
export function Transport(){
 const [draft,set]=useState(fresh);
 const [month,choose]=useState(todayKL().slice(0,7));
 const [rows,list]=useState<Arrival[]|null>(null);
 const [version,reload]=useState(0);
 const [busy,saving]=useState(false);
 const [message,tell]=useState('');
 const [failed,fail]=useState(false);
 useEffect(()=>{
  let live=true;
  list(null);fail(false);
  async function read(){
   const end=new Date(month+'-01T00:00:00Z');end.setUTCMonth(end.getUTCMonth()+1);
   const all:Arrival[]=[];
   for(let i=0;live;i+=200){
    const {data,error}=await supabase!.from('transport_arrivals').select('*').gte('arrived_on',month+'-01').lt('arrived_on',end.toISOString().slice(0,10)).order('arrived_on',{ascending:false}).order('id').range(i,i+199);
    if(error)throw error;
    all.push(...data);
    if(data.length<200)break;
   }
   if(live)list(all);
  }
  void read().catch(()=>{if(live)fail(true)});
  return ()=>{live=false};
 },[month,version]);
 async function save(e:React.FormEvent){
  e.preventDefault();if(busy)return;
  saving(true);tell('');
  try{
   const details=draft.details.trim();
   if(!details)throw Error('Isi butiran penghantaran.');
   const values={arrived_on:draft.arrived_on,details,bikes:Number(draft.bikes),amount:parseMoney(draft.amount)};
   const table=supabase!.from('transport_arrivals');
   const request=draft.revision?table.update({...values,revision:crypto.randomUUID()}).eq('id',draft.id).eq('revision',draft.revision):table.insert({...values,id:draft.id});
   const {error,data}=await request.select('id').maybeSingle();
   if(error||!data)throw Error('Simpanan belum dapat disahkan. Muat semula senarai dan semak rekod sebelum mencuba lagi.');
   choose(draft.arrived_on.slice(0,7));set(fresh());reload(n=>n+1);tell('Rekod penghantaran disimpan.');
  }catch(err){tell(err instanceof Error?err.message:'Gagal menyimpan rekod.')}finally{saving(false)}
 }
 return <main className="transport-page">
  <h1><Truck/>3 Abdul Transport</h1>
  <section><h2>{draft.revision?'Edit penghantaran':'Rekod motor sampai'}</h2>
   <form onSubmit={save}><fieldset disabled={busy}>
    <label className="field"><span>Tarikh sampai</span><input required type="date" max={todayKL()} value={draft.arrived_on} onChange={e=>set({...draft,arrived_on:e.target.value})}/></label>
    <label className="field"><span>Butiran penghantaran</span><textarea required rows={2} maxLength={1000} placeholder="Contoh: KL ke Mulong · 2 NVX, 1 Y15" value={draft.details} onChange={e=>set({...draft,details:e.target.value})}/></label>
    <label className="field"><span>Motor sampai (biji)</span><input required type="number" inputMode="numeric" min="1" max="10000" value={draft.bikes} onChange={e=>set({...draft,bikes:e.target.value})}/></label>
    <label className="field"><span>Jumlah penghantaran (RM)</span><input required type="number" inputMode="decimal" min="0" step="0.01" max="1000000" placeholder="0.00" value={draft.amount} onChange={e=>set({...draft,amount:e.target.value})}/></label>
    <div className="action-row"><button className="btn primary">{busy?'Menyimpan…':draft.revision?'Simpan perubahan':'Simpan rekod'}</button>{draft.revision&&<button type="button" className="btn subtle" onClick={()=>set(fresh())}>Batal</button>}</div>
   </fieldset></form>
   <p role="status">{message}</p>
  </section>
  <section><div className="action-row"><h2>Rekod bulanan</h2><input aria-label="Bulan rekod" type="month" max={todayKL().slice(0,7)} value={month} onChange={e=>{if(e.target.value&&e.target.validity.valid)choose(e.target.value)}}/><button className="btn subtle" onClick={()=>reload(n=>n+1)}>Muat semula</button></div>
   {failed?<p role="alert">Rekod gagal dimuatkan. Cuba muat semula.</p>:!rows?<p>Memuatkan…</p>:<>
   <strong>{rows.length} penghantaran · {rows.reduce((n,r)=>n+r.bikes,0)} biji · {money(rows.reduce((n,r)=>n+r.amount,0))}</strong>
   {!rows.length&&<p>Tiada penghantaran bulan ini.</p>}
   {rows.map(r=><article key={r.id}><time>{r.arrived_on.split('-').reverse().join('/')}</time><span>{r.details}</span><b>{r.bikes} biji</b><b>{money(r.amount)}</b><button disabled={busy||!!draft.revision||!!draft.details||!!draft.bikes||!!draft.amount} className="btn subtle" onClick={()=>{tell('');set({...r,bikes:String(r.bikes),amount:(r.amount/100).toFixed(2)});window.scrollTo(0,0)}}>Edit</button></article>)}</>}
  </section>
 </main>
}
