import {useState,useEffect} from 'react';
import {supabase} from '../lib/supabase';
import {money,dateText} from '../lib/motor';
import {parseMoney,todayKL} from '../lib/accounting-model';
import {normalizePhone} from '../lib/business';
import {posInvoicePdf,type PosSale} from '../lib/pos';
import {Camera,Wallet,Receipt,ChartColumn,MessageCircle} from 'lucide-react';
import {toast} from 'sonner';

const db=supabase!;
async function upload(bucket:string,file:Blob,ext:string){
 const {data:{user}}=await db.auth.getUser();
 if(!user)throw Error('Sila log masuk semula.');
 const path=user.id+'/'+crypto.randomUUID()+ext;
 const {error}=await db.storage.from(bucket).upload(path,file);
 if(error)throw Error('Muat naik gagal. Semak sambungan dan cuba lagi.');
 return path;
}
async function photo(file:File){
 const img=await createImageBitmap(file);
 const canvas=document.createElement('canvas'), scale=Math.min(1,2000/Math.max(img.width,img.height));
 canvas.width=img.width*scale;canvas.height=img.height*scale;
 canvas.getContext('2d')!.drawImage(img,0,0,canvas.width,canvas.height);img.close();
 const jpeg=await new Promise<Blob>((ok,no)=>canvas.toBlob(b=>b?ok(b):no(Error('Gambar tidak sah.')),'image/jpeg',.86));
 return upload('garage-proof',jpeg,'.jpg');
}
async function link(bucket:string,path:string,time:number){
 const {data,error}=await db.storage.from(bucket).createSignedUrl(path,time);
 if(error)throw Error('Pautan gagal dijana.');
 return data.signedUrl;
}
export function QuickReceipt({sale}:{sale:PosSale}){
 const [phone,set]=useState(sale.customerPhone),[url,ready]=useState(''),[busy,wait]=useState(false);
 const n=normalizePhone(phone);
 async function make(){
  wait(true);
  try{
   const path=await upload('garage-invoice',await posInvoicePdf(sale),'.pdf');
   ready(await link('garage-invoice',path,86400));
  }catch{toast.error('Pautan gagal. Cuba kongsi PDF di bawah.')}finally{wait(false)}
 }
 return <section className="operation-panel">
 <label className="field">WhatsApp pelanggan<input type="tel" placeholder="0123456789" value={phone} onChange={e=>set(e.target.value)}/></label>
 <p className="form-note">Semak nombor. Sesiapa dengan pautan boleh buka PDF selama 24 jam.</p>
 {!url?<button className="btn primary" disabled={busy||!/^\d{9,15}$/.test(n)} onClick={make}>{busy?'Menjana…':'Sediakan pautan resit'}</button>:/^[1-9]\d{8,14}$/.test(n)&&<a className="btn primary" target="_blank" rel="noreferrer" href={'https://wa.me/'+n+'?text='+encodeURIComponent('Terima kasih daripada 3 Abdul Garage. Resit servis '+money(sale.total)+' (sah 24 jam)\n'+url)}><MessageCircle size={16}/>Hantar melalui WhatsApp</a>}
 </section>
}
type Spend={settled_at:string;id:string;mechanic:string;created_at:string;detail:string;category:string;cash:boolean;taken:number;spent:number|null;photo:string|null};
const categories=['Alat ganti pelanggan','Stok garaj','Peralatan bengkel','Belanja operasi','Lain-lain'];
function Expense({row,opened,done,proof}:{proof?:Proof;row?:Spend;opened:boolean;done:()=>void}){
 const [mode,choose]=useState('Tunai'),[value,set]=useState(''),[busy,wait]=useState(false),[id]=useState(()=>crypto.randomUUID());
 const advance=!row&&mode==='Pendahuluan';
 const change=row?row.taken-Math.round(Number(value)*100):0;
 async function save(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();if(busy)return;
  const f=new FormData(e.currentTarget);wait(true);
  try{
   const amount=parseMoney(value),file=f.get('file') as File|null;
   if(amount<0||(!row&&!amount)||change<0)throw Error('Semak jumlah.');
   const fields={category:String(f.get('category')),detail:String(f.get('detail')).trim(),spent:advance?null:amount,photo:proof?.photo??(file?.size?await photo(file):null)};
   if(!fields.detail)throw Error('Isi butiran.');
   const table=db.from('garage_spend');
   const query=row?table.update(fields).eq('id',row.id).is('spent',null):table.insert({...fields,id,mechanic:f.get('mechanic'),cash:mode!=='Bank / QR',taken:amount});
   const {error}=await query.select('id').single();
   if(error)throw Error('Simpanan belum disahkan. Semak rekod dan status kaunter sebelum cuba lagi.');
   toast.success('Rekod disimpan.');done();
  }catch(e){toast.error(e instanceof Error?e.message:'Gagal menyimpan.')}finally{wait(false)}
 }
 return <form onSubmit={save}><fieldset disabled={busy} className="form-grid" style={{border:0,padding:0,minWidth:0}}>
 {!row?<><label className="field">Jenis<select value={mode} onChange={e=>choose(e.target.value)}>{(proof?['Tunai','Bank / QR']:['Tunai','Bank / QR','Pendahuluan']).map(x=><option key={x}>{x}</option>)}</select></label>
 <label className="field">Mekanik<select required name="mechanic" defaultValue={proof?.display_name||""}><option value="">Pilih mekanik</option><option>Aney</option><option>Hanis</option><option>Muhaimin</option></select></label></>:<b>{row.mechanic} · Ambil {money(row.taken)}</b>}
 <label className="field">Kategori<select name="category" defaultValue={row?.category}>{categories.map(x=><option key={x}>{x}</option>)}</select></label>
 <label className="field">Butiran<input name="detail" required maxLength={250} defaultValue={row?.detail} placeholder="Contoh: Bearing DAF 1789"/></label>
 <label className="field">{advance?'Duit diambil':'Belanja sebenar'} (RM)<input required type="number" inputMode="decimal" min={row?0:.01} max={row?row.taken/100:1000000} step=".01" value={value} onChange={e=>set(e.target.value)}/></label>
 {!proof&&!advance&&<label className="field">Gambar resit (pilihan)<input type="file" accept="image/*" name="file"/></label>}
 {row&&value&&change>0&&<label><input type="checkbox" required key={value}/> Saya sudah pulangkan {money(change)} ke laci</label>}
 {!opened&&mode!=='Bank / QR'?<a href="#pos?tab=shift">Buka kaunter dahulu</a>:<button className="btn primary">{busy?'Menyimpan…':advance?'Rekod pendahuluan':row?'Selesaikan pendahuluan':'Simpan belanja'}</button>}
 </fieldset></form>
}
export function GarageDesk({owner,opened,reload,children}:{children:React.ReactNode;owner:boolean;opened:boolean;reload:()=>Promise<void>}){
 const [sales,setSales]=useState<{count:number;sum:number}>();
 const [view,show]=useState('sale'),[date,pick]=useState(todayKL()),[month,monthly]=useState(false),[v,refresh]=useState(0);
 const [rows,list]=useState<Spend[]>([]),[pending,hold]=useState<Spend[]>([]),[edit,select]=useState<Spend>();
 const [totals,report]=useState<Summary>(),[status,tell]=useState(''),[image,preview]=useState('');
 const stats=view==='report';
 useEffect(()=>{
  if(view==='sale')return;
  let live=true;
  async function read(){
   tell('Memuatkan…');report(undefined);list([]);hold([]);preview('');
   const start=month?date.slice(0,7)+'-01':date,end=new Date(start+'T00:00:00Z');
   if(month)end.setUTCMonth(end.getUTCMonth()+1);else end.setUTCDate(end.getUTCDate()+1);
   const a=await db.from('garage_spend').select('*').is('spent',null).order('created_at');
   if(a.error)throw a.error;
   const all:Spend[]=[];
   for(let i=0;live;i+=200){
    const b=await db.from('garage_spend').select('*').gte('settled_at',start+'T00:00:00+08:00').lt('settled_at',end.toISOString().slice(0,10)+'T00:00:00+08:00').order('created_at',{ascending:false}).order('id').range(i,i+199);
    if(b.error)throw b.error;
    all.push(...b.data);if(b.data.length<200)break;
   }
   if(stats){
    let count=0,sum=0;
    for(let i=0;live;i+=200){
     const result=await db.from('pos_sales').select('total').eq('sale_type','service').eq('status','completed')
      .gte('created_at',start+'T00:00:00+08:00').lt('created_at',end.toISOString().slice(0,10)+'T00:00:00+08:00')
      .order('id').range(i,i+199);
     if(result.error)throw result.error;
     count+=result.data.length;
     sum+=result.data.reduce((n,s)=>n+Number(s.total),0);
     if(result.data.length<200)break;
    }
    if(live)setSales({count,sum});
   }
   if(stats&&owner){
    const r=await db.rpc('garage_totals',{d:date,m:month});
    if(r.error)throw r.error;
    if(live)report(r.data);
   }
   if(live){hold(a.data);list(all);tell('')}
  }
  void read().catch(()=>{if(live)tell('Gagal memuatkan rekod. Cuba muat semula.')});
  return ()=>{live=false};
 },[view,date,month,v,owner]);
 function done(){select(undefined);refresh(n=>n+1);pick(todayKL());void reload()}
 return <section className="operation-panel">
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(145px,1fr))',gap:8,marginBottom:16}}>
 {([['sale','Buka resit jualan',Receipt],['out','Beli barang',Camera],['report','Laporan',ChartColumn]] as const).map(([id,title,Icon])=>
 <button key={id} className={'btn '+(view===id?'primary':'subtle')} style={{minHeight:54}} aria-pressed={view===id} onClick={()=>show(id)}><Icon size={18}/>{title}</button>)}
 </div>
 <div hidden={view!=='sale'}>{children}</div>
 {view!=='sale'&&<>
 {!stats&&<>
 <h3>{edit?'Pulangkan baki':'Beli barang guna duit kedai'}</h3>
 {!edit&&<details className="simple-optional"><summary>Hantar gambar sahaja untuk bos rekod</summary>
 <p>Jika sudah hantar gambar di sini, tak perlu isi borang di bawah untuk pembelian yang sama.</p>
 <PhotoInbox owner={owner} opened={opened} done={done}/></details>}
 {!edit&&<><h4>Atau rekod sendiri</h4><p className="form-note">Pilih Pendahuluan jika ambil duit sebelum membeli. Selepas beli, tekan Selesaikan dan isi belanja sebenar.</p></>}
 <Expense key={edit?.id||v} row={edit} opened={opened} done={done}/>{edit&&<button className="btn subtle" onClick={()=>select(undefined)}>Batal</button>}</>}
  {!stats&&pending.map(p=><div className="action-row" key={p.id}><b>Belum selesai · {p.mechanic} · {money(p.taken)}</b> {p.detail} · {dateText(p.created_at)}<button className="btn subtle" onClick={()=>{select(p);window.scrollTo(0,0)}}>Selesaikan</button></div>)}
 <hr/><div className="action-row">
 <button className={'btn '+(!month?'primary':'subtle')} onClick={()=>monthly(false)}>Harian</button>
 <button className={'btn '+(month?'primary':'subtle')} onClick={()=>monthly(true)}>Bulanan</button>
 <label className="field">{month?'Bulan':'Tarikh'}<input type={month?'month':'date'} value={month?date.slice(0,7):date} onChange={e=>{if(e.target.value)pick(e.target.value+(month?'-01':''))}}/></label>
  <button className="btn subtle" onClick={()=>refresh(n=>n+1)}>Muat semula</button></div>
 <h3>{month?date.slice(0,7):date} · {stats?'Laporan':'Belanja selesai'}</h3>
 {status&&<p role="status">{status}</p>}
 {stats&&!status&&sales&&<div className="pos-report">
 <div><span>Resit servis selesai</span><b>{sales.count}</b></div>
 <div><span>Jualan servis mengikut tarikh resit</span><b>{money(sales.sum)}</b></div>
 {!owner&&<div><span>Belanja selesai</span><b>{money(rows.reduce((n,p)=>n+(p.spent??0),0))}</b></div>}
 </div>}
 {stats&&totals&&<><div className="pos-report">
 <div><span>Kutipan servis · {totals.jobs} servis</span><b>{money(totals.income)}</b></div>
 <div><span>Belanja garaj</span><b>{money(totals.outgoing)}</b></div>
 <div><span>Lebihan selepas belanja</span><b>{money(totals.income-totals.outgoing)}</b></div>
 <div><span>Kutipan motor</span><b>{money(totals.motor)}</b></div>
 <div><span>Rekod transport</span><b>{money(totals.transport)}</b></div></div>
 <p className="form-note">Lebihan servis hanya mengambil kira bayaran servis POS dan belanja yang diselesaikan di sini. Semak resit dan catat setiap belanja ke Akaun sekali sahaja.</p></>}
 {image&&<div><button className="btn subtle" onClick={()=>preview('')}>Tutup gambar</button><img style={{maxWidth:'100%',maxHeight:'70vh'}} src={image} alt="Resit belanja"/></div>}
 {!status&&!rows.length&&<p>Tiada belanja selesai.</p>}
 {rows.map(p=><div key={p.id} className="pos-product-row" style={{flexWrap:'wrap',overflowWrap:'anywhere'}}><div><b>{p.mechanic} · {p.detail}</b><small>{dateText(p.settled_at)} · {p.category} · {p.cash?'Tunai':'Bank / QR'}{p.taken!==p.spent?' · Dipulangkan '+money(p.taken-p.spent!):''}</small></div><b>{money(p.spent!)}</b>{p.photo&&owner&&<button className="btn subtle" onClick={()=>void link('garage-proof',p.photo!,300).then(preview).catch(()=>toast.error('Gagal membuka gambar'))}>Lihat resit</button>}{stats&&owner&&totals&&!!p.spent&&<Book row={p} data={totals} done={()=>refresh(n=>n+1)}/>}</div>)}
 </>}
 <div className="action-row" style={{marginTop:16}}>
 <a className="btn subtle" href="#pos?tab=sales&kind=garage"><Receipt size={16}/>Sejarah servis</a>
 <a className="btn subtle" href="#pos?tab=shift"><Wallet size={16}/>Buka / tutup kaunter</a>
 </div>
 </section>
}

type Summary={income:number;jobs:number;motor:number;transport:number;outgoing:number;posted:Record<string,number>|null;accounts:{id:string;name:string;type:string}[]|null};
function Book({row,data,done}:{row:Spend;data:Summary;done:()=>void}){
 const [account,set]=useState(''),[busy,wait]=useState(false);
 if(data.posted?.[row.id])return <small>Direkod di Akaun #{data.posted[row.id]}</small>;
 async function post(){
  if(!account||busy||!confirm('Catat '+money(row.spent!)+' untuk '+row.detail+'? Pastikan belum dicatat secara manual.'))return;
  wait(true);
  try{
   const {postEntry,uploadReceipt}=await import('../lib/accounting');
   const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kuala_Lumpur'}).format(new Date(row.settled_at));
   const id=await postEntry(row.id,{date,kind:'expense',account,amount:row.spent!,description:'Garaj · '+row.detail,category:row.category==='Stok garaj'?'Pembelian stok':row.category==='Belanja operasi'?'Operasi kedai':'Bahan bengkel',counterparty:'',reference:'GAR-'+row.id,note:row.mechanic+' · '+row.category});
   if(row.photo)try{
    const {data:blob,error}=await db.storage.from('garage-proof').download(row.photo);
    if(error)throw error;
    await uploadReceipt('M:'+id,new File([blob],'resit-garaj.jpg',{type:'image/jpeg'}));
   }catch{toast.warning('Belanja dicatat. Lampirkan resit secara manual di Akaun.');done();return}
   toast.success('Belanja dicatat di Akaun.');done();
  }catch(e){toast.error(e instanceof Error?e.message:'Semak Akaun sebelum mencuba lagi.')}finally{wait(false)}
 }
 return <div className="action-row"><label className="field"><select aria-label="Akaun bayaran" value={account} onChange={e=>set(e.target.value)}><option value="">Pilih akaun</option>{data.accounts?.filter(a=>(a.type==='cash')===row.cash).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label><button className="btn subtle" disabled={!account||busy} onClick={post}>Catat ke Akaun</button></div>
}

type Proof={photo:string;display_name:string|null;sent_at:string};
function PhotoInbox({owner,opened,done}:{owner:boolean;opened:boolean;done:()=>void}){
 const [busy,wait]=useState(false),[message,tell]=useState(''),[rev,refresh]=useState(0);
 const [queue,list]=useState<Proof[]>([]),[active,choose]=useState<Proof>(),[url,show]=useState('');
 const [pending,hold]=useState<Spend[]>([]),[advance,select]=useState(''),[error,fail]=useState(false);
 useEffect(()=>{
  if(!owner)return;
  let live=true;
  async function load(){
   const [a,b]=await Promise.all([db.from('garage_waiting').select('*').order('sent_at'),db.from('garage_spend').select('*').is('spent',null)]);
   if(!live)return;
   if(a.error||b.error){fail(true);return}
   fail(false);list(a.data);hold(b.data);
  }
  void load();window.addEventListener('focus',load);
  return ()=>{live=false;window.removeEventListener('focus',load)};
 },[owner,rev]);
 async function send(file?:File){
  if(!file||busy)return;
  wait(true);tell('Menghantar gambar…');
  try{
   const path=await photo(file);
   const {error}=await db.from('garage_inbox').insert({photo:path}).select('photo').single();
   if(error)throw error;
   tell('Resit dihantar untuk semakan bos. Tak perlu isi borang belanja.');refresh(n=>n+1);
  }catch{tell('Penghantaran belum disahkan. Semak dengan bos sebelum hantar semula.')}finally{wait(false)}
 }
 async function review(p:Proof){
  wait(true);
  try{show(await link('garage-proof',p.photo,600));choose(p);select('')}
  catch{toast.error('Gambar gagal dibuka. Cuba lagi.')}finally{wait(false)}
 }
 function reset(){choose(undefined);show('');select('');refresh(n=>n+1)}
 async function dismiss(){
  if(!active||!confirm('Ketepikan resit ini tanpa mencatat belanja?'))return;
  const {error}=await db.from('garage_inbox').update({dismissed:true}).eq('photo',active.photo).select('photo').single();
  if(error)toast.error('Tidak dapat ketepikan resit.');else reset();
 }
 return <>
 <div className="action-row" style={{marginBottom:12}}>
 {['Ambil gambar resit','Pilih dari galeri'].map((title,i)=><label key={title} className={'btn '+(i?'subtle':'primary')} style={{cursor:'pointer'}}><Camera size={18}/>{title}
 <input hidden style={{display:'none'}} disabled={busy} type="file" accept="image/*" capture={i?undefined:'environment'} onChange={e=>{const file=e.target.files?.[0];e.target.value='';void send(file)}}/></label>)}
 {owner&&<button className="btn subtle" disabled={busy} onClick={()=>refresh(n=>n+1)}>Resit menunggu ({queue.length}) · Muat semula</button>}
 </div>
 <p className="form-note" role="status">{message||'Gambar terus dihantar kepada bos selepas dipilih.'}</p>
 {owner&&error&&<p role="alert">Senarai resit gagal dimuatkan.</p>}
 {owner&&queue.length>0&&!active&&<div className="action-row">{queue.map(p=><button key={p.photo} disabled={busy} className="btn subtle" onClick={()=>void review(p)}>Semak · {p.display_name||'Staf'} · {dateText(p.sent_at)}</button>)}</div>}
 {owner&&active&&<section className="operation-panel">
 <h3>{active.display_name||'Staf'} · {dateText(active.sent_at)}</h3>
 <a href={url} target="_blank" rel="noreferrer"><img src={url} style={{maxHeight:'45vh',maxWidth:'100%'}} alt="Buka gambar resit penuh"/></a>
 <p className="form-note">Semak sebelum tutup kaunter. Tunai akan ditolak daripada kaunter semasa.</p>
 {pending.length>0&&<label className="field">Padankan pendahuluan<select value={advance} onChange={e=>select(e.target.value)}><option value="">Belanja baharu</option>{pending.map(p=><option key={p.id} value={p.id}>{p.mechanic} · {p.detail} · {money(p.taken)}</option>)}</select></label>}
 {(!advance||pending.some(p=>p.id===advance))&&<Expense key={active.photo+advance} proof={active} opened={opened} row={pending.find(p=>p.id===advance)} done={()=>{reset();done()}}/>}
 <div className="action-row"><button className="btn subtle" onClick={reset}>Semak kemudian</button><button className="btn subtle" onClick={dismiss}>Ketepikan resit tersalah hantar</button></div>
 </section>}
 </>
}
