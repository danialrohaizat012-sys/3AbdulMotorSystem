import {useEffect,useState} from 'react';
import {Truck} from 'lucide-react';
import {supabase} from '../lib/supabase';
import {todayKL,parseMoney} from '../lib/accounting-model';
import {money} from '../lib/motor';
import './transport.css';

type Kind='arrival'|'opening'|'credit'|'out';
type Row={id:string;arrived_on:string;details:string;bikes:number;amount:number;revision:string;balance:number;kind:Kind};
type Book={current:number;carry:number;rows:Row[]};
const names={arrival:'Motor sampai',opening:'Baki awal',credit:'Masuk lain',out:'Ambilan / potongan'};
const fresh=(kind:Kind='arrival')=>({id:String(crypto.randomUUID()),arrived_on:todayKL(),details:'',bikes:'',amount:'',revision:'',kind});
export function Transport(){
 const [draft,set]=useState(()=>fresh());
 const [month,choose]=useState(todayKL().slice(0,7));
 const [book,list]=useState<Book|null>(null);
 const [version,reload]=useState(0);
 const [busy,saving]=useState(false);
 const [message,tell]=useState('');
 const [failed,fail]=useState(false);
 const {kind,revision}=draft,arrival=kind==='arrival',out=kind==='out';
 useEffect(()=>{
  let live=true;list(null);fail(false);
  async function read(){
   const {data,error}=await supabase!.rpc('transport_month',{d:month+'-01'});
   if(error||!data)throw Error();
   if(live)list(data);
  }
  void read().catch(()=>{if(live)fail(true)});
  return ()=>{live=false};
 },[month,version]);
 async function save(e:React.FormEvent){
  e.preventDefault();if(busy)return;
  saving(true);tell('');
  try{
   const amount=parseMoney(draft.amount);
   if(amount<=0)throw Error('Isi amaun melebihi RM0.');
   const details=draft.details.trim()||(arrival?'Transport 3 Abdul':names[kind]);
   if(out&&!confirm('Rekod keluar '+money(amount)+' · '+details+'?'))return;
   const values={arrived_on:draft.arrived_on,details,amount,...(arrival?{bikes:Number(draft.bikes)}:{kind})};
   const table=supabase!.from(arrival?'transport_arrivals':'transport_moves');
   const request=revision?table.update({...values,revision:crypto.randomUUID()}).eq('id',draft.id).eq('revision',revision):table.insert({...values,id:draft.id});
   const {error,data}=await request.select('id').maybeSingle();
   if(error?.message.startsWith('Baki '))throw Error(error.message);
   if(error?.code==='23505'&&kind==='opening')throw Error('Baki awal sudah ada. Edit rekod asal.');
   if(error||!data)throw Error('Simpanan belum disahkan. Muat semula dan semak rekod dahulu.');
   choose(draft.arrived_on.slice(0,7));set(fresh());reload(n=>n+1);tell('Rekod disimpan.');
  }catch(err){tell(err instanceof Error?err.message:'Gagal menyimpan rekod.')}finally{saving(false)}
 }
 const rows=book?.rows||[];
 const masuk=rows.reduce((n,r)=>n+(r.kind==='out'?0:r.amount),0);
 const keluar=rows.reduce((n,r)=>n+(r.kind==='out'?r.amount:0),0);
 async function remove(row:Row){
  if(busy||!confirm(['Padam rekod ini secara kekal?',row.arrived_on.split('-').reverse().join('/'),names[row.kind]+' · '+row.details,(row.bikes?row.bikes+' biji · ':'')+money(row.amount),'Baki akan dikira semula.'].join('\n')))return;
  saving(true);tell('');
  try{
   const {data,error}=await supabase!.from(row.kind==='arrival'?'transport_arrivals':'transport_moves')
    .delete().eq('id',row.id).eq('revision',row.revision).select('id').maybeSingle();
   if(error?.message.startsWith('Baki '))throw Error('Tidak boleh padam kerana baki akan menjadi negatif. Semak rekod keluar dahulu.');
   if(error||!data)throw Error('Padam belum disahkan. Semak semula senarai rekod.');
   tell('Rekod dipadam.');reload(n=>n+1);
  }catch(e){
   const msg=e instanceof Error?e.message:'Gagal memadam rekod.';
   tell(msg);window.alert(msg);
  }finally{saving(false)}
 }
 function switchTo(k:Kind){
  if((draft.details||draft.amount||draft.bikes)&&!confirm('Kosongkan borang ini?'))return;
  set(fresh(k));tell('');
 }
 return <main className="transport-page">
  <h1><Truck/>3 Abdul Transport</h1>
  <section>
  <div className="action-row"><h2>Baki upah semasa · semua bulan</h2><b style={{fontSize:26,color:'#ffe178'}}>{book?money(book.current):'—'}</b></div>
  {!revision&&<div className="action-row" style={{marginTop:20}}>
  {(['arrival','out'] as const).map(k=><button key={k} disabled={busy} className={'btn '+((k==='out')===out?'primary':'subtle')} onClick={()=>switchTo(k)}>{k==='out'?'− Keluar / Bayar upah':'+ Masuk / Motor sampai'}</button>)}</div>}
  {revision&&<h2>Edit · {names[kind]}</h2>}
  <form onSubmit={save}><fieldset disabled={busy}>
  <label className="field"><span>Tarikh</span><input required type="date" max={todayKL()} value={draft.arrived_on} onChange={e=>set({...draft,arrived_on:e.target.value})}/></label>
  <label className="field"><span>Detail</span><input maxLength={1000} placeholder={out?'Ambilan, roadtax, EX5 Dream…':arrival?'Transport 3 Abdul':names[kind]} value={draft.details} onChange={e=>set({...draft,details:e.target.value})}/></label>
  {arrival?<label className="field"><span>Motor × RM200</span><input required type="number" inputMode="numeric" min="1" max="10000" value={draft.bikes} onChange={e=>set({...draft,bikes:e.target.value,amount:e.target.value?String(Number(e.target.value)*200):''})}/></label>:<span/>}
  <label className="field"><span>{out?'Keluar':'Masuk'} (RM)</span><input required type="number" inputMode="decimal" min=".01" step=".01" max="1000000" placeholder="0.00" value={draft.amount} onChange={e=>set({...draft,amount:e.target.value})}/></label>
  <div className="action-row">
  <button className="btn primary" disabled={!book}>{busy?'Menyimpan…':revision?'Simpan perubahan':out?'Rekod bayaran':'Simpan masuk'}</button>
  {!revision&&!out&&<label className="field"><select aria-label="Jenis masuk" value={kind} onChange={e=>switchTo(e.target.value as Kind)}><option value="arrival">Motor sampai</option><option value="opening">Baki awal dari Excel</option><option value="credit">Masuk lain</option></select></label>}
  {revision&&<button type="button" className="btn subtle" onClick={()=>set(fresh())}>Batal</button>}</div>
  </fieldset></form>
  <p role="status">{message||(out?'Rekod wang yang sudah dibayar atau dipotong. Tiada pindahan bank dibuat.':arrival?'Amaun boleh diubah untuk kadar khas.':kind==='opening'?'Masukkan sekali sahaja, sebelum penghantaran pertama.':'')}</p>
  </section>
  <section><div className="action-row"><h2>Laporan bulanan</h2><input aria-label="Bulan rekod" type="month" max={todayKL().slice(0,7)} value={month} onChange={e=>{if(e.target.value&&e.target.validity.valid)choose(e.target.value)}}/><button className="btn subtle" onClick={()=>reload(n=>n+1)}>Muat semula</button></div>
  {failed?<p role="alert">Rekod gagal dimuatkan. Cuba muat semula.</p>:!book?<p>Memuatkan…</p>:<>
  <strong>{rows.reduce((n,r)=>n+r.bikes,0)} biji · Baki akhir {money(book.carry+masuk-keluar)}</strong>
  <div style={{overflowX:'auto'}}><table className="t-book">
  <thead><tr><th>Tarikh</th><th>Detail</th><th>Masuk</th><th>Keluar</th><th>Baki</th><th/></tr></thead>
  <tbody><tr><td/><td>Baki dibawa</td><td/><td/><td>{money(book.carry)}</td><td/></tr>
  {rows.map(r=><tr key={r.id}><td>{r.arrived_on.split('-').reverse().join('/')}</td><td>{r.details}{r.bikes>0?' · '+r.bikes+' biji':''}</td><td>{r.kind!=='out'&&money(r.amount)}</td><td>{r.kind==='out'&&money(r.amount)}</td><td>{money(r.balance)}</td><td><button disabled={busy||!!revision||!!draft.details||!!draft.bikes||!!draft.amount} className="btn subtle" onClick={()=>{tell('');set({...r,bikes:String(r.bikes),amount:(r.amount/100).toFixed(2)});window.scrollTo(0,0)}}>Edit</button> <button type="button" disabled={busy||!!revision} className="btn subtle" style={{color:'#ff9999'}} onClick={()=>void remove(r)}>Padam</button></td></tr>)}</tbody>
  <tfoot><tr><td/><td>Jumlah bulan</td><td>{money(masuk)}</td><td>{money(keluar)}</td><td>{money(book.carry+masuk-keluar)}</td><td/></tr></tfoot>
  </table></div></>}
  </section>
 </main>
}
