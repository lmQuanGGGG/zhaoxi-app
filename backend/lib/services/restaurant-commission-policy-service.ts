import {and,desc,eq,gt,isNull,or} from "drizzle-orm";
import {getDb} from "@/db";
import {operationsAuditLogs,restaurantCommissionPolicies} from "@/db/schema";

// Platform commission ("phí nền tảng") for every store, whatever its module: one global rate and an
// optional rate per store. A change never rewrites history: the version in force is closed at the
// moment of the change and a new version starts then, so months already computed (or paid) keep the
// rate they had. Orders use the version in force when they completed.

export type CommissionPolicyInput={organizationId?:string|null;mode?:"percentage"|"fixed_per_order"|"hybrid";percentageBps?:number;fixedPerOrder?:number;enabled?:boolean;effectiveFrom?:string|null;effectiveTo?:string|null;note?:string};
type CommissionPolicyRow=typeof restaurantCommissionPolicies.$inferSelect;
export type ResolvedCommissionPolicy={id:string|null;source:"organization"|"global"|"default";mode:string;percentageBps:number;fixedPerOrder:number;enabled:boolean;note:string};

/** Platform rate when no global policy was ever saved: 25% of the store revenue. */
export const DEFAULT_PLATFORM_COMMISSION_BPS=2500;
const DEFAULT_POLICY:ResolvedCommissionPolicy={id:null,source:"default",mode:"percentage",percentageBps:DEFAULT_PLATFORM_COMMISSION_BPS,fixedPerOrder:0,enabled:true,note:"Default platform fee 25%"};

const inEffect=(x:CommissionPolicyRow,at:Date)=>(!x.effectiveFrom||new Date(x.effectiveFrom)<=at)&&(!x.effectiveTo||new Date(x.effectiveTo)>at);
const newestFirst=(a:CommissionPolicyRow,b:CommissionPolicyRow)=>new Date(b.createdAt).getTime()-new Date(a.createdAt).getTime();
const resolved=(row:CommissionPolicyRow,source:"organization"|"global"):ResolvedCommissionPolicy=>({id:row.id,source,mode:row.mode,percentageBps:row.percentageBps,fixedPerOrder:row.fixedPerOrder,enabled:row.enabled,note:row.note||""});

/**
 * The policy in force for a store at an instant:
 * 1. its own version in force, if enabled ("mức riêng");
 * 2. else the global version in force, enabled or not (a disabled global policy means no fee);
 * 3. else, when no global policy was ever saved, the 25% default.
 */
export function pickCommissionPolicy(rows:readonly CommissionPolicyRow[],organizationId:string,at:Date):ResolvedCommissionPolicy{
  const sorted=[...rows].sort(newestFirst);
  const own=organizationId?sorted.find(x=>x.organizationId===organizationId&&x.enabled&&inEffect(x,at)):undefined;
  if(own)return resolved(own,"organization");
  const global=sorted.find(x=>x.scope==="global"&&!x.organizationId&&inEffect(x,at));
  if(global)return resolved(global,"global");
  return DEFAULT_POLICY;
}
/** percentage of the store revenue + a fixed fee per order, by the policy mode; 0 when disabled. */
export function calculateCommission(policy:ResolvedCommissionPolicy|null|undefined,foodRevenue:number,orderCount:number){
  if(!policy?.enabled)return 0;
  const percentage=policy.mode==="percentage"||policy.mode==="hybrid"?Math.round(Math.max(0,foodRevenue)*policy.percentageBps/10000):0;
  const fixed=policy.mode==="fixed_per_order"||policy.mode==="hybrid"?Math.max(0,orderCount)*policy.fixedPerOrder:0;
  return Math.max(0,percentage+fixed);
}
const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,Math.round(Number(v)||0)));

export class RestaurantCommissionPolicyService{
 /** Versions in force now or scheduled (what the admin edits); closed versions are history. */
 async list(){
  const now=new Date();
  return getDb().select().from(restaurantCommissionPolicies).where(or(isNull(restaurantCommissionPolicies.effectiveTo),gt(restaurantCommissionPolicies.effectiveTo,now))).orderBy(desc(restaurantCommissionPolicies.createdAt)).limit(500);
 }
 /** Every version, closed ones included: to compute what was in force at any past instant. */
 async history(){return getDb().select().from(restaurantCommissionPolicies)}
 async save(adminUserId:string,input:CommissionPolicyInput){
  const db=getDb(),organizationId=input.organizationId||null,scope=organizationId?"organization":"global",mode=["percentage","fixed_per_order","hybrid"].includes(String(input.mode))?input.mode!:"percentage";
  const percentageBps=clamp(Number(input.percentageBps),0,10000),fixedPerOrder=clamp(Number(input.fixedPerOrder),0,10_000_000);
  const requestedFrom=input.effectiveFrom?new Date(input.effectiveFrom):null,effectiveTo=input.effectiveTo?new Date(input.effectiveTo):null;
  if(requestedFrom&&Number.isNaN(requestedFrom.getTime()))throw new Error("COMMISSION_EFFECTIVE_FROM_INVALID");
  if(effectiveTo&&Number.isNaN(effectiveTo.getTime()))throw new Error("COMMISSION_EFFECTIVE_TO_INVALID");
  const now=new Date();
  // Never back-date: a past start would change months already computed or paid.
  const start=requestedFrom&&requestedFrom>now?requestedFrom:now;
  if(effectiveTo&&effectiveTo<=start)throw new Error("COMMISSION_EFFECTIVE_RANGE_INVALID");
  const note=String(input.note||"").slice(0,500)||null,enabled=input.enabled===true;
  const sameScope=organizationId?eq(restaurantCommissionPolicies.organizationId,organizationId):and(eq(restaurantCommissionPolicies.scope,"global"),isNull(restaurantCommissionPolicies.organizationId));
  return db.transaction(async tx=>{
   const current=(await tx.select().from(restaurantCommissionPolicies).where(and(sameScope,or(isNull(restaurantCommissionPolicies.effectiveTo),gt(restaurantCommissionPolicies.effectiveTo,now)))).orderBy(desc(restaurantCommissionPolicies.createdAt)).for("update").limit(1))[0];
   const audit=(action:string,before:CommissionPolicyRow|null,after:CommissionPolicyRow)=>tx.insert(operationsAuditLogs).values({actorUserId:adminUserId,area:"restaurant_commission_policy",action,targetType:"restaurant_commission_policy",targetId:after.id,beforeState:before,afterState:after,metadata:{scope,organizationId}});
   const sameTerms=current&&current.mode===mode&&current.percentageBps===percentageBps&&current.fixedPerOrder===fixedPerOrder&&current.enabled===enabled&&String(current.effectiveTo?.getTime()??"")===String(effectiveTo?.getTime()??"");
   const notStarted=current?.effectiveFrom&&current.effectiveFrom>now;
   if(current&&(sameTerms||notStarted)){
    // Same rate (only the note changes) or a version that has not started yet: edit in place.
    const[row]=await tx.update(restaurantCommissionPolicies).set({mode,percentageBps,fixedPerOrder,enabled,note,effectiveFrom:notStarted?start:current.effectiveFrom,effectiveTo,updatedByUserId:adminUserId,updatedAt:now}).where(eq(restaurantCommissionPolicies.id,current.id)).returning();
    await audit("update",current,row);
    return row;
   }
   if(current){
    const[closed]=await tx.update(restaurantCommissionPolicies).set({effectiveTo:start,updatedByUserId:adminUserId,updatedAt:now}).where(eq(restaurantCommissionPolicies.id,current.id)).returning();
    await audit("close",current,closed);
   }
   const[row]=await tx.insert(restaurantCommissionPolicies).values({scope,organizationId,mode,percentageBps,fixedPerOrder,enabled,effectiveFrom:start,effectiveTo,note,updatedByUserId:adminUserId,updatedAt:now}).returning();
   await audit("create",null,row);
   return row;
  });
 }
 async resolve(organizationId:string,at=new Date()):Promise<ResolvedCommissionPolicy>{
  return pickCommissionPolicy(await this.history(),organizationId,at);
 }
 calculate(policy:ResolvedCommissionPolicy|null|undefined,foodRevenue:number,orderCount:number){
  return calculateCommission(policy,foodRevenue,orderCount);
 }
}
export const restaurantCommissionPolicyService=new RestaurantCommissionPolicyService();
