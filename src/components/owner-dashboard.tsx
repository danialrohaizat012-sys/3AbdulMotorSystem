import {useEffect,useState} from 'react';
import {BarChart3,Bike,Camera,Package,Receipt,RefreshCw,Wallet,Wrench,LayoutDashboard,AlertCircle,Expand,Plus} from 'lucide-react';
import {loadOverview} from '../lib/records';
import {loadReceiptInbox} from '../lib/accounting';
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
 const [now,setNow]=useState(()=>new Date());
 const day=dayKey(now);
 const [fullscreenError,setFullscreenError]=useState(false);

 useEffect(()=>{
  const timer=window.setInterval(()=>setNow(new Date()),30000);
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

 const monthly=active?.overview;
 const outstanding=monthly&&monthly.vehicleOutstanding+monthly.serviceOutstanding;
 const posToday=points[6].total;
 const weekTotal=points.reduce((sum,p)=>sum+p.total,0);
 const panel='min-w-0 rounded-2xl border border-white/10 bg-[#171c25] p-4 sm:p-5';
 const menu=[
  {label:'Dashboard',href:'#dashboard',icon:LayoutDashboard},
  {label:'Inventori',href:'#inventory',icon:Package},
  {label:'POS & Jualan',href:'#pos',icon:Bike},
  {label:'Garaj',href:'#pos?service=1',icon:Wrench},
  {label:'Accounting',href:'#accounting',icon:Wallet},
  {label:'Akses staf',href:'#staff',icon:Receipt},
 ];
 async function toggleFullscreen(){
  setFullscreenError(false);
  try{
   if(document.fullscreenElement)await document.exitFullscreen();
   else await document.documentElement.requestFullscreen();
  }catch{setFullscreenError(true)}
 }

 return <main className="min-h-screen w-full bg-[#0d1016] p-3 text-slate-100 sm:p-5">
  <div className="grid items-start gap-4 lg:grid-cols-[185px_minmax(0,1fr)] 2xl:grid-cols-[224px_minmax(0,1fr)]">
   <aside className={panel+' lg:sticky lg:top-4'}>
    <a href="#dashboard" className="mb-5 flex items-center gap-3"><img src="./logo-320.webp" width="44" height="39" alt=""/><span className="text-sm font-extrabold tracking-wide text-yellow-300">3 ABDUL MOTOR</span></a>
    <nav className="grid grid-cols-2 gap-1 lg:grid-cols-1" aria-label="Operasi">
     {menu.map(({label,href,icon:Icon})=><a key={href} href={href} aria-current={href==='#dashboard'?'page':undefined} className={'flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm '+(href==='#dashboard'?'bg-yellow-300/10 font-semibold text-yellow-200':'text-slate-300 hover:bg-white/5')}><Icon size={16} aria-hidden="true"/>{label}</a>)}
    </nav>
   </aside>
   <div className="min-w-0">
    <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
     <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Dashboard</h1>
     <div className="flex flex-wrap gap-2">
      {typeof document.documentElement.requestFullscreen==='function'&&<button type="button" className="btn subtle" onClick={()=>void toggleFullscreen()}><Expand size={16}/>Skrin penuh</button>}
      <button type="button" className="btn subtle" disabled={!active} onClick={()=>setRevision(n=>n+1)}><RefreshCw size={16}/>Muat semula</button>
      <a href="#pos?service=1" className="btn primary"><Plus size={16}/>Servis baharu</a>
     </div>
    </header>
    {fullscreenError&&<p role="status" className="mb-3 text-sm text-yellow-200">Pelayar tidak dapat membuka mod skrin penuh.</p>}
    {!active&&<p role="status" className="mb-3 text-sm text-slate-300">Memuatkan ringkasan…</p>}
    {active&&Object.values(active).includes(null)&&<p role="status" className="mb-3 text-sm text-yellow-200">Sebahagian data belum dapat dimuatkan. Tekan Muat semula untuk cuba lagi.</p>}
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1.15fr)]">
     <div className="grid content-start gap-4 sm:grid-cols-2 xl:grid-cols-1">
      <section className={panel+' border-yellow-800/60 bg-gradient-to-br from-[#302514] to-[#181b24]'}>
       <h2 className="text-lg font-bold">Selamat datang, {name}</h2>
       <p className="my-2 text-4xl font-extrabold tabular-nums text-yellow-200">{timeLabel.format(now)}</p>
       <p className="text-sm text-slate-300">{localDate.format(today)}</p>
      </section>
      <section className={panel}>
       <h2 className="mb-3 flex items-center gap-2 font-bold"><AlertCircle size={18} className="text-yellow-300"/>Perlu perhatian</h2>
       <div className="grid gap-2">
        <a href="#accounting" className="rounded-lg bg-rose-400/10 p-3 hover:bg-rose-400/15"><span className="block text-sm text-slate-300">Baki belum diterima</span><strong className="text-rose-200">{typeof outstanding==='number'?money(outstanding):'—'}</strong></a>
        <a href="#accounting" className="rounded-lg bg-violet-400/10 p-3 hover:bg-violet-400/15"><span className="block text-sm text-slate-300">Resit belum dicatat</span><strong className="text-violet-200">{active?.receipts??'—'}</strong></a>
       </div>
      </section>
     </div>

     <div className="grid min-w-0 content-start gap-4">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">{metrics.map(({label,value,icon:Icon,color,href})=>
       <a key={label} href={href} className="min-w-0 rounded-xl border border-white/10 bg-[#171c25] p-3 hover:border-yellow-500/50">
        <Icon size={19} className={color} aria-hidden="true"/><strong className="mt-2 block text-2xl tabular-nums">{value??'—'}</strong><span className="text-xs text-slate-300">{label}</span>
       </a>)}</div>
      <div className="grid grid-cols-2 gap-3">
       <section className={panel+' border-yellow-800/60 bg-[#211d17]'}><h2 className="text-sm text-yellow-200">Jualan POS hari ini</h2><p className="mt-2 break-words text-xl font-bold tabular-nums">{completed?money(posToday):'—'}</p></section>
       <section className={panel}><h2 className="text-sm text-slate-300">Kutipan POS & Garaj bulan ini</h2><p className="mt-2 break-words text-xl font-bold tabular-nums">{typeof monthly?.posReceipts==='number'?money(monthly.posReceipts):'—'}</p></section>
      </div>
      <section className={panel}>
       <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 className="flex items-center gap-2 font-bold"><BarChart3 size={18} className="text-yellow-300"/>Jualan POS 7 hari</h2>{completed&&<strong className="text-sm tabular-nums text-yellow-200">{money(weekTotal)}</strong>}</div>
       {completed?<ol className="grid grid-cols-7 gap-2">{points.map((p,index)=><li key={dayKey(p.date)} className="min-w-0 text-center" aria-label={dayKey(p.date)+' · '+money(p.total)} title={money(p.total)}>
        <div className="flex h-28 items-end rounded-t bg-white/5" aria-hidden="true"><div className={'w-full rounded-t '+(index===6?'bg-yellow-300':'bg-yellow-300/45')} style={{height:p.total/peak*100+'%'}}/></div><span className="mt-1 block text-xs text-slate-300">{weekday.format(p.date)}</span>
       </li>)}</ol>:<p className="text-sm text-slate-300">—</p>}
      </section>
     </div>

     <div className="grid min-w-0 content-start gap-4 sm:grid-cols-2 xl:grid-cols-1">
      <section className={panel}>
       <div className="mb-3 flex items-center justify-between gap-2"><h2 className="flex items-center gap-2 font-bold"><Wrench size={17} className="text-sky-300"/>Servis hari ini</h2><span className="text-sm text-slate-300">{services?.length??'—'}</span></div>
       {services?.length?<ul className="grid gap-2">{services.slice(0,5).map(s=><li key={s.id}><a href={'#pos?sale='+s.id} className="flex flex-wrap justify-between gap-2 rounded-lg border border-white/5 bg-white/5 p-2.5 text-sm hover:border-sky-400/40"><span className="min-w-0 break-words">{[s.plate,s.bike].filter(Boolean).join(' · ')||'Servis #'+s.id}<small className="block text-slate-300">{timeLabel.format(new Date(s.created_at))}</small></span><strong>{money(s.total)}</strong></a></li>)}</ul>:<p className="text-sm text-slate-300">{services?'Tiada servis direkod hari ini.':'—'}</p>}
      </section>
      <section className={panel}>
       <h2 className="mb-3 font-bold">Kutipan bulan ini</h2>
       <dl className="grid gap-2 text-sm">{[
        ['Bayaran motosikal',monthly?.vehicleReceipts],
        ['POS & Garaj',monthly?.posReceipts],
        ['Servis lama',monthly?.serviceReceipts],
       ].map(([label,value])=><div className="flex justify-between gap-2 border-b border-white/10 pb-2" key={label}><dt className="text-slate-300">{label}</dt><dd className="font-bold tabular-nums">{typeof value==='number'?money(value):'—'}</dd></div>)}</dl>
       <a href="#accounting" className="mt-3 inline-flex items-center gap-2 text-sm text-yellow-200 hover:underline"><Camera size={16}/>Resit belanja</a><a href="#accounting?tab=investors" className="mt-3 ml-4 inline-flex items-center gap-2 text-sm text-yellow-200 hover:underline"><Wallet size={16}/>Rekod Pemodal</a>
      </section>
     </div>
    </div>
   </div>
  </div>
 </main>;
}
