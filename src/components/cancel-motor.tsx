import {useState} from 'react';
import {toast} from 'sonner';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from './ui/dialog';
import {cancelMotorSale} from '../lib/records';
import {money,vehicleId} from '../lib/motor';

type Sale={id:number;stockNo?:number|null;brand:string;model:string;plate:string;buyer:string;price:number;soldAt?:string|null};
export function CancelMotor({sale,refresh}:{sale:Sale;refresh:()=>Promise<void>}){
 const [open,set]=useState(false),[reason,write]=useState(''),[busy,wait]=useState(false),[error,tell]=useState('');
 const red={background:'#aa2839',color:'white',borderColor:'#ef6676'};
 async function submit(){
  if(busy||!sale.soldAt||reason.trim().length<5)return;
  wait(true);
  try{await cancelMotorSale(sale.id,sale.soldAt,sale.price,reason)}
  catch(e){tell(e instanceof Error?e.message:'Semak rekod sebelum mencuba lagi.');wait(false);return}
  set(false);toast.success('Jualan dibatalkan. Motor kembali Available. Refund direkodkan sahaja.');
  try{await refresh()}catch{toast.warning('Muat semula untuk melihat stok terkini.')}finally{wait(false)}
 }
 return <><button type="button" style={red} className="btn" onClick={()=>{write('');tell('');set(true)}}>Batalkan Jualan Motor</button>
 <Dialog open={open} onOpenChange={v=>{if(!busy)set(v)}}><DialogContent className="motor-dialog"><DialogHeader>
 <DialogTitle>Batalkan jualan {sale.brand} {sale.model}?</DialogTitle>
 <DialogDescription>{vehicleId(sale.id,sale.stockNo??undefined)} · {sale.plate} · {sale.buyer}</DialogDescription></DialogHeader>
 <p>Rekod refund penuh {money(sale.price)} mengikut kaedah bayaran asal. Motor kembali Available dengan harga sebelum diskaun. Maklumat pembeli dan seller dikosongkan pada stok.</p>
 <b>Tiada wang dipindahkan kepada pelanggan. Urus bayaran balik sebenar secara berasingan.</b>
 <label className="field">Sebab pembatalan (minimum 5 aksara)<textarea value={reason} maxLength={400} onChange={e=>write(e.target.value)}/></label>
 {!sale.soldAt&&<p role="alert">Tarikh jualan tiada. Semak rekod jualan.</p>}
 {error&&<p role="alert">{error}</p>}
 <div className="action-row"><button type="button" className="btn subtle" disabled={busy} onClick={()=>set(false)}>Kembali</button>
 <button type="button" style={red} className="btn" disabled={busy||!sale.soldAt||reason.trim().length<5} onClick={submit}>{busy?'Memproses…':'Sahkan pembatalan'}</button></div>
 </DialogContent></Dialog></>
}
