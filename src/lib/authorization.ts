import {getChatGPTUser} from '@/lib/chatgpt-auth';
import {companyAccess} from '@/lib/company-access';
import {audit,csrf} from '@/lib/auth';
import {SessionUnavailableError,sessionUnavailableResponse} from '@/lib/auth-availability';
import {z} from 'zod';
import {entryKind,recordEntryName,STAFF_NAME_HEADER} from '@/lib/staff-names';
export type Role='owner'|'manager'|'employee';
export type Permission='read'|'operate'|'integrations'|'members'|'finance'|'spending'|'pause'|'recordWaste'|'countDeliveries'|'reportRunOut'|'countStock';
export function permitted(role:string,permission:Permission){
  return role==='owner'||role==='manager'&&['read','operate','pause','recordWaste','countDeliveries','reportRunOut','countStock'].includes(permission)||role==='employee'&&['read','recordWaste','countDeliveries','reportRunOut','countStock'].includes(permission);
}
export type Family='companies'|'workspace'|'inventory'|'sales'|'register'|'clover'|'clover-not-tracked'|'payments'|'automation'|'members'|'waste'|'waste-shortcuts'|'waste-photo'|'purchasing'|'spending-limits'|'devices'|'replenishment'|'staff-names'|'deliveries'|'run-out'|'count-review'|'waste-totals'|'menu-prices'|'stock-alerts'|'stock-summary'|'expiry-reminders'|'invoices'|'invoice-reading';
export function routePermission(family:Family,method:string,action?:string,movement?:unknown):Permission{
  // Spending limits and over-limit approvals are the owner's (decision 0013).
  if(family==='spending-limits')return 'spending';
  if(family==='stock-summary')return 'members';
  // Reorder suggestions carry price estimates and are a manager's tool: never Staff (decision 0013).
  if(family==='replenishment')return 'operate';
  // Staff count stock (decision 0013, step S5): a count, or packs plus loose units counted; nothing else.
  if(family==='inventory'&&method!=='GET'&&(action==='countExact'||action==='packageStockExact'&&movement==='count'))return 'countStock';
  // Staff names: everyone reads the list; managers and the owner edit it; the owner switches names off.
  if(family==='staff-names')return method==='GET'?'read':action==='setEnabled'?'members':'operate';
  // Devices: the owner lists and disconnects them and changes PINs; any device unlocks,
  // locks, reports use and signs itself out.
  // Setting up a device and the first PINs check the owner account and a fresh password
  // themselves, since a password sign-in is Staff in a café that has PINs.
  if(family==='devices')return ['leave','unlock','lock','active','register','setPins','requestOwnerPinReset','resetOwnerPin'].includes(action||'')?'read':'members';
  if(family==='purchasing')return ['approve_over_cap','hold_note'].includes(action||'')?'spending':'operate';
  // Staff count deliveries; only owners and managers approve, send a count back or close the order.
  if(family==='deliveries')return ['approve','recount','close'].includes(action||'')?'operate':'countDeliveries';
  if(family==='waste')return 'recordWaste';
  // Anyone can report that something ran out (decision 0011); only owners and managers resolve reports.
  // Reviewing and undoing counts is a manager's (decision 0013, step S5b), reading included.
  if(family==='count-review')return 'operate';
  // What waste cost is a manager's figure (costs, C2), so reading the totals is too.
  if(family==='waste-totals')return 'operate';
  // Selling prices are a manager's figure too (costs, C3): reading and setting them.
  if(family==='menu-prices')return 'operate';
  // Stock alerts are for managers and the owner (decision 0015); Staff on the tablet don't see them.
  if(family==='stock-alerts')return 'operate';
  // Expiry reminders are for every level (decision 0016): Staff see them on the tablet; no prices.
  if(family==='expiry-reminders')return 'read';
  // Supplier invoices (decision 0017): every level adds and views them; removing one, saving its
  // lines, reading and confirming are a manager's and the owner's.
  if(family==='invoices')return method==='GET'||action==='add'?'read':'operate';
  if(family==='run-out')return ['confirm','dismiss'].includes(action||'')?'operate':'reportRunOut';
  // Only the owner turns paid photo suggestions on or off and sees their spending.
  if(family==='waste-photo')return 'integrations';
  // R4e: only the owner sees what reading invoices cost (decision 0017, 5).
  if(family==='invoice-reading')return 'integrations';
  if(family==='waste-shortcuts')return 'operate';
  if(family==='members'||family==='companies')return 'members';
  if(family==='payments')return 'finance';
  // Owners and managers mark Clover items Not tracked (decision 0012); the rest of Clover is the owner's.
  if(family==='clover-not-tracked')return 'operate';
  if(family==='clover'||family==='register'&&method!=='GET')return 'integrations';
  if(family==='automation')return method==='GET'||['run','approve','reconcile','dismiss','received'].includes(action||'')?'operate':action==='pause'?'pause':'integrations';
  return method==='GET'?'read':'operate';
}
export function withCompanyRoute(family:Family,handler:(req:Request)=>Promise<Response>){
  return async(req:Request):Promise<Response>=>{
    let dispatched=false;
    try{
      const user=await getChatGPTUser();
      if(!user)return Response.json({error:'Your session has expired. Please sign in.'},{status:401});
      const mutation=req.method!=='GET';
      if(mutation&&!csrf(req))return Response.json({error:'Invalid request origin or content type.'},{status:403});
      const body=mutation?z.object({companyId:z.string().optional(),id:z.string().optional(),action:z.string().optional()}).passthrough().parse(await req.clone().json()):null;
      const companyId=mutation?(family==='companies'?body?.id:body?.companyId):new URL(req.url).searchParams.get('companyId');
      let role:string|null=null;
      if(!(family==='companies'&&(!mutation||body?.action==='create'))){
        const member=await companyAccess(user,companyId);
        if(!member||!permitted(member.role,routePermission(family,req.method,body?.action,body?.movement)))return Response.json({error:'You do not have permission for this company action.'},{status:403});
        role=member.role;
      }
      const logged=mutation&&['companies','inventory','register','clover','clover-not-tracked','payments','automation','waste','waste-shortcuts','waste-photo','run-out','count-review','menu-prices','invoices'].includes(family);
      const target=(family==='waste'||family==='waste-shortcuts')&&typeof body?.operationId==='string'
        ?body.operationId.slice(0,80):typeof body?.action==='string'?body.action.slice(0,80):'';
      if(logged)await audit(typeof companyId==='string'?companyId:null,user.userId,family+'.attempt',target).run();
      dispatched=true;
      const response=await handler(req);
      // Waste entries, run-out reports and delivery counts keep the device, level and any tapped name.
      const kind=mutation&&response.ok&&role&&typeof companyId==='string'&&typeof body?.operationId==='string'?entryKind(new URL(req.url).pathname,body?.action,body?.movement):null;
      if(kind)
        try{await recordEntryName({companyId:companyId as string,operationId:body!.operationId as string,kind,tapped:req.headers.get(STAFF_NAME_HEADER),deviceId:user.deviceId,level:role==='employee'?'staff':role as 'manager'|'owner'});}
        catch{console.error('The name for this entry could not be recorded.');}
      if(logged){
        try{await audit(typeof companyId==='string'?companyId:null,user.userId,family+(response.ok?'.succeeded':'.failed'),target).run();}
        catch{console.error('Company route outcome audit could not be recorded.');}
      }
      response.headers.set('Cache-Control','private, no-store');
      return response;
    }catch(error){
      if(error instanceof SessionUnavailableError)return sessionUnavailableResponse();
      const invalid=error instanceof z.ZodError||error instanceof SyntaxError;
      if(!invalid&&dispatched&&(family==='waste'||family==='waste-shortcuts'))return Response.json({error:'The save outcome is uncertain. Retry the same entry.',uncertain:true},{status:503});
      return Response.json({error:'Request could not be completed. Please retry.'},{status:invalid?400:503});
    }
  };
}
