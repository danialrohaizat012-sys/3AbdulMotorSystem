import {can,canAccess} from './staff';
import type {StaffProfile} from './staff';

export type AdminSection='attendance'|'leave'|'purchases'|'transport'|'dashboard'|'inventory'|'vehicles'|'garage'|'sales'|'catalogue'|'accounting'|'staff';
export function adminLinks(staff:StaffProfile){
  const owner=staff.role==='owner', pos=canAccess(staff,'pos'), seller=can(staff,'pos_sell');
  return [
    {id:'dashboard' as const,label:owner?'Dashboard':'Dashboard Saya',href:'#dashboard',visible:canAccess(staff,'dashboard')},
    {id:'inventory' as const,label:'Inventori',href:'#inventory',visible:canAccess(staff,'inventory')},
    {id:'purchases' as const,label:'Belian Stok',href:'#purchases',visible:owner},
    {id:'vehicles' as const,label:'Jual motor',href:'#pos?tab=vehicles',visible:pos&&seller&&can(staff,'inventory_edit')},
    {id:'garage' as const,label:'Garaj',href:'#pos?service=1',visible:pos&&seller&&canAccess(staff,'garage')},
    {id:'transport' as const,label:'3 Abdul Transport',href:'#transport',visible:owner},
    {id:'sales' as const,label:'Rekod jualan',href:'#pos?tab=sales',visible:pos},
    {id:'attendance' as const,label:'Kehadiran',href:'#attendance',visible:canAccess(staff,'attendance')},
    {id:'leave' as const,label:'Cuti Staf',href:'#leave',visible:canAccess(staff,'leave')},
    {id:'catalogue' as const,label:'Katalog',href:'#catalogue',visible:true},
    {id:'accounting' as const,label:'Akaun',href:'#accounting',visible:canAccess(staff,'accounting')},
    {id:'staff' as const,label:'Staf',href:'#staff',visible:owner},
  ].filter(l=>l.visible);
}

export type PosTab='counter'|'garage'|'vehicles'|'products'|'sales'|'shift';
export function posTabs(staff:StaffProfile):PosTab[]{
  const seller=can(staff,'pos_sell'), vehicles=seller&&can(staff,'inventory_edit');
  if(staff.role==='inventory')return vehicles?['vehicles','sales']:['sales'];
  if(staff.role==='garage')return seller?['garage','sales','shift']:['sales'];
  return [...(vehicles?['vehicles' as const]:[]),...(seller?['garage','counter'] as const:[]),'sales','products',...(seller?['shift' as const]:[])];
}
export function posTabForHash(hash:string,staff:StaffProfile):PosTab{
  const params=new URLSearchParams(hash.split('?')[1]||'');
  const allowed=posTabs(staff);
  const requested=params.get('service')==='1'?'garage':params.get('tab')||(params.has('sale')?'sales':null);
  return allowed.includes(requested as PosTab)?requested as PosTab:allowed[0];
}
export function posTabHash(tab:PosTab){return tab==='garage'?'#pos?service=1':'#pos?tab='+tab}
export function activeSection(hash:string,staff:StaffProfile):AdminSection|null{
  const path=hash.split('?')[0];
  if(path==='#pos'){
    const tab=posTabForHash(hash,staff);
    return tab==='vehicles'?'vehicles':tab==='garage'||tab==='counter'?'garage':'sales';
  }
  return (['#attendance','#leave','#purchases','#transport','#dashboard','#inventory','#catalogue','#accounting','#staff'].includes(path)?path.slice(1):null) as AdminSection|null;
}
