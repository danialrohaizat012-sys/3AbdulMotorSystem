import {Fragment,useState} from 'react';
import {Sheet,SheetContent,SheetTrigger,SheetTitle,SheetDescription} from './ui/sheet';
import {Clock,CalendarDays,ShoppingBag,Truck,Menu,LayoutDashboard,Package,Bike,Wrench,Receipt,BookOpen,Wallet,Users,LogOut} from 'lucide-react';
import {adminLinks,activeSection} from '../lib/admin-navigation';
import type {StaffProfile} from '../lib/staff';
import type {AdminSection} from '../lib/admin-navigation';
const icons:Record<AdminSection,typeof Bike>={attendance:Clock,leave:CalendarDays,purchases:ShoppingBag,transport:Truck,dashboard:LayoutDashboard,inventory:Package,vehicles:Bike,garage:Wrench,sales:Receipt,catalogue:BookOpen,accounting:Wallet,staff:Users};
export function AdminNav({staff,hash,onLogout}:{staff:StaffProfile;hash:string;onLogout:()=>void}){
  const links=adminLinks(staff),active=activeSection(hash,staff);
  const [open,setOpen]=useState(false);
  const groups:[string,AdminSection[]][]=[
    ['Utama',['dashboard']],['3 Abdul Motor',['inventory','purchases','vehicles','catalogue']],
    ['3 Abdul Garage',['garage']],['3 Abdul Transport',['transport']],
    ['Jualan & kewangan',['sales','accounting']],['Pengurusan staf',['attendance','leave','staff']]
  ];
  const menu=<div className="shop-side">
    <div className="shop-brand"><a onClick={()=>setOpen(false)} href={staff.role==='owner'?'#dashboard':links[0]?.href||'#catalogue'}><img src="./logo-320.webp" alt="" width="44" height="39"/><strong>3 ABDUL MOTOR</strong></a></div>
    <nav className="simple-nav" aria-label="Menu utama">{groups.map(([title,ids])=>{
      const items=ids.flatMap(id=>links.filter(l=>l.id===id));
      if(!items.length)return null;
      return <Fragment key={title}><span className="shop-category">{title}</span>
       {items.map(l=>{const Icon=icons[l.id];return <a onClick={()=>setOpen(false)} href={l.href} key={l.id} aria-current={active===l.id?'page':undefined} className={active===l.id?'active':''}><Icon size={18}/><span>{l.id==='transport'?'Rekod transport':l.id==='garage'?'Kaunter garaj':l.label}</span></a>})}
       {title==='3 Abdul Garage'&&staff.role!=='inventory'&&links.some(l=>l.id==='sales')&&<a href="#pos?tab=sales&kind=garage" onClick={()=>setOpen(false)}><Receipt size={18}/>Rekod servis</a>}
       {title==='Jualan & kewangan'&&staff.role==='owner'&&<a href="#accounting?tab=investors" onClick={()=>setOpen(false)}><Wallet size={18}/>Pemodal</a>}
      </Fragment>
    })}</nav>
    <div className="simple-user"><span>{staff.display_name}</span><button type="button" onClick={onLogout} className="btn subtle" aria-label="Log keluar"><LogOut size={16}/><span>Log keluar</span></button></div>
  </div>;
  return <>
    <aside className="shop-rail">{menu}</aside>
    <div className="shop-mobile">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger className="btn subtle"><Menu size={20}/>Menu</SheetTrigger>
        <SheetContent side="left" className="shop-drawer">
          <SheetTitle className="sr-only">Menu utama</SheetTitle>
          <SheetDescription className="sr-only">Pilih bahagian sistem</SheetDescription>
          {menu}
        </SheetContent>
      </Sheet>
      <strong>3 ABDUL MOTOR</strong>
    </div>
  </>;
}
