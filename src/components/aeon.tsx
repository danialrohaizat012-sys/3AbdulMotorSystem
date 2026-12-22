import {useState} from 'react';
import {aeonEstimate} from '@/lib/loan';
import {money,type Vehicle} from '@/lib/motor';
import type {BusinessSettings} from '@/lib/business';
import './aeon.css';

export function Aeon({vehicle:v,settings}:{vehicle:Vehicle;settings:BusinessSettings|null}){
 const isNew=v.bikeCondition==='new',max=isNew?5:4;
 const [years,setYears]=useState(max);
 const [raw,setRaw]=useState('');
 const base=aeonEstimate(v.price,isNew,0,max);
 if(!base||v.status==='sold')return null;
 const input=raw.trim().replace(',','.');
 const deposit=input===''?0:/^\d+(\.\d{0,2})?$/.test(input)?Math.round(Number(input)*100):NaN;
 const r=aeonEstimate(v.price,isNew,deposit,years);
 const phone=settings?.whatsappPhone;
 const message=r?['Salam 3 Abdul Motor, saya ingin semak anggaran AEON untuk '+v.brand+' '+v.model+' ('+v.year+') #'+(v.stockNo??v.id),
 'Harga termasuk caj '+money(r.financedPrice),'Deposit '+money(deposit),r.months+' bulan pada kadar rata 0.833% sebulan',money(r.monthly)+' sebulan'].join('\n'):'';
 return <section className="aeon-box" aria-label="Kalkulator AEON">
 <div className="aeon-line"><b>{isNew?'Motor baru':'Secondhand'}</b><span>0.833% sebulan · rata</span></div>
 <div className="aeon-line">Harga tunai<b>{money(v.price)}</b></div>
 <div className="aeon-line">Caj pembiayaan kedai<b>+ {money(base.fee)}</b></div>
 <div className="aeon-line aeon-price">Harga termasuk caj<strong>{money(base.financedPrice)}</strong></div>
 <label>Deposit (RM)<input type="text" inputMode="decimal" placeholder="0.00" value={raw} maxLength={15} aria-invalid={!r} onChange={e=>setRaw(e.target.value)}/></label>
 <div className="aeon-buttons">{[0,10,20,30].map(p=><button type="button" key={p} onClick={()=>setRaw((Math.round(base.financedPrice*p/100)/100).toString())}>{p}%</button>)}</div>
 <div>Tempoh pembiayaan</div>
 <div className="aeon-buttons">{Array.from({length:max},(_,i)=>i+1).map(y=><button type="button" key={y} aria-pressed={years===y} onClick={()=>setYears(y)}>{y} thn</button>)}</div>
 <div aria-live="polite">{!r?<p role="alert">Masukkan deposit antara RM0 dan {money(base.financedPrice)}, maksimum dua tempat perpuluhan.</p>:<>
 <div className="aeon-result"><small>Anggaran ansuran · {r.months} bulan</small><div><strong>{money(r.monthly)}</strong> / bulan</div>
 <div className="aeon-line">Pinjaman<b>{money(r.principal)}</b></div>
 <div className="aeon-line">Jumlah faedah<b>{money(r.interest)}</b></div>
 <div className="aeon-line">Bayaran balik pinjaman<b>{money(r.total)}</b></div></div>
 {r.principal>0&&phone&&/^[1-9]\d{7,14}$/.test(phone)&&<a className="aeon-wa" target="_blank" rel="noopener noreferrer" href={'https://wa.me/'+phone+'?text='+encodeURIComponent(message)}>WhatsApp anggaran ini</a>}
 </>}</div>
 <small>Anggaran kedai sahaja. Kadar dan ansuran sebenar tertakluk kepada kelulusan pembiaya.</small>
 </section>
}

export function CatalogueAeon({bikes,settings}:{bikes:Vehicle[];settings:BusinessSettings|null}){
 const [id,choose]=useState('');
 const available=bikes.filter(v=>v.status!=='sold'&&v.price>0).sort((a,b)=>a.brand.localeCompare(b.brand)||a.model.localeCompare(b.model)||b.year-a.year);
 const selected=available.find(v=>String(v.id)===id);
 if(!available.length)return null;
 return <section className="aeon-catalogue" aria-label="Kira ansuran motosikal">
  <div className="aeon-heading">
   <div><h2>Kalkulator AEON</h2><p>Pilih motor dan masukkan deposit untuk lihat ansuran bulanan.</p></div>
   <select aria-label="Pilih motosikal untuk kira ansuran" value={selected?id:''} onChange={e=>choose(e.target.value)}>
    <option value="">Pilih motosikal…</option>
    {available.map(v=><option key={v.id} value={v.id}>{v.brand} {v.model} · {v.year} · {v.bikeCondition==='new'?'Baru':'Secondhand'} · {money(v.price)} · #{v.stockNo??v.id}{v.status==='reserved'?' (Ditempah)':''}</option>)}
   </select>
  </div>
  {selected&&<Aeon key={selected.id} vehicle={selected} settings={settings}/>}
 </section>
}
