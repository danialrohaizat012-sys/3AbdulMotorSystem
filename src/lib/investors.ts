import {supabase} from './supabase';
import type {InvestorRecord,InvestorVehicle} from './investor-model';
const client=()=>{if(!supabase)throw Error('Sambungan sistem belum tersedia.');return supabase};
export async function loadInvestors(){
  const records:InvestorRecord[]=[];
  const vehicles:InvestorVehicle[]=[];
  // Fetch all pages; never silently omit records due to the API's row limit.
  for(let offset=0;;offset+=250){
    const {data,error}=await client().from('accounting_investor_records').select('id,vehicle_id,plate,motorcycle,investor_name,capital_on,capital_amount,purchase_cost,additional_cost,sold_on,sale_price,sent_amount,sent_on,received_amount,received_on,received_account,note,updated_at').order('capital_on',{ascending:false}).order('id').range(offset,offset+249);
    if(error)throw Error(error.message);
    records.push(...data as InvestorRecord[]);if(data.length<250)break;
  }
  for(let offset=0;;offset+=250){
    const {data,error}=await client().from('vehicles').select('id,stock_no,plate,brand,model,status,cost,prep,price,sold_at').order('id',{ascending:false}).range(offset,offset+249);
    if(error)throw Error(error.message);
    vehicles.push(...data as InvestorVehicle[]);if(data.length<250)break;
  }
  return {records,vehicles};
}
type Input=Omit<InvestorRecord,'id'|'updated_at'>;
export async function saveInvestor(input:Input,existing?:InvestorRecord){
  const {vehicle_id,plate,motorcycle,...changes}=input;
  const query=existing?client().from('accounting_investor_records').update(changes).eq('id',existing.id).eq('updated_at',existing.updated_at):
    client().from('accounting_investor_records').insert(input);
  const {data,error}=await query.select('id').maybeSingle();
  if(error)throw Error(error.code==='23505'?'Motor ini sudah ada rekod pemodal. Muat semula senarai.':error.message);
  if(!data)throw Error('Rekod berubah atau akses tidak dibenarkan. Muat semula sebelum mengedit.');
}
