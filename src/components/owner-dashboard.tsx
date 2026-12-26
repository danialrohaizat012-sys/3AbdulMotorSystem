import {AttendanceReport} from './attendance-report';
import {DivisionReport} from './division-report';
import './owner-board.css';
import {useEffect,useState} from 'react';
import {ScanFace,Search,TrendingUp,Camera,Bike,Package,Receipt,RefreshCw,Wallet,Wrench,Expand,Plus} from 'lucide-react';
import {loadOverview,loadVehicleSales} from '../lib/records';
import {captureReceipt,loadReceiptInbox} from '../lib/accounting';
import {supabase} from '../lib/supabase';
import {money} from '../lib/motor';

const localDate=new Intl.DateTimeFormat('ms-MY',{dateStyle:'full',timeZone:'Asia/Kuala_Lumpur'});
const dayKey=(value:Date)=>new Date(value.getTime()+8*3600000).toISOString().slice(0,10);
const timeLabel=new Intl.DateTimeFormat('ms-MY',{hourCycle:'h23',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kuala_Lumpur'});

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

function SupplierDue(){
 const [due,set]=useState<{count:number;total:number;pending:number}|null>(null);
 useEffect(()=>{let live=true;void supabase?.rpc('supplier_due').then(({data,error})=>{if(live&&!error)set(data)});return ()=>{live=false}},[]);
 return <a className="am-row" style={{marginBottom:16,padding:16,borderRadius:14,background:due?.count?'#54272e':'#21242d',flexWrap:'wrap'}} href={due?.count?"#purchases?due=1":"#purchases"}><span>Belum bayar supplier {due?'· '+due.count+' motor':''}{!!due?.pending&&<small>{due.pending} motor belum disemak</small>}</span><b style={{color:due?.count?'#ffb2b9':'#ffe3a3'}}>{due?money(due.total):'Semak belian'} →</b></a>
}
export function OwnerDashboard({name}:{name:string}){
 const [revision,setRevision]=useState(0);
 const [selected,pickMonth]=useState('');
 const [report,setReport]=useState<{day:string;month:string;motors:Awaited<ReturnType<typeof loadVehicleSales>>|null;overview:Awaited<ReturnType<typeof loadOverview>>|null;stock:number|null;receipts:number|null;pos:Awaited<ReturnType<typeof loadDashboardSales>>|null}|null>(null);
 const [now,setNow]=useState(()=>new Date());
 const day=dayKey(now);
 const month=selected||day.slice(0,7);
 const [fullscreenError,setFullscreenError]=useState(false);
 const [capturing,setCapturing]=useState(false);const [captureError,setCaptureError]=useState('');

 useEffect(()=>{
  const timer=window.setInterval(()=>setNow(new Date()),30000);
  return ()=>window.clearInterval(timer);
 },[]);
 useEffect(()=>{
  let current=true;
  const today=new Date(day+'T00:00:00+08:00');
  const start=new Date(+today-6*86400000);
  const end=new Date(today.getTime()+86400000);
  const first=new Date(month+'-01T00:00:00+08:00');
  const last=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),1,-8));
  const range=async<T,>(load:(a:Date,b:Date)=>Promise<T[]>)=>{
   if(+last<+start)return (await Promise.all([load(first,last),load(start,end)])).flat();
   return load(new Date(Math.min(+first,+start)),end);
  };
  setReport(null);
  void Promise.allSettled([loadOverview(),availableStock(),loadReceiptInbox(),range(loadDashboardSales),range(loadVehicleSales)]).then(([overview,stock,receipts,pos,motors])=>{
   if(current)setReport({
    day,month,motors:motors.status==='fulfilled'?motors.value:null,overview:overview.status==='fulfilled'?overview.value:null,
    stock:stock.status==='fulfilled'?stock.value:null,
    receipts:receipts.status==='fulfilled'?receipts.value.length:null,
    pos:pos.status==='fulfilled'?pos.value:null,
   });
  });
  return ()=>{current=false};
 },[day,revision,month]);

 const active=report?.day===day&&report.month===month?report:null;
 const monthly=active?.overview;
 const services=active?.pos?.filter(s=>s.sale_type==='service'&&dayKey(new Date(s.created_at))===day);
 const outstanding=monthly&&monthly.vehicleOutstanding+monthly.serviceOutstanding;
 async function toggleFullscreen(){
  setFullscreenError(false);
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{setFullscreenError(true)}
 }
 async function capture(file:File){
  setCapturing(true);setCaptureError('');
  try{const receipt=await captureReceipt(file);location.hash='#accounting?tab=expenses&receipt='+encodeURIComponent(receipt.id)}catch(e){setCaptureError(e instanceof Error?e.message:'Gagal menyimpan gambar resit.')}finally{setCapturing(false)}
 }
 const [period,setPeriod]=useState(3);
 const [query,setQuery]=useState('');
 const weekStart=dayKey(new Date(+new Date(day+'T00:00:00+08:00')-6*86400000));
 const recent=active?.pos?.filter(s=>dayKey(new Date(s.created_at))>=weekStart);
 const rows=recent?.filter(s=>[s.plate,s.bike,'#'+s.id].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
 const ready=!!active?.motors&&!!active.pos;
 const entries=[
  ...(active?.motors||[]).map(m=>({date:dayKey(new Date(m.soldAt)),category:'Motor',value:m.price,seller:m.saleSeller?.trim()||'Tanpa nama'})),
  ...(active?.pos||[]).map(p=>({date:dayKey(new Date(p.created_at)),category:p.sale_type==='service'?'Servis':'Kaunter',value:p.total,seller:''}))
 ];
 const points=Array.from({length:7},(_,i)=>{
  const date=new Date(+new Date(day+'T00:00:00+08:00')-(6-i)*86400000);
  const key=dayKey(date);
  return {date,key,total:entries.reduce((n,r)=>n+(r.date===key?r.value:0),0)};
 });
 const chosen=entries.filter(r=>period===3?r.date.startsWith(month):period===2?r.date>=weekStart:r.date===points[6-period].key);
 const total=chosen.reduce((sum,r)=>sum+r.value,0);
 const sellers=Array.from(new Set(chosen.map(r=>r.seller).filter(Boolean)));
 const peak=Math.max(1,...points.map(p=>p.total));
 const hour=Number(timeLabel.format(now).slice(0,2));
 const metrics=[
  ['Stok tersedia',active?.stock,Package,'#inventory','#66dbe3'],
  ['Motor terjual · bulan ini',monthly?.soldCount,Bike,'#pos?tab=sales','#b69aff'],
  ['Servis hari ini',services?.length,Wrench,'#pos?tab=sales&kind=garage','#6ee2ae'],
  ['Resit belum dicatat',active?.receipts,Receipt,'#accounting?tab=expenses','#f6bf68']
 ] as const;
 const todaySales=entries.filter(r=>r.date===day);
 const todayCount=(category:string)=>todaySales.filter(r=>r.category===category).length;
 return <main className="am-board am-owner">
  <header>
    <label className="am-find" onKeyDown={e=>{if(e.key==="Enter")document.getElementById("recent-pos")?.scrollIntoView({behavior:"smooth"})}}><Search size={17}/><input type="search" placeholder="Cari jualan POS · plat, motor atau ID (7 hari)" aria-label="Cari jualan POS 7 hari" value={query} onChange={e=>setQuery(e.target.value)}/></label>
   <div className="am-tools"><a href="#attendance"><ScanFace size={18}/>Imbas muka</a><button aria-label="Muat semula" title="Muat semula" disabled={!active} onClick={()=>{setNow(new Date());setRevision(n=>n+1)}}><RefreshCw size={18}/></button>
   {document.fullscreenEnabled&&<button aria-label="Skrin penuh" title="Skrin penuh" onClick={toggleFullscreen}><Expand size={18}/></button>}
   <a className="gold" href="#inventory?add=1"><Plus size={18}/>Tambah motor</a></div>
  </header>
  {fullscreenError&&<p role="alert">Skrin penuh tidak tersedia.</p>}
  {!active?<p role="status">Memuatkan ringkasan…</p>:Object.values(active).includes(null)&&<p role="alert">Sebahagian data belum tersedia. Cuba muat semula.</p>}
  <div className="am-grid am-columns"><div>
   <section className="am-welcome">
    <h1>Selamat {hour<12?'pagi':hour<15?'tengah hari':hour<19?'petang':'malam'}, {name}</h1>
    <strong>{timeLabel.format(now)}</strong><small>{localDate.format(now)}</small>
    <div className="am-row"><span>Motor terjual hari ini</span><b>{ready?todayCount('Motor'):'—'}</b></div>
    <div className="am-row"><span>Servis hari ini</span><b>{services?.length??'—'}</b></div>
    <div className="am-row"><span>Jualan hari ini</span><b>{ready?money(points[6].total):'—'}</b></div>
   </section>
   <section className="am-attention"><h2>Perlu perhatian</h2>
    <SupplierDue key={revision}/>
    <a className="am-row" href="#accounting?tab=expenses"><span>Resit belum dicatat</span><b>{active?.receipts??'—'}</b></a>
    <a className="am-row" href="#accounting?tab=debts"><span>Baki pelanggan</span><b>{typeof outstanding==='number'?money(outstanding):'—'}</b></a>
   </section>
   <section><h2>Tindakan pantas</h2><div className="am-quick">
    <a href="#pos?tab=vehicles"><Bike/>Jual motor</a><a href="#pos?service=1"><Wrench/>Garaj</a>
    <label><Camera/>{capturing?'Menyimpan…':'Ambil gambar resit'}<input className="sr-only" type="file" accept="image/*" capture="environment" disabled={capturing} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void capture(f)}}/></label>
    <a href="#accounting?tab=investors&add=1"><Wallet/>Tambah modal</a></div>
    {captureError&&<p role="alert">{captureError}</p>}
    <a className="am-row" href="#accounting?tab=investors">Rekod pemodal <span>Semak →</span></a>
   </section>
  </div><div>
  <div className="am-kpis">{metrics.map(([title,value,Icon,href,color])=><a key={title} href={href} style={{'--accent':color} as React.CSSProperties}><Icon/><div><strong>{value??'—'}</strong><small>{title}</small></div></a>)}</div>
   <section className="am-chart">
    <h2><TrendingUp/>Laporan jualan<a href="#pos?tab=sales">Lihat rekod</a></h2>
    <div className="am-sum"><div><strong>{ready?money(total):'—'}</strong><small>{ready?chosen.length+' jualan · selepas diskaun':'Menunggu data jualan'}</small></div>
    <div style={{flexWrap:'wrap'}}>{['Hari ini','Semalam','7 hari','Bulanan'].map((title,i)=><button key={title} aria-pressed={i===period} onClick={()=>setPeriod(i)}>{title}</button>)}</div></div>
    {period===3&&<label className="am-row">Bulan laporan<input type="month" aria-label="Bulan laporan" style={{colorScheme:'dark',background:'#20232b',borderRadius:8,padding:8,maxWidth:'64%'}} max={day.slice(0,7)} value={month} onChange={e=>{if(e.target.validity.valid&&/^\d{4}-\d{2}$/.test(e.target.value))pickMonth(e.target.value===day.slice(0,7)?'':e.target.value)}}/></label>}
    {ready&&<>
     {['Motor','Servis','Kaunter'].map(category=>{
      const group=chosen.filter(r=>r.category===category);
      return <div className="am-row" key={category}><span>{category} · {group.length}{category==='Motor'?' biji':''}</span><b>{money(group.reduce((n,r)=>n+r.value,0))}</b></div>
     })}
     {sellers.length>0&&<details open style={{marginTop:14}}><summary style={{cursor:'pointer',color:'#f3ce87'}}>Jualan motor ikut penjual</summary>
     {sellers.map(name=>{const group=chosen.filter(r=>r.seller===name);return <div className="am-row" key={name}><span>{name} · {group.length} biji</span><b>{money(group.reduce((n,r)=>n+r.value,0))}</b></div>})}</details>}
     <small style={{marginTop:18}}>Trend semua jualan · 7 hari terkini</small>
     <div className="am-bars" aria-label="Semua jualan tujuh hari terakhir">{points.map(({date,total})=><div key={+date} title={money(total)} aria-label={localDate.format(date)+' '+money(total)}><small>{total>=100000?(total/100000).toFixed(1)+'k':Number((total/100).toFixed(2))}</small><i style={{height:Math.max(2,total/peak*115)}}/><small>{date.toLocaleDateString('ms-MY',{weekday:'short',timeZone:'Asia/Kuala_Lumpur'})}</small></div>)}</div>
    </>}
   </section>
   <DivisionReport key={month+revision} month={month}/>
   <section><h2><Wallet/>Kewangan kedai</h2>
   {([['Kutipan motor bulan ini',monthly?.vehicleReceipts,'transactions'],['Kutipan POS & garaj bulan ini',monthly?.posReceipts,'transactions'],['Untung kasar motor bulan ini',monthly?.grossProfit,'reports'],['Baki pelanggan',outstanding,'debts']] as const).map(([title,val,tab])=><a key={title} className="am-row" href={'#accounting?tab='+tab}><span>{title}</span><b>{typeof val==='number'?money(val):'—'}</b></a>)}</section>
  </div><div>
   <section id="recent-pos"><h2>Jualan POS terkini<a href="#pos?tab=sales">Lihat semua</a></h2>
    <div className="am-feed">{rows?.map(s=><a className="am-row" href={'#pos?sale='+s.id} key={s.id}><span>{s.plate||s.bike||'Jualan #'+s.id}<small>{s.sale_type==='service'?'Garaj':'Kaunter'} · {new Date(s.created_at).toLocaleString('ms-MY',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Kuala_Lumpur'})}</small></span><b>{money(s.total)}</b></a>)}
    {rows&&!rows.length&&<p>{query?'Tiada jualan sepadan.':'Tiada jualan POS dalam tujuh hari ini.'}</p>}</div>
   </section>
   <AttendanceReport revision={revision}/>
  </div></div>
 </main>;
}
