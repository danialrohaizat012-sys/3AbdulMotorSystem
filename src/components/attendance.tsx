import {LateAlert,warningStyle,type Late} from './late-alert';
import {useState,useEffect,useRef} from 'react';
import {supabase} from '../lib/supabase';
import type {StaffProfile} from '../lib/staff';
import {todayKL} from '../lib/accounting-model';
import './leave.css';
type Data={cutoff:number;ready:boolean;site?:{lat:number;lng:number};logs:(Late&{person:string;name:string;day:string;start:string;end:string|null;mine:boolean})[]};
const clock=(date:string|null)=>date?new Date(date).toLocaleTimeString('en-GB',{timeZone:'Asia/Kuala_Lumpur',hour:'2-digit',minute:'2-digit'}):'Belum keluar';
async function locate(){
 if(!navigator.geolocation)throw Error('Telefon tidak menyokong lokasi.');
 const {coords:{latitude:lat,longitude:lng,accuracy}}=await new Promise<GeolocationPosition>((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,()=>reject(Error('Benarkan lokasi tepat dan cuba semula di depan kedai.')),{maximumAge:0,timeout:20000,enableHighAccuracy:true}));
 return {lat,lng,accuracy};
}
type Person={id:string;name:string;registered:boolean;active:boolean};
async function call(op:string,args:object={}){
 const {data,error}=await supabase!.rpc('am_scan',{op,args});
 if(error)throw Error(error.code==='P0001'?error.message:'Permintaan gagal. Semak rekod sebelum cuba semula.');
 return data;
}
let loaded:Promise<any>|undefined;
function models(){
 if(!loaded)loaded=(async()=>{
  if(!(window as any).faceapi)await new Promise<void>((resolve,reject)=>{
   const script=document.createElement('script');script.src='/scan/face-api.js';
   script.onload=()=>resolve();script.onerror=()=>reject(Error('Gagal memuatkan pengimbas.'));document.head.append(script);
  });
  const api=(window as any).faceapi;
  if(!await api.tf.setBackend("webgl").catch(()=>false))await api.tf.setBackend("cpu");
  await api.tf.ready();
  await Promise.all([api.nets.tinyFaceDetector,api.nets.faceLandmark68Net,api.nets.faceRecognitionNet].map(n=>n.loadFromUri('/scan')));
  return api;
 })().catch(e=>{loaded=undefined;throw e});
 return loaded;
}
async function sample(video:HTMLVideoElement,pose:number){
 const api=await models();
 const deadline=Date.now()+16000;
 while(video.isConnected&&video.srcObject&&Date.now()<deadline){
  await new Promise(r=>setTimeout(r,180));
  const faces=await api.detectAllFaces(video,new api.TinyFaceDetectorOptions({inputSize:320,scoreThreshold:0.55})).withFaceLandmarks().withFaceDescriptors();
  if(faces.length!==1||faces[0].detection.box.width<video.videoWidth*.24)continue;
  const pts=faces[0].landmarks.positions;
  const yaw=(pts[30].x-(pts[36].x+pts[45].x)/2)/Math.abs(pts[45].x-pts[36].x);
  if(pose?yaw*pose>=.15:Math.abs(yaw)<.11)return {yaw,vector:Array.from(faces[0].descriptor)};
 }
 throw Error('Imbasan tidak jelas. Pastikan satu muka sahaja, cukup cahaya dan ikut arah anak panah.');
}
export function Attendance({staff}:{staff:StaffProfile}){
 const owner=staff.role==='owner';
 const [month,pick]=useState(todayKL().slice(0,7)),[data,set]=useState<Data>(),[busy,wait]=useState(false),[message,say]=useState('');
 const video=useRef<HTMLVideoElement>(null);
 const [people,list]=useState<Person[]>([]),[hint,guide]=useState('');
 useEffect(()=>()=>{const v=stream.current;v?.getTracks().forEach(t=>t.stop())},[]);
 const stream=useRef<MediaStream|null>(null);
 const [current,setCurrent]=useState<Data>();
 const today=current?.logs.find(r=>r.mine&&r.day===todayKL());
 const [reason,explain]=useState(''),[late,markLate]=useState(false);
 useEffect(()=>{
  if(!current)return;
  markLate(current.cutoff<=0);
  if(current.cutoff>0){
   const timer=setTimeout(()=>markLate(true),current.cutoff*1000);
   return ()=>clearTimeout(timer);
  }
 },[current]);
 const mustExplain=late&&!!current&&!today;
 const locked=busy||!data?.ready||!current||!people.some(p=>p.id===staff.id&&p.registered);
 async function scan(direction:'in'|'out'|'register',person?:Person){
  if(direction==='out'){
   const early=Number(new Intl.DateTimeFormat('en-GB',{hour:'2-digit',hourCycle:'h23',timeZone:'Asia/Kuala_Lumpur'}).format(new Date()))<18;
   if(!confirm((early?'Balik awal sebelum 6 petang? ':'Rekod keluar sekarang? ')+'Selepas imbasan berjaya, kehadiran hari ini ditutup.'))return;
  }
  if(person&&!confirm('Daftar '+person.name+'? Pastikan staf hadir dan memberi persetujuan untuk simpan ciri muka bagi tujuan kehadiran.'))return;
  try{
   guide('Memuatkan pengimbas…');await models();
   const camera=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:640}},audio:false});
   stream.current=camera;
   const v=video.current;if(!v)return;
   v.srcObject=camera;await v.play();
   guide('Menyemak lokasi…');
   const gps=await locate();
   const challenge=person?null:await call('begin',gps);
   if(!person&&challenge.direction!==direction){
    await read();
    throw Error('Status hari ini berubah. Semak semula butang masuk dan keluar.');
   }
   guide('Pandang lurus ke kamera · satu muka sahaja');
   const front=(await sample(v,0)).vector;
   if(person){
    if(!video.current||!confirm('Sahkan wajah di kamera ialah '+person.name+'?'))return;
    await call('register',{...gps,front,person:person.id});
    say('Muka didaftarkan.');
   }else{
    guide(challenge.pose===1?'← Pusing muka perlahan ke kiri skrin':'Pusing muka perlahan ke kanan skrin →');
    const turned=await sample(v,challenge.pose);
    if(!video.current)return;
    guide('Memadankan muka…');
    const result=await call('finish',{...await locate(),ticket:challenge.ticket,reason:reason.trim(),front,turned:turned.vector,yaw:turned.yaw});
    if(result.failed)throw Error('Muka tidak sepadan. Cuba semula atau rujuk pemilik.');
    explain('');say(result.direction==='in'?'Masuk direkodkan.':'Keluar direkodkan.');
   }
   if(month!==todayKL().slice(0,7))pick(todayKL().slice(0,7));else await read();
  }finally{
   stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;
   if(video.current)video.current.srcObject=null;
   guide('');
  }
 }
 async function run(task:()=>Promise<void>){
  wait(true);say('');
  try{await task()}catch(e){if(e instanceof Error&&e.message.includes('sebab lewat'))markLate(true);say(e instanceof Error?e.message:'Gagal. Cuba lagi.')}finally{wait(false)}
 }
 async function read(site?:Awaited<ReturnType<typeof locate>>){
  const result=await supabase!.rpc('am_attendance_view',{p_action:site?'site':'read',p:{day:month+'-01',...site}});
  if(result.error)throw Error(result.error.code==='P0001'?result.error.message:'Gagal memuatkan kehadiran.');
  const day=todayKL();
  const latest=month===day.slice(0,7)?result:await supabase!.rpc('am_attendance_view',{p_action:'read',p:{day}});
  if(latest.error)throw Error('Gagal menyemak rekod hari ini. Muat semula.');
  list(await call('list'));setCurrent(latest.data);set(result.data);
 }
 useEffect(()=>{set(undefined);void run(()=>read())},[month]);
 async function configure(){
  const site=await locate();
  if(site.accuracy>15)throw Error('Ketepatan GPS perlu 15 m atau lebih baik. Cuba di depan kedai.');
  if(confirm('Anda berada di 3 Abdul Motor? Tetapkan pusat kehadiran di '+site.lat.toFixed(6)+', '+site.lng.toFixed(6)+' (±'+Math.ceil(site.accuracy)+' m)?')){
   await read(site);say('Lokasi kedai disimpan.');
  }
 }
 return <main className="workspace leave-page"><h1>Kehadiran</h1>
 <section className="operation-panel"><h2>{staff.display_name}</h2>
 <p>3 Abdul Motor · Sabtu–Khamis · 9.30 pagi – 6 petang</p>
 {data&&<p>{data.ready?'Lokasi dikunci · Radius 50 m termasuk ralat GPS':'Pemilik perlu tetapkan lokasi di kedai dahulu.'}</p>}
 {owner&&<details open={!data?.ready}><summary>Lokasi kedai</summary>
 {data?.site&&<p>{data.site.lat.toFixed(6)}, {data.site.lng.toFixed(6)}</p>}
 <button className="btn subtle" disabled={busy||!data} onClick={()=>void run(configure)}>Tetapkan lokasi saya sebagai kedai</button></details>}
 <small>Kamera dan lokasi digunakan semasa imbasan sahaja. Sistem menyimpan ciri muka untuk padanan serta masa kehadiran. Tiada foto disimpan. Hubungi pemilik untuk memadam ciri muka.</small>
 <div hidden={!hint} style={{textAlign:'center'}}><h3 role="status">{hint}</h3>
 <video muted playsInline ref={video} style={{width:'100%',maxWidth:380,maxHeight:'46vh',transform:'scaleX(-1)',borderRadius:18}}/></div>
 {current&&<p><b>Hari ini</b> · {today?'Masuk '+clock(today.start)+(today.end?' · Keluar '+clock(today.end):' · Belum keluar'):'Belum masuk'}</p>}
 <LateAlert row={today}/>
 {mustExplain&&<div style={warningStyle}>
 <div role="alert">⚠ Lewat · Waktu masuk 9.30 pagi sudah berlalu.</div>
 <label className="field">Sebab lewat (wajib)
 <textarea required rows={2} maxLength={300} disabled={busy} value={reason} onChange={e=>explain(e.target.value)} placeholder="Nyatakan sebab lewat untuk semakan pemilik" style={{width:'100%',fontSize:16}}/></label>
 </div>}
 <div style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:10,margin:'14px 0'}}>
 {(['in','out'] as const).map(d=>{
  const disabled=locked||(d==='in'?!!today||(mustExplain&&!reason.trim()):!today||!!today.end);
  return <button key={d} type="button" className="btn" disabled={disabled}
   style={{background:disabled?'#303c4a':d==='in'?'#63e5b0':'#ffd21f',color:disabled?'#bdc9d6':'#151b22',minHeight:54,whiteSpace:'normal',padding:8}}
   onClick={()=>void run(()=>scan(d))}>{d==='in'?'Imbas Masuk':'Imbas Keluar'}</button>
 })}
 </div>
 {!busy&&data&&!people.find(p=>p.id===staff.id)?.registered&&<span>Daftar muka dengan pemilik dahulu.</span>}
 {today&&!today.end&&<small>Jika balik awal, tekan Imbas Keluar sebelum meninggalkan kedai.</small>}
  {owner&&<details><summary>Urus pendaftaran muka staf</summary>
 {people.map(p=><div className="leave-line" key={p.id}><b>{p.name}</b>
 <button className="btn subtle" disabled={busy||(!p.registered&&!data?.ready)} onClick={()=>void run(async()=>{
 if(!p.registered){video.current?.parentElement?.parentElement?.scrollIntoView();await scan('register',p)}
 else if(confirm('Padam ciri muka '+p.name+'? Rekod kehadiran kekal.')){await call('remove',{person:p.id});await read()}
 })}>{p.registered?'Padam ciri muka':'Daftar muka'}</button></div>)}</details>}
 <p role="status">{busy?'Sila tunggu…':message}</p>
 </section>
 <section className="operation-panel"><h2>{owner?'Rekod semua staf':'Rekod saya'}</h2>
 <div className="action-row"><input aria-label="Bulan" type="month" value={month} disabled={busy} onChange={e=>{if(e.target.value)pick(e.target.value)}}/>
 <button className="btn subtle" disabled={busy} onClick={()=>void run(()=>read())}>Muat semula</button></div>
 {owner&&message&&<p role="status">{message}</p>}
 {data&&!data.logs.length&&<p>Tiada rekod bulan ini.</p>}
 {data?.logs.map(r=><div key={[r.person,r.day,r.start,r.end,r.reason].join("|")} className="leave-line"><b>{r.name}</b><span>{r.day}</span><span>Masuk {clock(r.start)} · {r.end?'Keluar ':''}{clock(r.end)}</span><LateAlert row={r}/>{owner&&<ChangeRecord row={r} busy={busy} save={(op,changes)=>run(async()=>{const {error}=await supabase!.rpc("am_clock_change",{op,original:r,changes});if(error)throw Error(error.code==="P0001"?error.message:"Gagal mengubah rekod. Muat semula untuk semak.");const next=changes.day?.slice(0,7);if(next&&next!==month)pick(next);else await read();say(op==="edit"?"Rekod dikemas kini.":"Rekod dibuang.")})}/>}</div>)}
 </section></main>
}

function ChangeRecord({row,busy,save}:{row:Data['logs'][number];busy:boolean;save:(op:'edit'|'remove',changes:Record<string,string>)=>Promise<void>}){
 const [editing,edit]=useState(false);
 const [start,setStart]=useState(clock(row.start));
 const late=start>'09:30';
 return <div style={{width:'100%'}}>
 {!editing?<div className="action-row">
 <button className="btn subtle" disabled={busy} onClick={()=>{setStart(clock(row.start));edit(true)}}>Edit</button>
 <button className="btn subtle" style={{color:'#ff9b9b'}} disabled={busy} onClick={()=>{
 if(confirm('Buang rekod kehadiran '+row.name+' pada '+row.day+' (masuk '+clock(row.start)+')? Rekod ini akan dikeluarkan daripada laporan.'))void save('remove',{});
 }}>Buang</button>
 </div>:<form onSubmit={e=>{
 e.preventDefault();
 const f=new FormData(e.currentTarget);
 void save('edit',{day:String(f.get('day')),start,end:String(f.get('end')||''),reason:String(f.get('reason')||'').trim()});
 }}>
 <fieldset disabled={busy} className="form-grid">
 <label className="field">Tarikh<input type="date" name="day" required defaultValue={row.day} max={todayKL()}/></label>
 <label className="field">Masuk<input type="time" value={start} required onChange={e=>setStart(e.target.value)}/></label>
 <label className="field">Keluar (kosong jika belum keluar)<input type="time" name="end" min={start} defaultValue={row.end?clock(row.end):''}/></label>
 <label className="field" style={{display:late?'grid':'none'}}>Sebab lewat (wajib)<textarea name="reason" maxLength={300} required={late} defaultValue={row.reason||''}/></label>
 </fieldset>
 <div className="action-row"><button className="btn primary" disabled={busy}>Simpan</button>
 <button type="button" className="btn subtle" disabled={busy} onClick={()=>edit(false)}>Batal</button></div>
 </form>}
 </div>
}
