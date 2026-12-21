import {useEffect,useState} from 'react';
import {BarChart3,Bike,Camera,Package,Receipt,RefreshCw,Wallet,Wrench} from 'lucide-react';
import {loadOverview} from '../lib/records';
import {loadReceiptInbox,todayKL} from '../lib/accounting';
import {supabase} from '../lib/supabase';
import {money} from '../lib/motor';

const localDate=new Intl.DateTimeFormat('ms-MY',{dateStyle:'full',timeZone:'Asia/Kuala_Lumpur'});
const weekday=new Intl.DateTimeFormat('ms-MY',{weekday:'short',timeZone:'Asia/Kuala_Lumpur'});
const dayKey=(value:Date)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuala_Lumpur'}).format(value);
const timeLabel=new Intl.DateTimeFormat('ms-MY',{hour:'numeric',minute:'2-digit',timeZone:'Asia/Kuala_Lumpur'});

async function availableStock(){
 if(!supabase)throw Error('Sistem belum tersedia.');
 const {count,error}=await supabase.from('vehicles').select('id',{count:'exact',head:true}).eq('status','available');
 if(error||count===null)throw Error('Stok belum dapat dimuatkan.');
 return count;
}

async function loadDashboardSales(start:Date,end:Date){
 if(!supabase)throw Error('Sistem belum tersedia.');
 const sales:{id:number;sale_type:string;plate:string;bike:string;total:number;created_at:string}[]=[];
 for(let offset=0;;offset+=250){
  const {data,error}=await supabase.from('pos_sales').select('id,sale_type,plate,bike,total,created_at')
   .eq('status','completed').gte('created_at',start.toISOString()).lt('created_at',end.toISOString())
   .order('created_at',{ascending:false}).order('id',{ascending:false}).range(offset,offset+249);
  if(error)throw Error('Jualan POS belum dapat dimuatkan.');
  sales.push(...data);
  if(data.length<250)return sales;
 }
}

export function OwnerDashboard({name}:{name:string}){
 const [revision,setRevision]=useState(0);
 const [report,setReport]=useState<{day:string;overview:Awaited<ReturnType<typeof loadOverview>>|null;stock:number|null;receipts:number|null;pos:Awaited<ReturnType<typeof loadDashboardSales>>|null}|null>(null);
 const [day,setDay]=useState(todayKL);

 useEffect(()=>{
  const timer=window.setInterval(()=>setDay(todayKL()),30000);
  return ()=>window.clearInterval(timer);
 },[]);
 useEffect(()=>{
  let current=true;
  const today=new Date(day+'T00:00:00+08:00');
  const start=new Date(today.getTime()-6*86400000);
  const end=new Date(today.getTime()+86400000);
  setReport(null);
  void Promise.allSettled([loadOverview(),availableStock(),loadReceiptInbox(),loadDashboardSales(start,end)]).then(([overview,stock,receipts,pos])=>{
   if(current)setReport({
    day,overview:overview.status==='fulfilled'?overview.value:null,
    stock:stock.status==='fulfilled'?stock.value:null,
    receipts:receipts.status==='fulfilled'?receipts.value.length:null,
    pos:pos.status==='fulfilled'?pos.value:null,
   });
  });
  return ()=>{current=false};
 },[day,revision]);

 const active=report?.day===day?report:null;
 const today=new Date(day+'T00:00:00+08:00');
 const completed=active?.pos;
 const services=completed?.filter(s=>s.sale_type==='service'&&dayKey(new Date(s.created_at))===day);
 const points=Array.from({length:7},(_,index)=>{
  const date=new Date(today.getTime()+(index-6)*86400000);
  const total=completed?.reduce((sum,s)=>dayKey(new Date(s.created_at))===dayKey(date)?sum+s.total:sum,0)??0;
  return {date,total};
 });
 const peak=Math.max(1,...points.map(p=>p.total));
 const metrics=[
  {label:'Motor terjual bulan ini',value:active?.overview?.soldCount,icon:Bike,color:'text-yellow-300',href:'#pos'},
  {label:'Stok motosikal tersedia',value:active?.stock,icon:Package,color:'text-sky-300',href:'#inventory'},
  {label:'Servis direkod hari ini',value:services?.length,icon:Wrench,color:'text-emerald-300',href:'#pos?service=1'},
  {label:'Resit belum dicatat',value:active?.receipts,icon:Receipt,color:'text-violet-300',href:'#accounting'},
 ];

 return <main className="min-h-screen bg-[#101216] px-4 py-6 text-slate-100 sm:px-8">
  <div className="mx-auto grid max-w-7xl gap-5">
   <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-700 pb-5">
    <div><p className="text-sm font-bold text-yellow-300">3 ABDUL MOTOR</p><h1 className="text-3xl font-bold">Dashboard</h1></div>
    <nav className="flex flex-wrap gap-2" aria-label="Operasi">
     <a href="#inventory" className="btn subtle">Inventori</a><a href="#pos" className="btn subtle">POS</a><a href="#accounting" className="btn subtle">Accounting</a>
     <button type="button" className="btn subtle" disabled={!active} onClick={()=>setRevision(n=>n+1)}><RefreshCw size={16}/>Muat semula</button>
    </nav>
   </header>
   <section className="rounded-2xl border border-yellow-800/60 bg-[#211d14] p-5">
    <p className="text-sm text-slate-300">{localDate.format(today)}</p>
    <h2 className="my-2 text-2xl font-bold">Selamat datang, {name}</h2>
    <div className="mt-4 flex flex-wrap gap-2">
     <a href="#pos" className="btn primary"><Bike size={16}/>Buka POS</a>
     <a href="#pos?service=1" className="btn subtle"><Wrench size={16}/>Servis baharu</a>
     <a href="#accounting" className="btn subtle"><Camera size={16}/>Resit belanja</a>
    </div>
   </section>
   {!active&&<p role="status" className="text-sm text-slate-300">Memuatkan ringkasan…</p>}
   {active&&Object.values(active).includes(null)&&<p role="status" className="text-sm text-yellow-200">Sebahagian data belum dapat dimuatkan. Tekan Muat semula untuk cuba lagi.</p>}
   <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{metrics.map(({label,value,icon:Icon,color,href})=>
    <a key={label} href={href} className="rounded-xl border border-slate-700 bg-[#1a202a] p-4 hover:border-yellow-500">
     <Icon size={20} className={color} aria-hidden="true"/><strong className="mt-3 block text-2xl">{value??'—'}</strong><span className="text-sm text-slate-300">{label}</span>
    </a>)}</div>
   <div className="grid gap-4 lg:grid-cols-2">
    <section className="rounded-2xl border border-slate-700 bg-[#1a202a] p-5">
     <h2 className="mb-4 flex items-center gap-2 font-bold"><Wallet size={18} className="text-yellow-300"/>Kutipan bulan ini</h2>
     <dl className="grid gap-3">{[
      ['Bayaran motosikal',active?.overview?.vehicleReceipts],
      ['POS & Garaj',active?.overview?.posReceipts],
      ['Servis lama',active?.overview?.serviceReceipts],
     ].map(([label,value])=><div className="flex justify-between gap-3 border-b border-slate-700 pb-2" key={label}><dt>{label}</dt><dd className="font-bold">{typeof value==='number'?money(value):'—'}</dd></div>)}</dl>
    </section>
    <section className="rounded-2xl border border-slate-700 bg-[#1a202a] p-5">
     <h2 className="mb-4 flex items-center gap-2 font-bold"><BarChart3 size={18} className="text-yellow-300"/>Jualan POS 7 hari</h2>
     {completed?<ol className="grid grid-cols-7 gap-2">{points.map(p=><li key={dayKey(p.date)} className="min-w-0 text-center" aria-label={dayKey(p.date)+' · '+money(p.total)} title={money(p.total)}>
      <div className="flex h-24 items-end" aria-hidden="true"><div className="w-full rounded-t bg-yellow-400/80" style={{height:p.total/peak*100+'%'}}/></div><span className="text-xs text-slate-300">{weekday.format(p.date)}</span>
     </li>)}</ol>:<p className="text-sm text-slate-300">—</p>}
    </section>
   </div>
   <section className="rounded-2xl border border-slate-700 bg-[#1a202a] p-5">
    <h2 className="mb-3 font-bold">Servis hari ini</h2>
    {services?.length?<ul className="grid gap-2">{services.slice(0,5).map(s=><li key={s.id}><a href={'#pos?sale='+s.id} className="flex flex-wrap justify-between gap-2 rounded-lg bg-black/20 p-3 hover:bg-black/35"><span>{[s.plate,s.bike].filter(Boolean).join(' · ')||'Servis #'+s.id} <small className="text-slate-300">{timeLabel.format(new Date(s.created_at))}</small></span><strong>{money(s.total)}</strong></a></li>)}</ul>:<p className="text-sm text-slate-300">{services?'Tiada servis direkod hari ini.':'—'}</p>}
   </section>
  </div>
 </main>;
}
