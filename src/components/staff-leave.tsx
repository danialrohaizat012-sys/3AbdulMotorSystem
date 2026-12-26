import {StaffEditor} from './staff-access';
import {useEffect,useState,useRef} from 'react';
import {CalendarDays} from 'lucide-react';
import {supabase} from '../lib/supabase';
import {todayKL} from '../lib/accounting-model';
import type {StaffProfile} from '../lib/staff';
import './transport.css';
import './leave.css';

const states={pending:'Menunggu',approved:'Diluluskan',cancelled:'Dibatalkan',rejected:'Ditolak'};
type Data={
 people:{id:string;name:string;joined:string|null;first:string;last:string;quota:number;used:number}[];
 requests:{id:string;person:string;starts:string;ends:string;days:number;reason:string;state:keyof typeof states}[];
 holidays:{day:string;label:string}[];
};
const fmt=(s:string)=>s.split('-').reverse().join('/');
export function StaffLeave({staff}:{staff:StaffProfile}){
 const boss=staff.role==='owner';
 const [adding,add]=useState(false);
 async function created(id:string,date:string){
  add(false);
  await act('read');
  if(!id){tell('Akaun telah dibuat. Isi tarikh mula kerja pada baris staf.');return}
  await act('join',{person:id,start:date},true);
 }
 const [data,set]=useState<Data>(),[busy,wait]=useState(false),[message,tell]=useState('');
 const [who,choose]=useState(staff.id),[a,start]=useState(''),[b,end]=useState(''),[reason,note]=useState('');
 const [filter,show]=useState(''),seq=useRef(0);
 async function act(action:string,payload:Record<string,string>={},createdNow=false){
  const i=++seq.current;wait(true);tell('');
  try{
   const {data,error}=await supabase!.rpc('staff_leave',{p_action:action,p_data:payload});
   if(error)throw Error(error.message);
   if(i!==seq.current)return;
   set(data);
   if(createdNow){tell('Akaun dan tarikh mula kerja disimpan. Staf perlu menukar kata laluan pada log masuk pertama.');return}
   if(action==='request'){start('');end('');note('');show('')}
   if(action!=='read')tell(action==='request'?'Permohonan dihantar untuk kelulusan.':'Rekod dikemas kini.');
  }catch(e){if(i===seq.current)tell(createdNow?'Akaun sudah dibuat. Muat semula dan semak tarikh mula kerja pada baris staf.':e instanceof Error?e.message:'Gagal memuatkan rekod.')}
  finally{if(i===seq.current)wait(false)}
 }
 useEffect(()=>{void act('read');return ()=>{seq.current++}},[]);
 const person=data?.people.find(p=>p.id===who);
 const requests=data?.requests.filter(r=>!filter||r.state===filter)||[];
 const preview=a&&b&&a<=b?Array.from({length:Math.min(366,1+(Date.parse(b)-Date.parse(a))/86400000)},(_,i)=>new Date(Date.parse(a)+86400000*i)).filter(d=>d.getUTCDay()!==5&&!data?.holidays.some(h=>h.day===d.toISOString().slice(0,10))).length:0;
 return <main className="transport-page leave-page">
 {boss&&adding&&<StaffEditor initial={null} withStart onClose={()=>add(false)} onSaved={created}/>}
 <div className="action-row"><h1><CalendarDays/>Cuti tahunan</h1>{boss&&<button className="btn primary" disabled={busy} onClick={()=>add(true)}>+ Tambah Staf</button>}<button className="btn subtle" disabled={busy} onClick={()=>act('read')}>Muat semula</button></div>
 <p>Kurang 2 tahun · 8 hari　 2 hingga bawah 5 tahun · 12 hari　 5 tahun ke atas · 16 hari</p>
 <div role="status" className="leave-msg">{busy?'Memuatkan…':message}</div>
 {data&&<>
 <section><h2>{boss?'Baki cuti semua staf':'Baki cuti saya'}</h2>
 <p className="muted">Mengikut ulang tahun kerja. Cuti boleh dipohon sejak tarikh mula kerja. Hanya cuti diluluskan ditolak.</p>
 {data.people.map(p=><div className="leave-line" key={p.id}>
 <div><b>{p.name}</b><small>{p.joined?'Mula kerja '+fmt(p.joined):'Tarikh mula kerja belum diisi'}</small></div>
 {p.joined&&<div><b style={{color:'#8ce8c8'}}>{p.quota?'Baki '+(p.quota-p.used)+' / '+p.quota+' hari':'Semak tarikh mula kerja'}</b><small>{fmt(p.first)} – {fmt(p.last)} · {p.used} hari diluluskan</small></div>}
 {boss&&<form className="action-row" onSubmit={e=>{e.preventDefault();const value=String(new FormData(e.currentTarget).get('joined'));if(confirm('Tarikh mula kerja '+p.name+' pada '+fmt(value)+'?'))void act('join',{person:p.id,start:value})}}>
 <input name="joined" type="date" aria-label={'Mula kerja '+p.name} max={todayKL()} required defaultValue={p.joined||''}/><button className="btn subtle" disabled={busy}>Simpan</button></form>}
 </div>)}
 </section>
 <section><h2>Mohon cuti</h2>
 <form onSubmit={e=>{e.preventDefault();void act('request',{person:who,start:a,end:b,reason})}}>
 <fieldset disabled={busy}>
 {boss&&<label className="field">Staf<select value={who} onChange={e=>choose(e.target.value)}>{data.people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
 <label className="field">Dari<input type="date" required min={boss?person?.joined||undefined:todayKL()} value={a} onChange={e=>{start(e.target.value);if(b<e.target.value)end(e.target.value)}}/></label>
 <label className="field">Hingga<input type="date" required min={a} value={b} onChange={e=>end(e.target.value)}/></label>
 <label className="field">Catatan (pilihan)<input maxLength={300} value={reason} onChange={e=>note(e.target.value)}/></label>
 <div><p>{!person?.joined?'Owner perlu isi tarikh mula kerja dahulu.':preview+' hari bekerja · Jumaat dan cuti umum berdaftar dikecualikan.'}</p>
 <button className="btn primary" disabled={!person?.joined||!preview}>Hantar permohonan</button></div>
 </fieldset></form></section>
 <section><div className="action-row"><h2>Permohonan · {data.requests.filter(r=>r.state==='pending').length} menunggu</h2>
 <select aria-label="Tapis status" value={filter} onChange={e=>show(e.target.value)}><option value="">Semua</option>{Object.entries(states).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></div>
 {!requests.length&&<p>Tiada permohonan.</p>}
 {requests.map(r=><div key={r.id} className="leave-line"><div><b>{data.people.find(p=>p.id===r.person)?.name}</b><small>{fmt(r.starts)} – {fmt(r.ends)} · {r.days} hari</small>{r.reason}</div>
 <b style={{color:r.state==='approved'?'#90efc4':r.state==='pending'?'#ffe286':'#ffa9a9'}}>{states[r.state]}</b>
 <div className="action-row">{(r.state==='pending'?(boss?['approve','reject']:['cancel']):boss&&r.state==='approved'?['cancel']:[]).map(action=>{
 const title=action==='approve'?'Luluskan':action==='reject'?'Tolak':'Batalkan';
 return <button className={'btn '+(action==='approve'?'primary':'subtle')} key={action} disabled={busy} onClick={()=>{if(confirm(title+' cuti '+fmt(r.starts)+' – '+fmt(r.ends)+'?'))void act(action,{id:r.id})}}>{title}</button>
 })}</div></div>)}</section>
 <section><h2>Cuti umum berbayar & hari ganti</h2>
 <p>Jumaat ialah hari rehat. {boss&&'Daftar tarikh cuti kedai termasuk hari ganti. Perubahan akan mengira semula baki.'}</p>
 {boss&&<form className="action-row" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void act('holiday',{start:String(f.get('date')),label:String(f.get('label'))})}}>
 <input required type="date" name="date" aria-label="Tarikh cuti umum"/><input required name="label" maxLength={100} placeholder="Nama cuti"/><button disabled={busy} className="btn primary">Simpan cuti umum</button></form>}
 {!data.holidays.length&&<p>Belum ada tarikh didaftarkan.</p>}
 {data.holidays.map(h=><div key={h.day} className="leave-line">{fmt(h.day)} · {h.label}{boss&&<button className="btn subtle" disabled={busy} onClick={()=>{if(confirm('Buang '+h.label+' dan kira semula baki?'))void act('remove',{start:h.day})}}>Buang</button>}</div>)}</section>
 </>}
 </main>
}
