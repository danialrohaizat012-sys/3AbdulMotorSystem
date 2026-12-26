import {LateAlert,type Late} from './late-alert';
import {useEffect,useState} from 'react';
import {CalendarDays,Clock,ScanFace,RefreshCw} from 'lucide-react';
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
 const [today,setToday]=useState(todayKL);
 const month=selected||today.slice(0,7);
 const [logs,setLogs]=useState<Log[]|null>(),[leave,setLeave]=useState<Leave|null>();
 useEffect(()=>{
  const update=()=>{setToday(todayKL());reload(n=>n+1)};
  const timer=setInterval(update,60000);
  window.addEventListener('focus',update);
  return ()=>{clearInterval(timer);window.removeEventListener('focus',update)};
 },[]);
 useEffect(()=>{
  let live=true;
  const db=supabase!;
  void db.rpc('am_attendance_view',{p_action:'read',p:{day:month+'-01'}}).then(({data,error})=>{
   if(live)setLogs(error||!Array.isArray(data?.logs)?null:data.logs.filter((r:Log)=>r.mine===true));
  });
  void db.rpc('staff_leave',{p_action:'read',p_data:{}}).then(({data,error})=>{
   if(live)setLeave(error?null:data);
  });
  return ()=>{live=false};
 },[month,revision]);
 const person=leave?.people.find(p=>p.id===staff.id);
 const requests=leave?.requests.filter(r=>r.person===staff.id)??[];
 const lateCount=logs?.filter(r=>r.late>0).length||0;
 const complete=logs?.filter(r=>r.end)??[];
 const elapsed=complete.reduce((n,r)=>n+Date.parse(r.end!)-Date.parse(r.start),0);
 const entry=logs?.find(r=>r.day===today);
 return <main className="am-board">
 <header><div><small>3 ABDUL MOTOR · {fmt(today)}</small><h1>Salam, {staff.display_name}</h1></div>
 <div className="am-tools"><button aria-label="Muat semula" onClick={()=>reload(n=>n+1)}><RefreshCw size={18}/></button>
 <a className="gold" href="#attendance"><ScanFace/>Imbas muka</a></div></header>
 <div className="am-grid" style={{marginTop:20}}><div>
 <section className="am-chart"><h2><Clock/>Kehadiran saya</h2>
 <div className="am-sum"><input type="month" aria-label="Bulan laporan" value={month} max={today.slice(0,7)} style={{background:'#20232b',colorScheme:'dark',borderRadius:10,padding:10,maxWidth:'100%'}} onChange={e=>{if(e.target.value&&e.target.validity.valid&&e.target.value!==month){setLogs(undefined);pick(e.target.value)}}}/>
 <button aria-pressed={month===today.slice(0,7)} onClick={()=>{if(month!==today.slice(0,7))setLogs(undefined);pick('')}}>Bulan ini</button></div>
 {!logs?<p>{logs===null?'Rekod gagal dimuatkan. Cuba muat semula.':'Memuatkan…'}</p>:<>
 {month===today.slice(0,7)&&<p>Hari ini · {entry?'Masuk '+clock(entry.start)+(entry.end?' · Keluar '+clock(entry.end):' · Belum keluar'):'Belum ada rekod masuk'}</p>}
 <LateAlert row={entry}/>
 <div className="am-row"><span>Lewat bulan dipilih</span><b style={{color:lateCount?'#ff9292':undefined}}>{lateCount} kali</b></div>
 <div className="am-row"><span>Hari hadir</span><b>{logs.length} hari</b></div>
 <div className="am-row"><span>Tempoh kehadiran</span><b>{duration(elapsed)}</b></div>
 <small>Rekod lengkap sahaja, termasuk waktu rehat.</small>
 <p>{logs.length-complete.length} rekod tanpa waktu keluar</p>
 {logs.map(r=><div className="am-row" style={{flexWrap:'wrap'}} key={r.day}><span>{fmt(r.day)}</span><b>{clock(r.start)} – {r.end?clock(r.end):'Belum keluar'}</b><LateAlert row={r}/></div>)}
 </>}</section></div>
 <div><section><h2><CalendarDays/>Cuti tahunan semasa<a href="#leave">Mohon cuti →</a></h2>
 {!leave?<p>{leave===null?'Cuti gagal dimuatkan. Cuba muat semula.':'Memuatkan…'}</p>:<>
 {person?.joined&&person.quota?<><strong>{person.quota-person.used} hari</strong><p>Baki daripada {person.quota} hari · {person.used} hari diluluskan</p></>:<p>Semak tarikh mula kerja dengan pemilik.</p>}
 <h2>Permohonan saya</h2>
 {!requests.length&&<small>Tiada permohonan.</small>}
 {requests.map(r=><div className="am-row" style={{flexWrap:'wrap'}} key={r.id}><span>{fmt(r.starts)}{r.ends!==r.starts?' – '+fmt(r.ends):''}</span><b>{labels[r.state]}</b></div>)}</>}
 </section></div></div></main>
}
