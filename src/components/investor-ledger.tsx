import {useCallback,useEffect,useState} from 'react';
import {Plus,RefreshCw,Search,Wallet,CheckCircle2,ArrowLeftRight} from 'lucide-react';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from './ui/dialog';
import {money,vehicleId} from '../lib/motor';
import {parseMoney,todayKL} from '../lib/accounting-model';
import {investorDate,investorStatus,investorTotals} from '../lib/investor-model';
import type {InvestorRecord,InvestorVehicle} from '../lib/investor-model';
import {loadInvestors,saveInvestor} from '../lib/investors';
import './investor-ledger.css';

const rm=(value:number)=>String(value/100);
const label=(v:InvestorVehicle)=>[vehicleId(v.id,v.stock_no??undefined),v.plate,v.brand,v.model].filter(Boolean).join(' · ');
const accountLabel=(v:InvestorRecord['received_account'])=>v==='company'?'Akaun syarikat':v==='personal'?'Akaun personal':'—';
export function InvestorLedger(){
  const [records,setRecords]=useState<InvestorRecord[]>([]);
  const [vehicles,setVehicles]=useState<InvestorVehicle[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [search,setSearch]=useState('');
  const [filter,setFilter]=useState('all');
  const [editing,setEditing]=useState<InvestorRecord|'new'|null>(null);
  const refresh=useCallback(async()=>{
    setLoading(true);setError('');
    try{const data=await loadInvestors();setRecords(data.records);setVehicles(data.vehicles)}
    catch(e){setError(e instanceof Error?e.message:'Gagal memuatkan rekod pemodal.')}
    finally{setLoading(false)}
  },[]);
  useEffect(()=>{void refresh();const handler=()=>void refresh();window.addEventListener('3am-operations-changed',handler);return ()=>window.removeEventListener('3am-operations-changed',handler)},[refresh]);
  const byId=new Map(vehicles.map(v=>[v.id,v]));
  const rows=records.map(record=>({record,totals:investorTotals(record),status:investorStatus(record,byId.get(record.vehicle_id))}));
  const shown=rows.filter(({record,status})=>[record.plate,record.investor_name,record.motorcycle].join(' ').toLowerCase().includes(search.trim().toLowerCase())&&(filter==='all'||(filter==='open'?status!=='Selesai':status==='Selesai')));
  const available=vehicles.filter(v=>!records.some(r=>r.vehicle_id===v.id));
  return <section className="investor-ledger">
    <div className="accounting-section-heading"><div><h2>Rekod Pemodal</h2><p>Semua rekod · 60% kedai / 40% pemodal</p></div><div className="investor-actions"><button className="btn subtle" disabled={loading} onClick={()=>void refresh()}><RefreshCw size={16}/>Muat semula</button><button className="btn primary" disabled={loading||!!error} onClick={()=>setEditing('new')}><Plus size={17}/>Tambah pemodal</button></div></div>
    <p className="accounting-footnote">Rekod ini berasingan daripada aliran tunai Accounting. Ia tidak membuat pindahan bank atau catatan kewangan secara automatik.</p>
    {error&&<p className="form-error" role="alert">{error}</p>}{notice&&<p className="accounting-notice" role="status">{notice}</p>}
    {loading?<div className="accounting-empty"><RefreshCw size={22}/><p>Memuatkan rekod pemodal…</p></div>:!error&&<>
      <div className="investor-summary">
        <article className="accounting-stat"><span>Jumlah modal direkod</span><strong>{money(records.reduce((s,r)=>s+r.capital_amount,0))}</strong><small>{records.length} motosikal</small></article>
        <article className="accounting-stat"><span>Belum selesai</span><strong>{rows.filter(r=>r.status!=='Selesai').length}</strong><small>Termasuk jualan yang belum dicatat</small></article>
        <article className="accounting-stat"><span>Pulangan 60% masih berbaki</span><strong>{money(rows.filter(r=>r.totals&&r.totals.profit>=0&&r.status!=='Semak inventori').reduce((s,r)=>s+(r.totals?.remainingStore??0),0))}</strong><small>Jualan direkod, tidak termasuk rugi</small></article>
        <article className="accounting-stat"><span>Selesai</span><strong>{rows.filter(r=>r.status==='Selesai').length}</strong><small>Kedua-dua amaun sepadan</small></article>
      </div>
      <div className="accounting-filters investor-filters"><label className="accounting-search"><Search size={17}/><input aria-label="Cari rekod pemodal" placeholder="Cari nama, plat atau motor…" value={search} onChange={e=>setSearch(e.target.value)}/></label><select aria-label="Status penyelesaian" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Semua status</option><option value="open">Belum selesai</option><option value="done">Selesai</option></select></div>
      {!shown.length?<div className="accounting-empty"><Wallet size={28}/><b>{records.length?'Tiada rekod sepadan':'Belum ada rekod pemodal'}</b><p>{records.length?'Cuba carian atau penapis lain.':'Tekan Tambah pemodal untuk memilih motosikal dan memasukkan modal.'}</p></div>:<div className="investor-list">
        {shown.map(({record:r,totals:t,status})=><article key={r.id} className="accounting-card investor-record">
          <div className="investor-record-header"><div><h3>{r.plate}</h3><p>{r.motorcycle} · {r.investor_name}</p></div><span className={'investor-status '+(status==='Selesai'?'done':status.startsWith('Semak')||status.startsWith('Rugi')?'warning':'pending')}>{status}</span></div>
          <dl className="investor-detail"><div><dt>Modal ({r.capital_on})</dt><dd>{money(r.capital_amount)}</dd></div><div><dt>Harga beli + kos</dt><dd>{money(r.purchase_cost+r.additional_cost)}</dd></div><div><dt>Harga jual</dt><dd>{r.sale_price===null?'—':money(r.sale_price)}</dd></div><div><dt>Untung bersih</dt><dd>{t?money(t.profit):'—'}</dd></div><div><dt>Kedai 60%</dt><dd>{t&&t.profit>=0?money(t.store):'—'}</dd></div><div><dt>Pemodal 40%</dt><dd>{t&&t.profit>=0?money(t.investor):'—'}</dd></div></dl>
          <div className="investor-transfer"><span>Transfer kepada pemodal <b>{money(r.sent_amount)}{t?.expectedSent!=null?' / '+money(t.expectedSent):''}</b></span><span>Terima balik ({accountLabel(r.received_account)}) <b>{money(r.received_amount)}{t&&t.profit>=0?' / '+money(t.store):''}</b></span></div>
          {!byId.has(r.vehicle_id)&&<p className="form-note">Stok asal tiada dalam inventori. Rekod sejarah dikekalkan.</p>}
          <div className="investor-actions"><button className="btn subtle" onClick={()=>setEditing(r)}>{status==='Rekod jualan'?'Rekod jualan':'Lihat / kemas kini'}</button></div>
        </article>)}
      </div>}
    </>}
    {editing&&<InvestorForm record={editing==='new'?undefined:editing} vehicles={editing==='new'?available:vehicles} onClose={()=>setEditing(null)} onSaved={()=>{setEditing(null);setNotice('Rekod pemodal berjaya disimpan.');void refresh()}}/>}
  </section>
}
function InvestorForm({record,vehicles,onClose,onSaved}:{record?:InvestorRecord;vehicles:InvestorVehicle[];onClose:()=>void;onSaved:()=>void}){
  const [selected,setSelected]=useState(record?String(record.vehicle_id):'');
  const [name,setName]=useState(record?.investor_name??'');
  const [capitalDate,setCapitalDate]=useState(record?.capital_on??todayKL());
  const [capital,setCapital]=useState(record?rm(record.capital_amount):'');
  const [purchase,setPurchase]=useState(record?rm(record.purchase_cost):'');
  const [cost,setCost]=useState(record?rm(record.additional_cost):'0');
  const [sale,setSale]=useState<number|null>(record?.sale_price??null);
  const [soldOn,setSoldOn]=useState(record?.sold_on??'');
  const [sent,setSent]=useState(record?rm(record.sent_amount):'0');
  const [sentDate,setSentDate]=useState(record?.sent_on??'');
  const [received,setReceived]=useState(record?rm(record.received_amount):'0');
  const [receivedDate,setReceivedDate]=useState(record?.received_on??'');
  const [account,setAccount]=useState<''|'company'|'personal'>(record?.received_account??'');
  const [note,setNote]=useState(record?.note??'');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const current=vehicles.find(v=>String(v.id)===selected);
  const canCopySale=current?.status==='sold'&&!!current.sold_at;
  function copySale(v:InvestorVehicle){if(v.status==='sold'&&v.sold_at){setSale(v.price);setSoldOn(investorDate(v.sold_at))}}
  function selectVehicle(id:string){setSelected(id);const v=vehicles.find(v=>String(v.id)===id);setSale(null);setSoldOn('');if(v){setPurchase(rm(v.cost));setCost(rm(v.prep));setCapital(rm(v.cost));copySale(v)}}
  let totals:ReturnType<typeof investorTotals>=null;
  try{totals=investorTotals({capital_amount:parseMoney(capital||'0'),purchase_cost:parseMoney(purchase||'0'),additional_cost:parseMoney(cost||'0'),sale_price:sale,sent_amount:parseMoney(sent||'0'),received_amount:parseMoney(received||'0')})}catch{/* Incomplete input is validated on submit. */}
  async function submit(e:React.FormEvent){
    e.preventDefault();setBusy(true);setError('');
    try{
      if(!record&&!current)throw Error('Pilih motosikal daripada inventori.');
      const capital_amount=parseMoney(capital),purchase_cost=parseMoney(purchase),additional_cost=parseMoney(cost||'0'),sent_amount=parseMoney(sent||'0'),received_amount=parseMoney(received||'0');
      if(!name.trim()||capital_amount<=0||purchase_cost<=0||additional_cost<0||sent_amount<0||received_amount<0)throw Error('Semak nama dan amaun. Modal dan harga beli mesti positif.');
      if(capitalDate>todayKL()||!capitalDate)throw Error('Tarikh modal tidak sah.');
      if(sale!==null&&(!soldOn||soldOn<capitalDate||soldOn>todayKL()))throw Error('Tarikh jualan mesti pada atau selepas tarikh modal.');
      if(sent_amount>0&&(sale===null||!sentDate||sentDate<soldOn||sentDate>todayKL()))throw Error('Isi tarikh transfer selepas jualan.');
      if(received_amount>0&&(!sent_amount||!receivedDate||receivedDate<sentDate||receivedDate>todayKL()||!account))throw Error('Isi tarikh pulangan selepas transfer dan pilih akaun penerima.');
      await saveInvestor({vehicle_id:record?.vehicle_id??current!.id,plate:record?.plate??(current!.plate||vehicleId(current!.id,current!.stock_no??undefined)),motorcycle:record?.motorcycle??[current!.brand,current!.model].join(' '),investor_name:name.trim(),capital_on:capitalDate,capital_amount,purchase_cost,additional_cost,sale_price:sale,sold_on:sale===null?null:soldOn,sent_amount,sent_on:sent_amount?sentDate:null,received_amount,received_on:received_amount?receivedDate:null,received_account:received_amount?account as 'company'|'personal':null,note:note.trim()},record);
      onSaved();
    }catch(e){setError(e instanceof Error?e.message:'Gagal menyimpan rekod pemodal.')}finally{setBusy(false)}
  }
  const mismatch=record&&current&&sale!==null&&(current.status!=='sold'||current.price!==sale||!current.sold_at||investorDate(current.sold_at)!==soldOn);
  const canClear=!!record&&sale!==null&&Number(sent||0)===0&&Number(received||0)===0;
  return <Dialog open onOpenChange={v=>{if(!v&&!busy)onClose()}}><DialogContent className="motor-dialog accounting-dialog investor-dialog"><DialogHeader><DialogTitle>{record?'Kemas kini rekod pemodal':'Tambah rekod pemodal'}</DialogTitle><DialogDescription>Modal dan pembahagian untung mengikut satu motosikal.</DialogDescription></DialogHeader>
    <form onSubmit={submit}><fieldset disabled={busy}>
      <label className="field"><span>Motosikal / no. plat</span>{record?<input readOnly value={record.plate+' · '+record.motorcycle}/>:<select required value={selected} onChange={e=>selectVehicle(e.target.value)}><option value="">Pilih stok motosikal</option>{vehicles.map(v=><option value={v.id} key={v.id}>{label(v)}{v.status==='sold'?' · SOLD':''}</option>)}</select>}</label>
      {!record&&!vehicles.length&&<p className="form-note">Tiada stok tanpa rekod pemodal.</p>}
      <label className="field"><span>Nama pemodal</span><input required maxLength={160} value={name} onChange={e=>setName(e.target.value)} placeholder="Nama penuh / syarikat"/></label>
      <div className="form-grid"><label className="field"><span>Tarikh modal</span><input type="date" required max={todayKL()} value={capitalDate} onChange={e=>setCapitalDate(e.target.value)}/></label><Amount title="Modal diterima (RM)" value={capital} onChange={setCapital} positive/></div>
      <div className="form-grid"><Amount title="Harga beli (RM)" value={purchase} onChange={setPurchase} positive/><Amount title="Jumlah kos tambahan (RM)" value={cost} onChange={setCost}/></div>
      <p className="form-note">Masukkan jumlah kos sebenar bagi motor ini sahaja. Harga beli dan kos persediaan diambil sebagai cadangan daripada inventori.</p>
      <section className="accounting-detail-section"><h3>Jualan & pembahagian untung</h3>
        <div className="detail-stats"><span>Harga jual<b>{sale===null?'Belum dicatat':money(sale)}</b></span><span>Tarikh terjual<b>{soldOn||'—'}</b></span></div>
        {canCopySale&&<button type="button" className="btn subtle" onClick={()=>copySale(current!)}><RefreshCw size={15}/>Ambil jualan daripada inventori</button>}
        {canClear&&<button type="button" className="btn subtle" onClick={()=>{setSale(null);setSoldOn('')}}>Kosongkan rekod jualan</button>}
        {mismatch&&<p className="form-error">Jualan ini tidak sepadan dengan inventori semasa. Semak sebelum menyelesaikan rekod.</p>}
        {sale===null&&<p className="form-note">Selepas stok berstatus SOLD, buka rekod ini dan tekan Ambil jualan daripada inventori.</p>}
        {totals&&<div className="investor-calculation"><span>Untung bersih <strong>{money(totals.profit)}</strong></span>{totals.profit<0?<p>Rugi: pembahagian dan pemulangan modal perlu disemak secara manual. Tiada pembahagian kerugian automatik.</p>:<><span>Kedai (60%) <strong>{money(totals.store)}</strong></span><span>Pemodal (40%) <strong>{money(totals.investor)}</strong></span><span>Cadangan transfer keseluruhan <strong>{money(totals.expectedSent!)}</strong></span><small>Modal + keseluruhan untung bersih. Kos tambahan tidak termasuk dalam amaun ini.</small></>}</div>}
      </section>
      <section className="accounting-detail-section"><h3><ArrowLeftRight size={16}/> Rekod dua transfer sebenar</h3>
        <fieldset disabled={sale===null||busy}><div className="form-grid"><Amount title="Transfer kepada pemodal (RM)" value={sent} onChange={setSent}/><label className="field"><span>Tarikh transfer</span><input type="date" required={Number(sent)>0} min={soldOn||undefined} max={todayKL()} value={sentDate} onChange={e=>setSentDate(e.target.value)}/></label></div>
        <div className="form-grid"><Amount title="Wang diterima balik (RM)" value={received} onChange={setReceived}/><label className="field"><span>Tarikh diterima</span><input type="date" required={Number(received)>0} min={sentDate||soldOn||undefined} max={todayKL()} value={receivedDate} onChange={e=>setReceivedDate(e.target.value)}/></label></div>
        <label className="field"><span>Akaun yang menerima pulangan</span><select required={Number(received)>0} value={account} onChange={e=>setAccount(e.target.value as typeof account)}><option value="">Pilih akaun</option><option value="company">Akaun syarikat</option><option value="personal">Akaun personal</option></select></label></fieldset>
        {totals&&totals.profit>=0&&<p className="form-note">{totals.settled&&!mismatch?<><CheckCircle2 size={15}/> Amaun transfer dan pulangan sepadan.</>:<>Baki pulangan 60%: {money(totals.remainingStore??0)}. Masukkan jumlah sebenar apabila sudah diterima.</>}</p>}
      </section>
      <label className="field"><span>Nota / rujukan transfer (pilihan)</span><textarea maxLength={1000} value={note} onChange={e=>setNote(e.target.value)}/></label>
      {error&&<p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions"><button type="button" className="btn subtle" onClick={onClose}>Batal</button><button className="btn primary" disabled={busy}>{busy?'Menyimpan…':'Simpan rekod'}</button></div>
    </fieldset></form>
  </DialogContent></Dialog>
}
function Amount({title,value,onChange,positive=false}:{title:string;value:string;onChange:(v:string)=>void;positive?:boolean}){return <label className="field"><span>{title}</span><input type="number" min={positive?'0.01':'0'} max="100000000" step="0.01" required inputMode="decimal" value={value} onChange={e=>onChange(e.target.value)}/></label>}
