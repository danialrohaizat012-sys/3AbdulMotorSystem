import {useEffect,useState} from 'react';
import {Bike,Camera,Package,Receipt,RefreshCw,Wallet,Wrench,Expand,Plus} from 'lucide-react';
import {loadOverview} from '../lib/records';
import {captureReceipt,loadReceiptInbox} from '../lib/accounting';
import {supabase} from '../lib/supabase';
import {money} from '../lib/motor';

const localDate=new Intl.DateTimeFormat('ms-MY',{dateStyle:'full',timeZone:'Asia/Kuala_Lumpur'});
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
 const [capturing,setCapturing]=useState(false);const [captureError,setCaptureError]=useState('');

 useEffect(()=>{
  const timer=window.setInterval(()=>setNow(new Date()),30000);
  return ()=>window.clearInterval(timer);
 },[]);
 useEffect(()=>{
  let current=true;
  const today=new Date(day+'T00:00:00+08:00');
  const start=today;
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
 const monthly=active?.overview;
 const services=active?.pos?.filter(s=>s.sale_type==='service'&&dayKey(new Date(s.created_at))===day);
 const outstanding=monthly&&monthly.vehicleOutstanding+monthly.serviceOutstanding;
 const metrics=[
  {label:'Stok tersedia',value:active?.stock,href:'#inventory'},
  {label:'Motor terjual bulan ini',value:monthly?.soldCount,href:'#pos?tab=sales'},
  {label:'Servis hari ini',value:services?.length,href:'#pos?service=1'},
  {label:'Kutipan motor bulan ini',value:monthly?money(monthly.vehicleReceipts):undefined,href:'#accounting'},
 ];
 async function toggleFullscreen(){
  setFullscreenError(false);
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{setFullscreenError(true)}
 }
 async function capture(file:File){
  setCapturing(true);setCaptureError('');
  try{const receipt=await captureReceipt(file);location.hash='#accounting?tab=expenses&receipt='+encodeURIComponent(receipt.id)}catch(e){setCaptureError(e instanceof Error?e.message:'Gagal menyimpan gambar resit.')}finally{setCapturing(false)}
 }
 return <main className="simple-dashboard">
  <header className="simple-header"><div><h1>Selamat datang, {name}</h1><p>{localDate.format(now)} · {timeLabel.format(now)}</p></div><div className="action-row"><button className="btn subtle" onClick={()=>setRevision(n=>n+1)} disabled={!active}><RefreshCw size={16}/>Muat semula</button>{typeof document.documentElement.requestFullscreen==='function'&&<button className="btn subtle" onClick={()=>void toggleFullscreen()}><Expand size={16}/>Skrin penuh</button>}</div></header>
  {fullscreenError&&<p className="form-note" role="status">Mod skrin penuh tidak tersedia.</p>}
  <section aria-label="Tindakan pantas" className="simple-actions">
   <a className="simple-action first" href="#inventory?add=1"><Plus size={30}/><span><b>Tambah motor</b><small>Stok baharu</small></span></a>
   <a className="simple-action" href="#pos?tab=vehicles"><Bike size={30}/><span><b>Jual motor</b><small>Pilih stok</small></span></a>
   <a className="simple-action" href="#pos?service=1"><Wrench size={30}/><span><b>Jualan garaj</b><small>Servis & upah</small></span></a>
   <label className="simple-action"><Camera size={30}/><span><b>{capturing?'Menyimpan…':'Ambil gambar resit'}</b><small>Rekod belanja</small></span><input className="sr-only" type="file" accept="image/*" capture="environment" aria-label="Ambil gambar resit" disabled={capturing} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void capture(f)}}/></label>
   <a className="simple-action" href="#accounting?tab=investors&add=1"><Wallet size={30}/><span><b>Tambah modal</b><small>Rekod pemodal</small></span></a>
  </section>
  {captureError&&<p role="alert" className="form-error">{captureError}</p>}
  <section aria-label="Ringkasan kedai">
   <h2>Ringkasan kedai</h2>
   {!active&&<p className="form-note" role="status">Memuatkan ringkasan…</p>}
   {active&&Object.values(active).includes(null)&&<p className="form-note" role="status">Sebahagian data belum dapat dimuatkan. Cuba muat semula.</p>}
   <div className="simple-stats">{metrics.map(m=><a className="simple-stat" key={m.label} href={m.href}><span>{m.label}</span><strong>{m.value??'—'}</strong></a>)}</div>
  </section>
  <div className="simple-dash-middle">
   <section className="simple-panel"><h2>Perlu perhatian</h2>
    <a className="simple-dash-row" href="#accounting?tab=debts"><span>Baki pelanggan belum diterima</span><strong>{typeof outstanding==='number'?money(outstanding):'—'}</strong></a>
    <a className="simple-dash-row" href="#accounting?tab=expenses"><span>Resit belum dicatat</span><strong>{active?.receipts??'—'}</strong></a>
    <a className="simple-dash-row" href="#accounting?tab=investors"><span>Rekod pemodal</span><strong className="text-yellow-300">Semak</strong></a>
   </section>
   <section className="simple-panel"><h2>Kutipan bulan ini</h2>
    {[
     ['Bayaran motor',monthly?.vehicleReceipts],
     ['POS & Garaj',monthly?.posReceipts],
     ['Servis lama',monthly?.serviceReceipts],
    ].map(([label,value])=><div className="simple-dash-row" key={label}><span>{label}</span><strong>{typeof value==='number'?money(value):'—'}</strong></div>)}
    <a className="simple-dash-row" href="#accounting?tab=transactions"><span>Lihat transaksi</span><strong className="text-yellow-300">Buka akaun</strong></a>
   </section>
  </div>
  <details className="simple-advanced"><summary>Laporan operasi</summary><div className="simple-dash-middle" style={{marginTop:0}}>
   <section className="simple-panel"><h2>Jualan motosikal bulan ini</h2><div className="simple-dash-row"><span>Nilai jualan motor</span><strong>{monthly?money(monthly.sales):'—'}</strong></div><div className="simple-dash-row"><span>Untung kasar motor (sebelum overhead)</span><strong>{monthly?money(monthly.grossProfit):'—'}</strong></div></section>
   <section className="simple-panel"><h2>Servis hari ini</h2>{services?.length?services.slice(0,5).map(s=><a className="simple-dash-row" key={s.id} href={'#pos?sale='+s.id}><span>{[s.plate,s.bike].filter(Boolean).join(' · ')||'Servis #'+s.id}</span><strong>{money(s.total)}</strong></a>):<p className="form-note">{services?'Tiada servis direkod hari ini.':'—'}</p>}<a className="btn subtle" href="#pos?tab=sales"><Receipt size={16}/>Rekod jualan</a></section>
  </div></details>
 </main>;
}
