import {LateAlert,warningStyle,type Late} from './late-alert';
import {useState,useEffect} from 'react';
import {CalendarDays} from 'lucide-react';
import {supabase} from '../lib/supabase';
import {todayKL} from '../lib/accounting-model';

type Day=Late&{date:string;start:string;end:string|null;minutes:number|null};
type Person={id:string;name:string;active:boolean;days:Day[]};
const time=(d:Day)=>d.start+' – '+(d.end||'Belum keluar');
export function AttendanceReport({revision}:{revision:number}){
 const today=todayKL();
 const [monthly,toggle]=useState(false),[selected,pick]=useState('');
 const day=selected||today,month=day.slice(0,7);
 const [rows,set]=useState<Person[]>(),[failed,fail]=useState(false);
 useEffect(()=>{
  let live=true;
  async function read(){
   try{
    const {data,error}=await supabase!.rpc('am_owner_attendance',{p_month:month+'-01'});
    if(error||!Array.isArray(data))throw Error();
    if(live){set(data);fail(false)}
   }catch{if(live){fail(true);set(undefined)}}
  }
  set(undefined);fail(false);void read();
  const timer=window.setInterval(read,60000);
  return ()=>{live=false;clearInterval(timer)};
 },[month,revision]);
 const people=rows?.map(p=>({...p,days:p.days.filter(d=>monthly||d.date===day)})).filter(p=>p.active||p.days.length);
 const records=people?.flatMap(p=>p.days)||[];
 const open=records.filter(d=>!d.end).length;
 return <section><h2><CalendarDays/>Kehadiran staf<a href="#attendance">Buka rekod</a></h2>
 <div className="am-sum" style={{flexWrap:'wrap'}}>
 <div><button aria-pressed={!monthly} onClick={()=>toggle(false)}>Harian</button>
 <button aria-pressed={monthly} onClick={()=>toggle(true)}>Bulanan</button></div>
 <input aria-label={monthly?'Bulan kehadiran':'Tarikh kehadiran'} type={monthly?'month':'date'} style={{colorScheme:'dark',background:'#20232b',padding:8,borderRadius:10,maxWidth:'100%'}} max={monthly?today.slice(0,7):today} value={monthly?month:day} onChange={e=>{const v=e.target.value;if(v&&e.target.validity.valid)pick(monthly?v+'-01':v)}}/>
 <button onClick={()=>{pick('');toggle(false)}}>Hari ini</button></div>
 {failed?<p role="alert">Laporan gagal dimuatkan. Cuba muat semula dashboard.</p>:!people?<p>Memuatkan…</p>:<>
 <p>{monthly?people.filter(p=>p.days.length).length+' staf hadir · '+records.length+' rekod':records.length+' hadir · '+(people.length-records.length)+' tiada rekod'} · {open} belum keluar</p>
 {records.some(d=>d.late>0)&&<div style={warningStyle}>⚠ Lewat · {records.filter(d=>d.late>0).length} {monthly?'kali':'staf'}</div>}
 {people.map(p=>{
 const count=p.days.filter(d=>d.late>0).length;
 const minutes=p.days.reduce((n,d)=>n+(d.minutes??0),0);
 const missing=p.days.filter(d=>!d.end).length;
 const label=p.name+(p.active?'':' (tidak aktif)');
 if(!monthly||!p.days.length)return <div key={p.id} className="am-row" style={{flexWrap:'wrap'}}><span>{label}</span><b style={{color:!p.days.length?'#bfc5cf':missing?'#ffcf79':'#88dec1'}}>{p.days.length?time(p.days[0]):'Tiada rekod'}</b><LateAlert row={p.days[0]}/></div>;
 return <details key={p.id}><summary className="am-row" style={{cursor:'pointer',flexWrap:'wrap'}}><span>▸ {label}{count>0&&<small style={{color:'#ff9292'}}>⚠ Lewat {count} kali</small>}<small>{missing?missing+' belum keluar':'Lengkap'}</small></span><b>{p.days.length} hari · {Math.floor(minutes/60)}j {minutes%60}m</b></summary>
 {p.days.map(d=><div className="am-row" style={{flexWrap:'wrap'}} key={d.date}><span>{d.date}</span><span>{time(d)}</span><LateAlert row={d}/></div>)}</details>
 })}
 <small>{monthly?'Tekan nama untuk butiran. Tempoh hanya dikira bagi rekod masuk dan keluar lengkap, termasuk waktu rehat.':'Waktu Malaysia · Masuk – Keluar. Tiada rekod tidak semestinya ponteng.'}</small>
 </>}</section>
}
