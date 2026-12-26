import {useEffect,useState} from 'react';
import {supabase} from '../lib/supabase';
import {loadAccounting,type AccountingEntry} from '../lib/accounting';
import {money} from '../lib/motor';

async function report(month:string,entries?:AccountingEntry[]){
 const db=supabase!;
 const start=month+'-01T00:00:00+08:00';
 const end=new Date(Date.UTC(+month.slice(0,4),+month.slice(5),1,-8)).toISOString();
 const motor={sales:0,cost:0,expenses:0,wages:0},garage={...motor};
 let shared=0,unknown=0,missing=0;
 await Promise.all([
  (async()=>{
   for(let i=0;;i+=250){
    const r=await db.from('vehicles').select('price,cost,prep').eq('status','sold').gte('sold_at',start).lt('sold_at',end).order('id').range(i,i+249);
    if(r.error)throw r.error;
    for(const v of r.data){motor.sales+=v.price;motor.cost+=v.cost+v.prep;if(!v.cost)missing++}
    if(r.data.length<250)break;
   }
  })(),
  (async()=>{
   for(let i=0;;i+=250){
    const r=await db.from('pos_sales').select('total').eq('status','completed').eq('sale_type','service').gte('created_at',start).lt('created_at',end).order('id').range(i,i+249);
    if(r.error)throw r.error;
    for(const s of r.data)garage.sales+=s.total;
    if(r.data.length<250)break;
   }
  })(),
  (async()=>{
   for(let i=0;;i+=250){
    const r=await db.from('garage_spend').select('spent').gte('settled_at',start).lt('settled_at',end).order('id').range(i,i+249);
    if(r.error)throw r.error;
    for(const s of r.data)garage.cost+=s.spent;
    if(r.data.length<250)break;
   }
  })(),
  (async()=>{
   for(const e of entries??(await loadAccounting(month,true)).entries){
    if(e.source!=='Manual'||e.kind!=='expense'||e.voided||e.reversal_of)continue;
    // Garage purchases are already counted on settlement, even before posting.
    if(/^GAR-[0-9a-f-]{36}$/i.test(e.reference)&&e.description.startsWith('Garaj · '))continue;
    const unit=e.note?.startsWith('[Garaj]')?garage:e.note?.startsWith('[Motor]')?motor:null;
    if(unit){if(e.category==='Gaji')unit.wages+=e.amount;else unit.expenses+=e.amount}
    else if(e.note?.startsWith('[Bersama]'))shared+=e.amount;
    else unknown+=e.amount;
   }
  })()
 ]);
 return {motor,garage,shared,unknown,missing};
}

export function DivisionReport({month,entries}:{month:string;entries?:AccountingEntry[]}){
 const [data,set]=useState<Awaited<ReturnType<typeof report>>>();
 const [error,fail]=useState(false);
 useEffect(()=>{
  let live=true;set(undefined);fail(false);
  void report(month,entries).then(r=>{if(live)set(r)}).catch(()=>{if(live)fail(true)});
  return ()=>{live=false};
 },[month,entries]);
 return <section className="accounting-card">
 <h2>Untung rugi mengikut bahagian · {month}</h2>
 {!data?<p role="status">{error?'Gagal memuatkan laporan. Muat semula.':'Memuatkan…'}</p>:<>
 <div style={{display:'grid',gap:12,gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,230px),1fr))'}}>
 {([['3 Abdul Motor',data.motor,'Modal & persediaan'],['3 Abdul Garage',data.garage,'Belanja garaj selesai']] as const).map(([name,u,label])=>{
  const net=u.sales-u.cost-u.expenses-u.wages;
  return <div key={name} style={{padding:14,borderRadius:16,background:'#8794ae16'}}>
   <strong>{name}</strong>
   {([['Jualan',u.sales],[label,u.cost],['Gaji',u.wages],['Belanja lain',u.expenses],[net<0?'Anggaran rugi':'Anggaran untung',net]] as const).map(([title,value],index)=>
    <div key={title} style={{display:'flex',justifyContent:'space-between',gap:6,flexWrap:'wrap',padding:'9px 0',borderBottom:'1px solid #8895aa30'}}>
     <span>{title}</span><b style={{color:index===4?(net<0?'#ff9292':'#76e2be'):undefined}}>{money(value)}</b>
    </div>)}
  </div>
 })}
 </div>
 {data.missing>0&&<p role="alert">Semak modal {data.missing} motor yang bernilai sifar.</p>}
 <p>Belanja bersama {money(data.shared)} · Belum dikelaskan {money(data.unknown)}</p>
 <small>Anggaran sebelum belanja bersama dan kos yang belum dikelaskan. Motor ikut tarikh jual. Garaj ikut resit servis selesai dan belanja yang diselesaikan bulan ini, termasuk belian stok. Jualan kaunter lain dikecualikan.</small>
 </>}
 </section>
}
