import {LateAlert,type Late} from './late-alert';
import {useEffect,useState} from 'react';
import {adminLinks} from '../lib/admin-navigation';
import './staff-board.css';
import {CalendarDays,Clock,ScanFace,RefreshCw,AlertTriangle,CalendarCheck,Timer,Hourglass,Bike,Wrench,Package,BookOpen,Receipt} from 'lucide-react';
import {todayKL} from '../lib/accounting-model';
import {supabase} from '../lib/supabase';
import type {StaffProfile} from '../lib/staff';
import './owner-board.css';

type Log=Late&{mine:boolean;day:string;start:string;end:string|null};
type Leave={people:{id:string;joined:string|null;quota:number;used:number}[];requests:{id:string;person:string;starts:string;ends:string;state:'approved'|'pending'|'cancelled'|'rejected'}[]};
const labels={approved:'Diluluskan',pending:'Menunggu',cancelled:'Dibatalkan',rejected:'Ditolak'};
const fmt=(d:string)=>d.split('-').reverse().join('/');
const clock=(d:string)=>new Date(d).toLocaleTimeString('en-GB',{timeZone:'Asia/Kuala_Lumpur',hour:'2-digit',minute:'2-digit'});
const duration=(ms:number)=>Math.floor(ms/3600000)+'j '+Math.floor(ms/60000)%60+'m';

export function StaffDashboard({staff}:{staff:StaffProfile}){
 const [selected,pick]=useState(''),[revision,reload]=useState(0);
 const [now,tick]=useState(()=>new Date());
 const today=todayKL();
 const [current,setCurrent]=useState<Log[]|null>();
 const month=selected||today.slice(0,7);
 const [logs,setLogs]=useState<Log[]|null>(),[leave,setLeave]=useState<Leave|null>();
 useEffect(()=>{
  const update=()=>{tick(new Date());reload(n=>n+1)};
  const timer=setInterval(update,60000),minute=setInterval(()=>tick(new Date()),10000);
  window.addEventListener('focus',update);
  return ()=>{clearInterval(timer);clearInterval(minute);window.removeEventListener('focus',update)};
 },[]);
 useEffect(()=>{
  let live=true;
  const db=supabase!;
  async function read(period:string){
   const {data,error}=await db.rpc('am_attendance_view',{p_action:'read',p:{day:period+'-01'}});
   return error||!Array.isArray(data?.logs)?null:data.logs.filter((r:Log)=>r.mine===true) as Log[];
  }
  const thisMonth=today.slice(0,7);
  void read(month).then(rows=>{if(live){setLogs(rows);if(month===thisMonth)setCurrent(rows)}});
  if(month!==thisMonth)void read(thisMonth).then(rows=>{if(live)setCurrent(rows)});
  void db.rpc('staff_leave',{p_action:'read',p_data:{}}).then(({data,error})=>{
   if(live)setLeave(error?null:data);
  });
  return ()=>{live=false};
 },[month,revision,today]);
 const person=leave?.people.find(p=>p.id===staff.id);
 const requests=leave?.requests.filter(r=>r.person===staff.id)??[];
 const lateCount=logs?.filter(r=>r.late>0).length||0;
 const complete=logs?.filter(r=>r.end)??[];
 const elapsed=complete.reduce((n,r)=>n+Date.parse(r.end!)-Date.parse(r.start),0);
 const entry=current?.find(r=>r.day===today);
 const hour=Number(clock(now.toISOString()).slice(0,2));
 const shortcuts=adminLinks(staff).filter(l=>['inventory','garage','vehicles','catalogue','sales','leave'].includes(l.id));
 const pending=requests.filter(r=>r.state==='pending').length;
 const cards=[
  ['Hari hadir',logs?.length,CalendarCheck,'#61ddb0'],
  ['Tepat waktu',logs?logs.length-lateCount:null,Clock,'#75baff'],
  ['Lewat',logs?lateCount:null,AlertTriangle,'#ff8693'],
  ['Belum keluar',logs?logs.length-complete.length:null,Hourglass,'#bc9aff']
 ] as const;
 const last=month===today.slice(0,7)?today:new Date(Date.UTC(+month.slice(0,4),+month.slice(5),0)).toISOString().slice(0,10);
 const days=Array.from({length:Math.min(7,+last.slice(-2))},(_,i)=>{
  const date=new Date(Date.parse(last)-86400000*i).toISOString().slice(0,10);
  const row=logs?.find(r=>r.day===date);
  return {date,row,ms:row?.end?Date.parse(row.end)-Date.parse(row.start):0};
 }).reverse();
 const peak=Math.max(3600000,...days.map(d=>d.ms));
 return <main className="am-board am-owner staff-board">
 <header><div><small>3 ABDUL MOTOR</small><h1>Dashboard Saya</h1></div>
 <div className="am-tools">
 <a className="gold" href="#attendance"><ScanFace size={18}/>Imbas muka</a>
 <a href="#leave"><CalendarDays size={17}/>Mohon cuti</a>
 <button aria-label="Muat semula" onClick={()=>{tick(new Date());reload(n=>n+1)}}><RefreshCw size={18}/></button>
 </div></header>
 <div className="am-grid am-columns"><div>
 <section className="am-welcome">
 <h1>Selamat {hour<12?'pagi':hour<15?'tengah hari':hour<19?'petang':'malam'}, {staff.display_name}</h1>
 <strong>{clock(now.toISOString())}</strong>
 <small>{now.toLocaleDateString('ms-MY',{dateStyle:'full',timeZone:'Asia/Kuala_Lumpur'})}</small>
 <div className="am-row"><span>Masuk</span><b>{entry?clock(entry.start):'—'}</b></div>
 <div className="am-row"><span>Keluar</span><b>{entry?.end?clock(entry.end):'—'}</b></div>
 <LateAlert row={entry}/>
 </section>
 <section className="am-attention"><h2><AlertTriangle/>Perlu perhatian</h2>
 {current?<a href="#attendance" className="am-row">{entry?entry.end?'Kehadiran hari ini lengkap':'Imbas keluar sebelum pulang':new Date(today).getUTCDay()===5?'Jumaat · Kedai tutup':'Belum imbas masuk hari ini'}</a>:<small>{current===null?'Rekod hari ini gagal dimuatkan':'Memuatkan…'}</small>}
 {leave&&<a href="#leave" className="am-row">Cuti menunggu kelulusan <b>{pending}</b></a>}
 </section>
 <section><h2>Tindakan pantas</h2><div className="am-quick">{shortcuts.map(l=>{
 const Icon=l.id==='vehicles'?Bike:l.id==='garage'?Wrench:l.id==='inventory'?Package:l.id==='sales'?Receipt:l.id==='leave'?CalendarDays:BookOpen;
 return <a key={l.id} href={l.href}><Icon/>{l.label}</a>
 })}</div></section>
 </div><div>
 <div className="staff-period am-sum"><b>Kehadiran saya</b>
 <input type="month" aria-label="Bulan laporan" value={month} max={today.slice(0,7)} onChange={e=>{if(e.target.value&&e.target.validity.valid&&e.target.value!==month){setLogs(undefined);pick(e.target.value)}}}/>
 <button aria-pressed={month===today.slice(0,7)} onClick={()=>{if(month!==today.slice(0,7))setLogs(undefined);pick('')}}>Bulan ini</button></div>
 <div className="am-kpis">{cards.map(([title,value,Icon,color])=><a key={title} style={{'--accent':color} as React.CSSProperties} href="#attendance"><Icon/><strong>{value??'—'}</strong><small>{title}</small></a>)}</div>
 <section className="am-chart"><h2><Timer/>Tempoh kehadiran</h2>
 {!logs?<p>{logs===null?'Rekod gagal dimuatkan. Cuba muat semula.':'Memuatkan…'}</p>:<>
 <strong>{duration(elapsed)}</strong>
 <small>Jumlah bulan dipilih · Rekod lengkap termasuk rehat</small>
 <div className="staff-bars">{days.map(d=><div key={d.date} title={fmt(d.date)}>
 <small>{d.row?.end?duration(d.ms):d.row?'Masuk':'—'}</small>
 <i style={{height:Math.max(3,d.ms/peak*88),background:d.row?.late?'#ff8590':d.ms?'linear-gradient(#ffe0a0,#b88134)':'#586276'}}/>
 <small>{d.date.slice(-2)}/{d.date.slice(5,7)}</small></div>)}</div>
 <small>{days.length} hari terakhir dalam tempoh dipilih · Merah jika lewat</small>
 </>}</section>
 <section><h2>Rekod harian<small style={{marginLeft:'auto'}}>{month}</small></h2>
 {logs&&!logs.length&&<p>Tiada rekod bulan ini.</p>}
 <div className="am-feed">{logs?.map(r=><div className="am-row" key={r.day}><span>{fmt(r.day)}</span><b>{clock(r.start)} – {r.end?clock(r.end):'Belum keluar'}</b><LateAlert row={r}/></div>)}</div>
 </section></div>
  <div><section className="staff-leave-card"><h2><CalendarDays/>Cuti tahunan<a href="#leave">Mohon cuti →</a></h2>
 {!leave?<p>{leave===null?'Cuti gagal dimuatkan. Cuba muat semula.':'Memuatkan…'}</p>:<>
 {person?.joined&&person.quota?<><strong>{person.quota-person.used} hari</strong><p>Baki semasa daripada {person.quota} hari · {person.used} hari diluluskan</p></>:<p>Semak tarikh mula kerja dengan pemilik.</p>}
 </>}
 </section><section><h2>Permohonan saya</h2>{leave&&<>
 {!requests.length&&<small>Tiada permohonan.</small>}
 {requests.map(r=><div className="am-row" style={{flexWrap:'wrap'}} key={r.id}><span>{fmt(r.starts)}{r.ends!==r.starts?' – '+fmt(r.ends):''}</span><b style={{color:r.state==='pending'?'#ffce74':r.state==='rejected'?'#ff939d':r.state==='cancelled'?'#bac3ce':undefined}}>{labels[r.state]}</b></div>)}</>}
 </section></div></div></main>
}
