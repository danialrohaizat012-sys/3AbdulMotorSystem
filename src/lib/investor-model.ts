export type InvestorRecord = {
  id: string; vehicle_id: number; plate: string; motorcycle: string; investor_name: string;
  capital_on: string; capital_amount: number; purchase_cost: number; additional_cost: number;
  sold_on: string | null; sale_price: number | null; sent_amount: number; sent_on: string | null;
  received_amount: number; received_on: string | null; received_account: 'company' | 'personal' | null;
  note: string; updated_at: string;
};
export type InvestorVehicle = {
  id: number; stock_no: number | null; plate: string; brand: string; model: string;
  status: string; cost: number; prep: number; price: number; sold_at: string | null;
};
type Calculable = Pick<InvestorRecord,'capital_amount'|'purchase_cost'|'additional_cost'|'sale_price'|'sent_amount'|'received_amount'>;
// Round the store's 60% to the nearest sen and assign the remaining sen to the investor.
export function investorTotals(row: Calculable) {
  if(row.sale_price===null) return null;
  const profit=row.sale_price-row.purchase_cost-row.additional_cost;
  if(profit<0) return {profit,store:0,investor:0,expectedSent:null,remainingStore:null,settled:false};
  const store=Math.round(profit*60/100);
  const investor=profit-store;
  const expectedSent=row.capital_amount+profit;
  return {profit,store,investor,expectedSent,remainingStore:Math.max(0,store-row.received_amount),
    settled:row.sent_amount===expectedSent&&row.received_amount===store};
}
export function investorDate(date:string){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(date));
  return ['year','month','day'].map(t=>parts.find(p=>p.type===t)!.value).join('-');
}
export function investorStatus(row: InvestorRecord, vehicle?: InvestorVehicle){
  if(row.sale_price===null) return vehicle?.status==='sold'?'Rekod jualan':'Belum terjual';
  if(vehicle&&(vehicle.status!=='sold'||vehicle.price!==row.sale_price||!vehicle.sold_at||
      investorDate(vehicle.sold_at)!==row.sold_on)) return 'Semak inventori';
  const totals=investorTotals(row)!;
  if(totals.profit<0) return 'Rugi · semakan';
  if(totals.settled) return 'Selesai';
  if(row.sent_amount>totals.expectedSent!||row.received_amount>totals.store) return 'Semak amaun';
  if(row.sent_amount<totals.expectedSent!) return 'Belum cukup transfer';
  return 'Tunggu pulangan 60%';
}
