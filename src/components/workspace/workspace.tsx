'use client';
import SetupRegister from './setup-register';
import MenuWasteRecorder, {type WasteSection} from './menu-waste-recorder';
import {useWorkspaceTheme} from './workspace-theme';
import VendorAutomation from './vendor-automation';
import ManagerOperations from './manager-operations';
import PurchaseOrderDrafts from './purchase-order-drafts';
import PurchasingSuppliers from './purchasing-suppliers';
import SpendingLimitsPanel from './spending-limits';
import WeeklySchedules from './weekly-schedules';
import InventoryPanel from './inventory-panel';
import ProductCatalog from './product-catalog';
import A8ReviewPreview from './a8-review-preview';
import {useSupplierNames} from './supplier-field';
import ProductForm from './product-form';
import WasteCostNote from './waste-cost-note';
import PaymentMethods from './payment-methods';
import {CalendarClock,CreditCard,Gauge,Menu,ChevronRight,Moon,Sun,Trash2,X,Receipt,MoreHorizontal,Home,KeyRound,UserRound,Mail,FileText} from 'lucide-react';
import HomePanel from './home-panel';
import {alertTotal,useStockAlerts} from './stock-alerts';
import {DevicesPage,PinPauseNotice,type CafeSession} from './cafe-access';
import StaffNamesPage from './staff-names-page';
import StockSummaryPage from './stock-summary-page';
import SupplierInvoices,{useInvoiceStatus} from './supplier-invoices';
import {StatusBadge} from '@/components/ui/status-badge';
import './workspace-look.css';
import {Sheet,SheetTrigger,SheetContent,SheetTitle,SheetDescription} from '@/components/ui/sheet';
import {useCallback,useEffect,useRef,useState,useSyncExternalStore,type ReactNode} from 'react';
import {useRequestScope} from '@/hooks/use-request-scope';
import {Package,ShoppingBag,BookOpen,History,Truck,Search,ArrowRight,Download,Check,Leaf,AlertCircle,ClipboardList} from 'lucide-react';
import {legacyInventorySections,exactInventorySections,supplierSections,salesSections,wasteSections,type InventorySection,type SupplierSection,type SalesSection,type InventoryMode} from './workspace-navigation';
import SalesPanel from './sales-panel';
import {openingPlace,workspaceHref,workspacePath,workspacePlace} from '@/lib/workspace-address';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {AlertDialog,AlertDialogContent,AlertDialogTitle,AlertDialogDescription,AlertDialogCancel,AlertDialogFooter} from '@/components/ui/alert-dialog';
import {Skeleton} from '@/components/ui/skeleton';
import {money,suppliers,type Product,type Order} from '@/lib/pantry';
import OrderProductList from './order-product-list';
import {RunOutButton} from './run-out';
import {orderCategories} from './order-product-groups';
const fresh=():Product=>({id:crypto.randomUUID(),name:'',supplier:'',sku:'',pack:'',unit:'',price:0,priceKnown:false,category:'',url:'',sample:false});
async function request(companyId:string,body?:Record<string,unknown>){const r=await fetch('/api/workspace?companyId='+encodeURIComponent(companyId),body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,companyId})}:undefined);const d=await r.json() as {error?:string;products:Product[];removedProducts?:Product[];orders:Order[];order:Order;removedId?:string;removed?:number;kept?:{name:string;usedBy:string[]}[]};if(!r.ok)throw new Error(d.error||'Unable to complete request.');return d;}
export default function Workspace({email,companyId,companyName,companyMenu,role,onDirtyChange,cafeSession,deviceControl,onCafeSetup,onAccessChanged}:{email:string;companyId:string;companyName:string;companyMenu?:ReactNode;role:string;cafeSession?:CafeSession;deviceControl?:ReactNode;onCafeSetup?:()=>void;onAccessChanged?:()=>void;onDirtyChange:(dirty:boolean)=>void}){
// The practice notice is shown until dismissed in this browser.
const practiceKey='pantrack-practice-notice-dismissed';
const storedPracticeDismissal=useSyncExternalStore(listen=>{window.addEventListener('storage',listen);return()=>window.removeEventListener('storage',listen);},()=>{try{return localStorage.getItem(practiceKey)==='1';}catch{return false;}},()=>true);
const [practiceDismissedNow,setPracticeDismissedNow]=useState(false),practiceDismissed=storedPracticeDismissal||practiceDismissedNow;
function dismissPractice(){setPracticeDismissedNow(true);try{localStorage.setItem(practiceKey,'1');}catch{}}
const [wasteHeld,setWasteHeld]=useState(0);
// The workspace renders only in the browser, once the company list has loaded.
const [opening]=useState(()=>openingPlace(location.pathname,location.search));
const openingSection=<T extends string>(page:string,choices:readonly {id:T}[],first:T)=>opening.page===page?choices.find(item=>item.id===opening.section)?.id??first:first;
const [selectedTab,setTab]=useState(opening.page);
const [products,setProducts]=useState<Product[]>([]),[removedProducts,setRemovedProducts]=useState<Product[]>([]),[orders,setOrders]=useState<Order[]>([]),[qty,setQty]=useState<Record<string,number>>({}),[search,setSearch]=useState(''),[category,setCategory]=useState('All products'),[inOrderOnly,setInOrderOnly]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState(false),[review,setReview]=useState(false),[editing,setEditing]=useState<Product|null>(null),[detail,setDetail]=useState<Order|null>(null),[notice,setNotice]=useState('');
const key=useRef(''),lock=useRef(false);
const [inventoryDirty,setInventoryDirty]=useState(false);
const [poEnabled,setPoEnabled]=useState<boolean|null>(null),[poDirty,setPoDirty]=useState(false);
const [registryEnabled,setRegistryEnabled]=useState(false),[registryDirty,setRegistryDirty]=useState(false),[registryRefresh,setRegistryRefresh]=useState(0);
const [limitsEnabled,setLimitsEnabled]=useState<boolean|null>(null),[limitsDirty,setLimitsDirty]=useState(false);
const supplierNames=useSupplierNames(companyId,role,registryEnabled,products,!!editing);
// Payment methods shows in the menu only once card setup works (it said "coming soon" before).
const [paymentsReady,setPaymentsReady]=useState(false);
// Supplier invoices (R4b) show only where they are switched on, with private storage.
// Invoices (R4b, R4c): on only with private storage; the count of invoices to check is for managers and the owner.
const [invoiceRefresh,setInvoiceRefresh]=useState(0);
const invoiceStatus=useInvoiceStatus(companyId,`${invoiceRefresh}:${selectedTab==='home'}`),invoicesReady=invoiceStatus.ready,invoicesToCheck=role==='owner'||role==='manager'?invoiceStatus.toCheck:0;
useEffect(()=>{if(role!=='owner')return;let live=true;fetch('/api/payments?companyId='+encodeURIComponent(companyId),{cache:'no-store'}).then(async r=>r.ok?(await r.json()) as {configured?:boolean}:null).then(body=>{if(live)setPaymentsReady(body?.configured===true);},()=>{});return()=>{live=false;};},[companyId,role]);
const [weeklyEnabled,setWeeklyEnabled]=useState<boolean|null>(null),[weeklyDirty,setWeeklyDirty]=useState(false);
const [wasteDirty,setWasteDirty]=useState(false),[inventoryRefresh,setInventoryRefresh]=useState(0);
const [navigationOpen,setNavigationOpen]=useState(false);
const [wasteEnabled,setWasteEnabled]=useState<boolean|null>(null),[wasteLaunch,setWasteLaunch]=useState(0),[wasteSection,setWasteSection]=useState<WasteSection>(()=>openingSection('waste',wasteSections,'record')),[stockFocus,setStockFocus]=useState<string>(),[stockStep,setStockStep]=useState<string>(),[adding,setAdding]=useState(false);
const [inventorySection,setInventorySection]=useState<InventorySection>(()=>openingSection('inventory',exactInventorySections,'stock'));
const [supplierSection,setSupplierSection]=useState<SupplierSection>(()=>role==='owner'?openingSection('suppliers',supplierSections,'vendors'):'vendors');
const [salesSection,setSalesSection]=useState<SalesSection>(()=>openingSection('sales',salesSections,'record'));
const [inventoryMode,setInventoryMode]=useState<InventoryMode>('legacy');
const {theme,toggleTheme}=useWorkspaceTheme();
// A page this person or café doesn't have says so instead of opening. While a page's switch is still unknown it waits.
const featureOff:Partial<Record<string,boolean>>={waste:wasteEnabled===false,purchasing:poEnabled===false,'weekly-drafts':weeklyEnabled===false,'spending-limits':role!=='owner'||limitsEnabled===false,payments:role!=='owner',setup:role!=='owner',devices:role!=='owner','stock-summary':role!=='owner'||inventoryMode!=='exact',invoices:invoicesReady===false};
// With exact stock, Products is part of Stock (2026-12-07): its old address opens Stock.
const catalogIsStock=selectedTab==='catalog'&&inventoryMode==='exact';
const tab=featureOff[selectedTab]?'unavailable':catalogIsStock?'inventory':selectedTab;
// Stock alerts (R2b, decision 0015) for managers and the owner, reloaded on each visit to Home.
const stockAlerts=useStockAlerts(companyId,role==='owner'||role==='manager',inventoryRefresh+(tab==='home'?':home':'')),alertCount=alertTotal(stockAlerts);
const featureWaiting=({waste:wasteEnabled,purchasing:poEnabled,'weekly-drafts':weeklyEnabled,'spending-limits':limitsEnabled,invoices:invoicesReady} as Record<string,boolean|null>)[tab]===null;
const [showOrderDock,setShowOrderDock]=useState(false);
const orderTotalRef=useRef<HTMLDivElement|null>(null);
useEffect(()=>{if(tab!=='order')return;const totalRow=orderTotalRef.current;if(!totalRow)return;const observer=new IntersectionObserver(([entry])=>setShowOrderDock(!entry.isIntersecting));observer.observe(totalRow);return()=>{observer.disconnect();setShowOrderDock(false);};},[tab]);
const changeInventoryMode=useCallback((mode:InventoryMode)=>{setInventoryMode(mode);const choices=mode==='exact'?exactInventorySections:legacyInventorySections;setInventorySection(current=>choices.some(item=>item.id===current)?current:'stock');},[]);
// Menu groups: everyday work first, then buying, then settings.
const navigation:Array<{value:string;label:string;icon:typeof Package;group:string}>=[
  {value:'home',label:'Home',icon:Home,group:'Today'},
  {value:'inventory',label:'Inventory',icon:Package,group:'Today'},
  {value:'sales',label:'Sales',icon:Receipt,group:'Today'},
  ...(wasteEnabled?[{value:'waste',label:'Waste',icon:Trash2,group:'Today'}]:[]),
  {value:'order',label:'New order',icon:ShoppingBag,group:'Buying'},
  // What to buy is now the Suggested list on New order (2026-12-10); the older stock mode keeps it.
  ...(inventoryMode==='exact'?[]:[{value:'what-to-buy',label:'What to buy',icon:ClipboardList,group:'Buying'}]),
  {value:'history',label:'Order history',icon:History,group:'Buying'},
  ...(invoicesReady?[{value:'invoices',label:'Invoices',icon:FileText,group:'Buying'}]:[]),
  ...(poEnabled?[{value:'purchasing',label:'Purchase-order drafts',icon:ShoppingBag,group:'Buying'}]:[]),
  ...(weeklyEnabled?[{value:'weekly-drafts',label:'Weekly drafts',icon:CalendarClock,group:'Buying'}]:[]),
  {value:'suppliers',label:'Suppliers',icon:Truck,group:'Buying'},
  ...(role==='owner'&&limitsEnabled?[{value:'spending-limits',label:'Spending limits',icon:Gauge,group:'Settings'}]:[]),
  {value:'staff-names',label:'Staff names',icon:UserRound,group:'Settings'},
  ...(role==='owner'&&inventoryMode==='exact'?[{value:'stock-summary',label:'Stock summary',icon:Mail,group:'Settings'}]:[]),
  ...(role==='owner'&&paymentsReady?[{value:'payments',label:'Payment methods',icon:CreditCard,group:'Settings'}]:[]),...(role==='owner'?[{value:'setup',label:'Setup & register',icon:Check,group:'Settings'},{value:'devices',label:'Devices & PINs',icon:KeyRound,group:'Settings'}]:[]),
];
// Grouped by job (2026-12-07): Products (the catalog) sits under Inventory, and What to buy (the
// purchasing plan) under Buying, so the menu item lit up is not always the page's own.
const navTab=tab==='catalog'?'inventory':tab==='inventory'&&inventorySection==='plan'?'what-to-buy':tab;
const inventoryMenu=(inventoryMode==='exact'?exactInventorySections:legacyInventorySections).filter(item=>item.id!=='plan').flatMap(item=>item.id==='stock'&&inventoryMode!=='exact'?[item,{id:'products',label:'Products'}]:[item]);
// Unfinished pages ("coming soon") stay out of the menu.
const ready=<T extends {id:string}>(items:readonly T[])=>items.filter(item=>!('soon' in item&&item.soon));
const subsections=navTab==='inventory'?inventoryMenu:navTab==='waste'?wasteSections.map(item=>item.id==='review'&&wasteHeld?{...item,label:`${item.label} (${wasteHeld})`}:item):navTab==='sales'?ready(salesSections):[];
const activeSubsection=tab==='catalog'?'products':catalogIsStock?'stock':navTab==='inventory'?inventorySection:navTab==='waste'?wasteSection:navTab==='sales'?salesSection:supplierSection;
const placeSection=({inventory:inventorySection,waste:wasteSection,sales:salesSection,suppliers:role==='owner'?supplierSection:'vendors'} as Record<string,string>)[selectedTab];
const activeLabel=[navigation.find(item=>item.value===navTab)?.label,subsections.find(item=>item.id===activeSubsection)?.label].filter(Boolean).join(' / ');
// The address follows the page. Opening replaces the address it came with; later pages can be returned to.
const addressOpened=useRef(false);
useEffect(()=>{const place={page:selectedTab,section:placeSection};
  if(!addressOpened.current){addressOpened.current=true;if(location.pathname!==workspacePath(place))history.replaceState(null,'',workspacePath(place)+location.search);}
  // An old What to buy address is replaced by New order, so Back doesn't return to it.
  else if(location.pathname!==workspacePath(place)){if(place.page==='order'&&location.pathname===workspacePath({page:'inventory',section:'plan'}))history.replaceState(null,'',workspaceHref(place,location.search));else history.pushState(null,'',workspaceHref(place,location.search));}
},[selectedTab,placeSection]);
useEffect(()=>{document.title=(activeLabel||'Pantrack')+(activeLabel?' | Pantrack':'');},[activeLabel]);
useEffect(()=>{
  // Back and forward change the page here, so unfinished entries stay (see EARLY_BACK_SCRIPT).
  function back(){const place=workspacePlace(location.pathname);if(!place)return false;
    if(place.page==='inventory')setInventorySection(place.section as InventorySection);else if(place.page==='waste')setWasteSection(place.section as WasteSection);else if(place.page==='sales')setSalesSection(place.section as SalesSection);else if(place.page==='suppliers')setSupplierSection(role==='owner'?place.section as SupplierSection:'vendors');
    setTab(place.page);setNavigationOpen(false);setReview(false);setDetail(null);return true;}
  window.pantrackBack=back;return()=>{if(window.pantrackBack===back)delete window.pantrackBack;};
},[role]);
function chooseSubsection(id:string){if(navTab==='inventory'){if(id==='products')setTab('catalog');else{setTab('inventory');setInventorySection(id as InventorySection);}}else if(tab==='waste')setWasteSection(id as WasteSection);else if(tab==='sales')setSalesSection(id as SalesSection);else setSupplierSection(id as SupplierSection);setNavigationOpen(false);}
function renderNavigation(mobile=false){return <nav aria-label="Workspace sections" className="sidebar-navigation">{navigation.map(({value,label,icon:Icon,group},index)=><div className="sidebar-group" key={value}>
  {group!==navigation[index-1]?.group&&<div className="sidebar-group-heading" aria-hidden="true"><span className="sidebar-item-label">{group}</span></div>}
  <button type="button" className="sidebar-main-item" aria-label={value==='home'&&alertCount?`${label}, ${alertCount} alert${alertCount===1?'':'s'}`:value==='invoices'&&invoicesToCheck?`${label}, ${invoicesToCheck} to check`:label} title={label} aria-current={navTab===value&&!subsections.length?'page':undefined} data-active={navTab===value} onClick={event=>{if(!mobile)event.currentTarget.focus();if(value==='what-to-buy'){setTab('inventory');setInventorySection('plan');}else{setTab(value);if(value==='inventory'&&inventorySection==='plan')setInventorySection('stock');}if(mobile&&value!=='inventory'&&value!=='waste'&&value!=='sales')setNavigationOpen(false);}}><Icon size={18}/><span className="sidebar-item-label">{label}</span>{value==='history'&&orders.length>0&&<span className="count sidebar-item-label">{orders.length}</span>}{value==='invoices'&&invoicesToCheck>0&&<span className="count sidebar-item-label">{invoicesToCheck}</span>}{value==='home'&&alertCount>0&&<><span className="count sidebar-item-label" data-tone="alert">{alertCount}</span><span className="nav-alert-dot" aria-hidden="true"/></>}</button>
  {navTab===value&&subsections.length>0&&<div className="sidebar-subsections">{subsections.map(item=><button type="button" key={item.id} aria-current={activeSubsection===item.id?'page':undefined} onClick={()=>chooseSubsection(item.id)}>{item.label}{'soon' in item&&item.soon&&<span className="soon-badge">Soon</span>}</button>)}</div>}
</div>)}</nav>;}
const [removing,setRemoving]=useState<Order|null>(null);
useEffect(()=>{onDirtyChange(inventoryDirty||wasteDirty||poDirty||registryDirty||limitsDirty||weeklyDirty||Object.values(qty).some(n=>n>0));},[qty,wasteDirty,poDirty,registryDirty,limitsDirty,weeklyDirty,inventoryDirty,onDirtyChange]);
const beginRequest=useRequestScope(companyId);
const loadData=useCallback(()=>{const current=beginRequest();return request(companyId).then(data=>{if(!current())return;setProducts(data.products);setRemovedProducts(data.removedProducts??[]);setOrders(data.orders);}).catch(e=>{if(current())setError((e as Error).message);}).finally(()=>{if(current())setLoading(false);});},[companyId,beginRequest]);
function load(){setLoading(true);setError('');return loadData();}
useEffect(()=>{void loadData();},[loadData]);
function quantity(id:string,n:number){if(!Number.isInteger(n)||n<0||n>999)return;setQty(q=>({...q,[id]:n}));key.current='';}
// Adding suggestions sets several amounts at once; each stays within an order line's limits.
function quantities(next:Record<string,number>){setQty(Object.fromEntries(Object.entries(next).filter(([,n])=>Number.isInteger(n)&&n>=0&&n<=999)));key.current='';}
// An old What to buy address or bookmark opens New order, where the suggestions now are
// (adjusted while rendering, as React allows for a component's own state).
if(inventoryMode==='exact'&&tab==='inventory'&&inventorySection==='plan'){setInventorySection('stock');setTab('order');}
useEffect(()=>{const context=(document as any).modelContext;if(!context?.registerTool)return;const abort=new AbortController();Promise.resolve(context.registerTool({name:'stage_order_quantities',description:'Set quantities in the current draft for review. Does not save or send an order.',inputSchema:{type:'object',properties:{items:{type:'array',items:{type:'object',properties:{id:{type:'string'},quantity:{type:'integer',minimum:0,maximum:999}},required:['id','quantity'],additionalProperties:false}}},required:['items'],additionalProperties:false},annotations:{readOnlyHint:false},execute:(input:any)=>{if(!Array.isArray(input?.items)||input.items.some((i:any)=>!products.some(p=>p.id===i.id)||!Number.isInteger(i.quantity)||i.quantity<0||i.quantity>999))throw new Error('Invalid product or quantity');setQty(q=>({...q,...Object.fromEntries(input.items.map((i:any)=>[i.id,i.quantity]))}));key.current='';setTab('order');return {staged:input.items.length,sent:false};}},{signal:abort.signal})).catch(()=>{});return ()=>abort.abort();},[products]);
const items=products.filter(p=>qty[p.id]>0).map(p=>({...p,quantity:qty[p.id]})),total=items.reduce((s,p)=>s+p.price*p.quantity,0),groups=[...new Set(items.map(p=>p.supplier))];
const orderable=products.filter(p=>p.priceKnown!==false&&!!p.supplier&&!!p.sku),categories=orderCategories(orderable);
const shown=orderable.filter(p=>(category==='All products'||p.category===category)&&(!inOrderOnly||qty[p.id]>0)&&[p.name,p.sku,p.supplier].join(' ').toLowerCase().includes(search.toLowerCase()));
function openReview(){setError('');setReview(true);}
async function prepare(){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{if(!key.current)key.current=crypto.randomUUID();const d=await request(companyId,{action:'prepare',id:key.current,items:items.map(p=>({id:p.id,quantity:p.quantity}))});setOrders(o=>[d.order,...o.filter(x=>x.id!==d.order.id)]);setQty({});key.current='';setReview(false);setDetail(d.order);setNotice('Order saved. Nothing has been sent to suppliers.');setTab('history');}catch(e){setError((e as Error).message);}finally{lock.current=false;setBusy(false);}}
async function saveProduct(product:Product){if(busy)return;setBusy(true);setError('');try{await request(companyId,{action:'product',product});setProducts(p=>[...p.filter(x=>x.id!==product.id),product]);setEditing(null);setInventoryRefresh(n=>n+1);
  // Adding with exact stock goes straight on to step 2: how it's counted and how much there is.
  if(adding&&inventoryMode==='exact'){setAdding(false);setStockStep('Step 2 of 2: how you count it and how much you have now.');setStockFocus(product.id);setInventorySection('stock');setTab('inventory');setNotice(product.name+' added.');}else{setAdding(false);setNotice('Product saved.');}}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
// Removing hides a product everywhere except Products and past records.
async function reloadCatalog(){const data=await request(companyId);setProducts(data.products);setRemovedProducts(data.removedProducts??[]);setInventoryRefresh(n=>n+1);return data;}
function dropFromDraft(ids:string[]){setQty(q=>{const next={...q};let changed=false;for(const id of ids)if(next[id]){delete next[id];changed=true;}if(changed)key.current='';return changed?next:q;});}
async function removeProduct(product:Product){await request(companyId,{action:'removeProduct',id:product.id});dropFromDraft([product.id]);await reloadCatalog();setNotice(product.name+' removed. You can restore it from Removed products.');}
async function restoreProduct(product:Product){await request(companyId,{action:'restoreProduct',id:product.id});await reloadCatalog();setNotice(product.name+' restored.');}
async function removeSamples(){const before=products.filter(p=>p.sample).map(p=>p.id);const result=await request(companyId,{action:'removeSamples'});const data=await reloadCatalog();dropFromDraft(before.filter(id=>!data.products.some(p=>p.id===id)));const kept=result.kept??[];setNotice((result.removed?`${result.removed} sample product${result.removed===1?'':'s'} removed.`:'No sample products were removed.')+(kept.length?` Still used in a recipe: ${kept.map(k=>k.name).join(', ')}.`:''));}
async function removeOrder(){if(!removing||lock.current)return;lock.current=true;setBusy(true);setError('');try{await request(companyId,{action:'remove',id:removing.id});setOrders(o=>o.filter(x=>x.id!==removing.id));if(detail?.id===removing.id)setDetail(null);setRemoving(null);setNotice('Prepared order removed from this company’s history.');}catch(e){setError((e as Error).message);}finally{lock.current=false;setBusy(false);}}
function download(o:Order,supplier:string){const rows=[['PREPARED ORDER — NOT SENT'],['Supplier',supplier],['Order reference',o.id],['Created',o.created],['Prices are estimates; tax and delivery excluded'],['Product','SKU','Pack size','Unit','Quantity','Estimated unit price','Estimated line total'],...o.items.filter(p=>p.supplier===supplier).map(p=>[p.name,p.sku,p.pack,p.unit,p.quantity,money(p.price),money(p.price*p.quantity)])];const csv=rows.map(r=>r.map(v=>'"'+String(v).replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));a.download='prepared-order-'+supplier.replace(/[^a-z0-9]/gi,'-')+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}
const summary=(list:typeof items)=>[...new Set(list.map(p=>p.supplier))].map(s=>{const lines=list.filter(p=>p.supplier===s),subtotal=lines.reduce((a,p)=>a+p.quantity*p.price,0),minimum=suppliers.find(x=>x.name===s)?.minimum;return <section className="supplier-summary" key={s}><div className="between"><strong>{s}</strong><span>{money(subtotal)}</span></div>{lines.map(p=><div className="review-line" key={p.id}><span>{p.name}<small>{p.sku} · {p.pack}</small></span><strong>{p.quantity} {p.unit}{p.quantity!==1?'s':''}</strong></div>)}{minimum&&subtotal<minimum*100?<p className="warning">Below sample minimum of {money(minimum*100)}.</p>:null}<small>Prices are estimates. Check them with the supplier when you order.</small></section>;});
return <div className="app sidebar-workspace look-mercury" data-workspace-theme={theme}>
<header className="topbar">
  <a className="brand" href="/"><span><Package size={22}/></span>pantrack<span className="brand-period">.</span></a>
  <div className="topbar-company">{companyMenu??<strong>{companyName}</strong>}</div>
  <div className="workspace-name"><ChevronRight size={14}/><span>{activeLabel}</span></div>
  <Button className="waste-entry-button" type="button" variant="outline" aria-label="Record waste" disabled={!wasteEnabled} onClick={()=>{setWasteSection('record');setWasteLaunch(n=>n+1);}}><Trash2 size={16}/><span className="waste-entry-label">Record waste</span></Button><RunOutButton companyId={companyId} products={products}/>
  {deviceControl}
  <button type="button" className="workspace-theme-toggle" aria-label={theme==='dark'?'Switch to light mode':'Switch to dark mode'} aria-pressed={theme==='dark'} onClick={toggleTheme}>{theme==='dark'?<Sun size={18}/>:<Moon size={18}/>}</button>
  <span className="account" title={email}>{email.split('@')[0]} <span className="avatar">{email.slice(0,1).toUpperCase()}</span></span>
</header>
<div className="workspace-shell">
  <aside className="workspace-sidebar">
    {renderNavigation()}
    <div className="sidebar-foot"><span className="sidebar-status-dot"/>Purchasing workspace<small>Prepare. Review. Order with care.</small></div>
  </aside>
  <div className="workspace-body">
    <div className="mobile-workspace-nav">
      <Sheet open={navigationOpen} onOpenChange={setNavigationOpen}>
        <SheetTrigger asChild><Button variant="outline" aria-label="Open workspace navigation"><Menu size={18}/>Menu</Button></SheetTrigger>
        <SheetContent side="left" className="workspace-navigation-sheet">
          <SheetTitle>Pantrack workspace</SheetTitle><SheetDescription>{companyName}</SheetDescription>
          {renderNavigation(true)}
        </SheetContent>
      </Sheet>
      <span>{activeLabel}</span>
    </div>
<main data-workspace-page={tab}>{!practiceDismissed&&<div className="demo-banner"><Leaf size={17}/><span><strong>Practice mode.</strong> Nothing is sent to suppliers.</span><button type="button" className="demo-banner-dismiss" aria-label="Dismiss practice notice" onClick={dismissPractice}><X size={16}/></button></div>}
{error&&<div role="alert" className="error">{error} <button onClick={()=>void load()}>Retry loading</button></div>}{notice&&<div className="notice" role="status">{notice}<button aria-label="Dismiss notification" onClick={()=>setNotice('')}>×</button></div>}
<MenuWasteRecorder onHeldCountChange={setWasteHeld} companyId={companyId} email={email} role={role} page={tab==='waste'} headerNote={(role==='owner'||role==='manager')&&tab==='waste'?<WasteCostNote companyId={companyId} products={products} refreshKey={inventoryRefresh}/>:undefined} section={wasteSection} launchCount={wasteLaunch} refreshKey={inventoryRefresh} onEnabledChange={setWasteEnabled} onDirtyChange={setWasteDirty} onSaved={()=>setInventoryRefresh(n=>n+1)} onSection={section=>{setWasteSection(section);setTab('waste');}} onSetup={id=>{setStockFocus(id);setInventorySection('stock');setInventoryRefresh(n=>n+1);setTab('inventory');}}/>
<PurchaseOrderDrafts key={companyId} companyId={companyId} active={tab==='purchasing'} refreshKey={registryRefresh} onEnabledChange={setPoEnabled} onDirtyChange={setPoDirty}/>
<PurchasingSuppliers key={companyId+'suppliers'} companyId={companyId} active={tab==='suppliers'&&supplierSection==='vendors'} onEnabledChange={setRegistryEnabled} onDirtyChange={setRegistryDirty} onSaved={()=>setRegistryRefresh(n=>n+1)}/>
<WeeklySchedules key={companyId+'weekly'} companyId={companyId} active={tab==='weekly-drafts'} onEnabledChange={setWeeklyEnabled} onDirtyChange={setWeeklyDirty}/>
{role==='owner'&&<SpendingLimitsPanel key={companyId+'limits'} companyId={companyId} active={tab==='spending-limits'} onEnabledChange={setLimitsEnabled} onDirtyChange={setLimitsDirty}/>}
{featureWaiting&&<p className="empty" role="status">Loading…</p>}
{tab==='unavailable'&&<section className="empty"><h1>This page isn’t available</h1><p>It may be switched off for this café, or only an owner can open it. If it usually works, refresh to try again.</p><Button onClick={()=>setTab('home')}>Go to Home</Button></section>}
{tab==='home'&&role==='owner'&&<PinPauseNotice companyId={companyId} onOpen={()=>setTab('devices')}/>}
{tab==='staff-names'&&<StaffNamesPage companyId={companyId} role={role}/>}
{tab==='invoices'&&invoicesReady&&<SupplierInvoices key={`invoices-${companyId}`} companyId={companyId} role={role} onChanged={change=>{setInvoiceRefresh(n=>n+1);if(change?.pricesChanged)void reloadCatalog().catch(()=>{});}}/>}
{role==='owner'&&inventoryMode==='exact'&&tab==='stock-summary'&&<StockSummaryPage key={companyId} companyId={companyId}/>}
{tab==='devices'&&<DevicesPage companyId={companyId} session={cafeSession??{device:null,freshPassword:false}} onSetUp={onCafeSetup} onChanged={()=>onAccessChanged?.()}/>}
{tab==='home'&&<HomePanel companyId={companyId} companyName={companyName} email={email} role={role} alerts={stockAlerts} products={products} orders={orders} draftCount={items.length} refreshKey={inventoryRefresh} invoicesToCheck={invoicesReady?invoicesToCheck:0} onStockChanged={()=>setInventoryRefresh(n=>n+1)} onNavigate={value=>{setTab(value);if(value==='inventory')setInventorySection('stock');}}/>}
{tab==='order'&&<section className="order-section"><div className="page-heading"><div><h1>Create a new order</h1></div><div className="step-label"><span>1</span> Select products <i>—</i> 2 Review</div></div>
<div className="order-layout"><section className="product-panel"><div className="catalog-tools"><div className="search"><Search size={18}/><Input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search products, suppliers, or SKUs" aria-label="Search products"/></div><div className="filters">{categories.map(c=><button className={category===c?'active':''} key={c} onClick={()=>setCategory(c)}>{c}</button>)}<button className={inOrderOnly?'active':''} aria-pressed={inOrderOnly} onClick={()=>setInOrderOnly(v=>!v)}>In my order ({items.length})</button></div></div>
{loading?<div className="loading">{[1,2,3,4].map(i=><Skeleton key={i} className="h-16 w-full mb-4"/>)}</div>:<OrderProductList companyId={companyId} products={shown} totalCount={orderable.length} qty={qty} onQuantity={quantity} onQuantities={quantities} orderable={orderable} searching={!!search.trim()}/>}{!loading&&shown.length===0&&<div className="empty">{inOrderOnly&&!items.length?'Nothing in your order yet.':'No matching products. Try another search.'}</div>}<div className="table-foot">{shown.length} products <span>USD · prices are estimates</span></div>{inventoryMode==='exact'&&(role==='owner'||role==='manager')&&<details className="inventory-review-details"><summary>Clover review</summary><A8ReviewPreview companyId={companyId} products={products}/></details>}</section>
<aside className="basket"><div className="between"><h2>Your order</h2><ShoppingBag size={21}/></div><p>{items.length} products across {groups.length} suppliers</p><div className="basket-lines">{groups.length?groups.map(s=><div key={s} className="basket-supplier"><div className="between"><strong>{s}</strong><span>{money(items.filter(p=>p.supplier===s).reduce((a,p)=>a+p.quantity*p.price,0))}</span></div><small>{items.filter(p=>p.supplier===s).length} products</small></div>):<div className="basket-empty"><ShoppingBag size={34}/><strong>Make room for next week.</strong><span>Add quantities to start your order.</span></div>}</div><div className="between total" ref={orderTotalRef}><span>Estimated subtotal</span><strong>{money(total)}</strong></div><small>Tax and delivery calculated by each supplier.</small><Button className="review-button" disabled={!items.length||loading} onClick={openReview}>Review order <ArrowRight size={17}/></Button><div className="basket-note"><Check size={16}/> You review every order before saving.</div></aside></div>
{tab==='order'&&showOrderDock&&<div className="order-total-dock" aria-label="Order total"><div><span>Estimated subtotal</span><strong>{money(total)}</strong></div><Button disabled={!items.length||loading} onClick={openReview}>Review order <ArrowRight size={16}/></Button></div>}
</section>}
{tab==='catalog'&&<ProductCatalog products={products} removedProducts={removedProducts} canRemove={role==='owner'||role==='manager'} onRemove={removeProduct} onRestore={restoreProduct} onRemoveSamples={removeSamples} onAdd={()=>setEditing(fresh())} onEdit={product=>setEditing({...product})} onWasteSetup={wasteEnabled?()=>{setWasteSection('setup');setTab('waste');}:undefined}/>}
{tab==='history'&&<section><div className="page-heading"><div><h1>Order history</h1></div></div>{orders.length?<div className="history-list">{orders.map(o=><article className="history-card" key={o.id}><div><strong>Order {o.id.slice(0,8).toUpperCase()}</strong><small>{new Date(o.created).toLocaleString()} · {o.items.length} products</small></div><StatusBadge tone={o.status.toLowerCase().includes('not sent')?'neutral':'good'}>{o.status}</StatusBadge><strong>{money(o.total)}</strong><Button variant="outline" onClick={()=>setDetail(o)}>View & export</Button>{o.status==='Prepared — not sent'&&<Button variant="ghost" className="remove-order" onClick={()=>{setError('');setRemoving(o);}}>Remove</Button>}<Button variant="ghost" onClick={()=>{setQty(Object.fromEntries(o.items.filter(i=>products.some(p=>p.id===i.id)).map(i=>[i.id,i.quantity])));key.current='';setTab('order');setNotice('Order loaded as a new draft. Current catalog prices apply.');}}>Reorder</Button></article>)}</div>:<div className="empty"><History size={35}/><h2>Your first order starts here.</h2><p>Choose products and save a reviewed order to build your history.</p><Button onClick={()=>setTab('order')}>Create an order</Button></div>}</section>}
{tab==='setup'&&<section><SetupRegister companyId={companyId} products={products} onNavigate={setTab}/></section>}
{/* One Suppliers page: the supplier list (when enabled) under "Your suppliers", automation below it. */}
{tab==='suppliers'&&!(registryEnabled&&supplierSection==='vendors')&&<section>{role==='owner'?<VendorAutomation section={supplierSection} companyId={companyId} products={products}/>:<ManagerOperations companyId={companyId}/>}</section>}
{<section hidden={tab!=='inventory'}><InventoryPanel catalog={{removedProducts,onAdd:()=>{setAdding(true);setEditing(fresh());},onEdit:product=>{setAdding(false);setEditing(product);},onRemove:removeProduct,onRestore:restoreProduct,onRemoveSamples:removeSamples,onSave:async product=>{await request(companyId,{action:'product',product});setProducts(p=>[...p.filter(x=>x.id!==product.id),product]);}}} focusStep={stockStep} onFocusHandled={()=>{setStockFocus(undefined);setStockStep(undefined);}} onCatalogReload={async()=>{const data=await request(companyId);setProducts(data.products);setRemovedProducts(data.removedProducts??[]);setInventoryRefresh(n=>n+1);}} refreshKey={inventoryRefresh} section={catalogIsStock?'stock':inventorySection} onSectionChange={section=>{setInventorySection(section);if(catalogIsStock)setTab('inventory');}} onDirtyChange={setInventoryDirty} focusProductId={stockFocus} onModeChange={changeInventoryMode} companyId={companyId} products={products} role={role} hasDraft={items.length>0} onStage={q=>{setQty(q);key.current='';setTab('order');setNotice('Replenishment plan loaded. Review quantities, prices, and suppliers before saving.');}}/></section>}{tab==='sales'&&<SalesPanel key={salesSection} companyId={companyId} role={role} section={salesSection} products={products} onSection={setSalesSection} onInventoryChanged={()=>setInventoryRefresh(n=>n+1)}/>}{tab==='payments'&&<section><PaymentMethods companyId={companyId} companyName={companyName} hasDraft={items.length>0}/></section>}
<footer>pantrack. <span>Prepared with care. Ordered with confidence.</span><a href="/auth/signout" target="_top">Sign out</a></footer></main></div></div>
<nav className="bottom-tab-bar" aria-label="Main sections">{[{value:'home',label:'Home',icon:Home},{value:'order',label:'Order',icon:ShoppingBag},{value:'inventory',label:'Stock',icon:Package},...(wasteEnabled?[{value:'waste',label:'Waste',icon:Trash2}]:[{value:'sales',label:'Sales',icon:Receipt}])].map(({value,label,icon:Icon})=><button type="button" key={value} aria-label={value==='home'&&alertCount?`${label}, ${alertCount} alert${alertCount===1?'':'s'}`:undefined} aria-current={tab===value?'page':undefined} onClick={()=>{setTab(value);if(value==='inventory')setInventorySection('stock');}}><Icon size={20}/>{value==='home'&&alertCount>0&&<span className="tab-alert-count" aria-hidden="true">{alertCount}</span>}<span>{label}</span></button>)}<button type="button" aria-expanded={navigationOpen} onClick={()=>setNavigationOpen(true)}><MoreHorizontal size={20}/><span>More</span></button></nav>
<AlertDialog open={!!removing} onOpenChange={open=>!open&&!busy&&setRemoving(null)}><AlertDialogContent><AlertDialogTitle>Remove prepared order?</AlertDialogTitle><AlertDialogDescription>Order {removing?.id.slice(0,8).toUpperCase()} will be removed from {companyName}’s history. This cannot be undone. Nothing has been sent to a supplier.</AlertDialogDescription>{error&&<p className="error" role="alert">{error}</p>}<AlertDialogFooter><AlertDialogCancel disabled={busy}>Keep order</AlertDialogCancel><Button variant="destructive" disabled={busy} onClick={removeOrder}>{busy?'Removing…':'Remove order'}</Button></AlertDialogFooter></AlertDialogContent></AlertDialog>
<Dialog open={review} onOpenChange={v=>!busy&&setReview(v)}><DialogContent className="order-dialog"><DialogTitle>Review your order</DialogTitle><DialogDescription>Check quantities and pack sizes. Saving prepares an order; it does not send it or charge you.</DialogDescription>{summary(items)}<div className="between total"><span>Estimated subtotal</span><strong>{money(total)}</strong></div><p className="muted">Tax, delivery, stock, and supplier cutoffs are unverified. Sample minimums are guidance only.</p>{error&&<p className="error" role="alert">{error}</p>}<Button disabled={busy||!items.length} onClick={prepare}>{busy?'Saving…':'Save prepared order'}</Button></DialogContent></Dialog>
<Dialog open={!!detail} onOpenChange={v=>!v&&setDetail(null)}><DialogContent className="order-dialog"><DialogTitle>Order {detail?.id.slice(0,8).toUpperCase()}</DialogTitle><DialogDescription>Prepared — not sent. Download one file per supplier for review and manual ordering.</DialogDescription>{detail&&summary(detail.items)}{detail&&[...new Set(detail.items.map(p=>p.supplier))].map(s=><Button variant="outline" key={s} onClick={()=>download(detail,s)}><Download size={16}/>Export {s}</Button>)}</DialogContent></Dialog>
<Dialog open={!!editing} onOpenChange={v=>{if(!busy&&!v){setEditing(null);setAdding(false);}}}><DialogContent className="order-dialog"><DialogTitle>{adding?'Add product':editing?.id.startsWith('sample-')?'Edit sample product':'Product details'}</DialogTitle><DialogDescription>{adding&&inventoryMode==='exact'?'Step 1 of 2: what it is and how you buy it.':'How you buy it. Prices are estimates.'}</DialogDescription>{editing&&<ProductForm key={editing.id} initial={editing} adding={adding} submitLabel={adding&&inventoryMode==='exact'?'Next: how much you have':'Save product'} supplierNames={supplierNames} categories={products.filter(p=>!p.sample).map(p=>p.category)} busy={busy} error={error} onSubmit={saveProduct}/>}</DialogContent></Dialog>
</div>;
}
