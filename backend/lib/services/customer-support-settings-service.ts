import {eq} from "drizzle-orm";
import {getDb} from "@/db";
import {customerSupportSettings,operationsAuditLogs} from "@/db/schema";
import {GroupLinkError,normalizeGroupLinks,storedGroupLinks,type SupportGroupLink} from "@/lib/services/support-group-links";
import {clampZaloMinutes,DEFAULT_ZALO_MINUTES,DEFAULT_ZALO_PHONE,normalizeZaloPhone} from "@/lib/services/support-chat-rules";

export const DEFAULT_CUSTOMER_SUPPORT_SETTINGS={
  scope:"default",
  basicAssistantEnabled:true,
  paidHumanEnabled:true,
  paidHumanFee:50000,
  paidHumanCurrency:"VND",
  emergencyPriority:true,
  zaloQrUrl:"/support-qr/zalo.png",
  wechatQrUrl:"/support-qr/wechat.png",
  zaloChatUrl:"zalo://",
  wechatChatUrl:"weixin://",
  chatEnabled:true,
  zaloFallbackEnabled:true,
  zaloFallbackPhone:DEFAULT_ZALO_PHONE,
  zaloFallbackMinutes:DEFAULT_ZALO_MINUTES,
  groupLinks:[] as Array<Record<string,unknown>>,
};

export class SupportSettingsError extends Error{
 /** For group link errors: which link (0-based) the admin has to fix. */
 constructor(code:string,public readonly index:number|null=null){super(code)}
}

const publicUrl=(value:unknown,fallback:string)=>{
 const url=String(value??"").trim();
 return /^(https?:\/\/|\/|zalo:\/\/|weixin:\/\/)/i.test(url)?url.slice(0,2000):fallback;
};

function zaloPhone(value:unknown,current:string){
 if(value===undefined)return current;
 const phone=normalizeZaloPhone(value);
 if(!phone)throw new SupportSettingsError("ZALO_PHONE_INVALID");
 return phone;
}

export class CustomerSupportSettingsService{
 async get(){
   const row=(await getDb().select().from(customerSupportSettings).where(eq(customerSupportSettings.scope,"default")).limit(1))[0];
   return row||DEFAULT_CUSTOMER_SUPPORT_SETTINGS;
 }
 /**
  * Saves the form. Group links are not part of it: a client that saves the whole row (the older support
  * settings panel, which only sees the enabled links publicly) must not drop them. Pass `groupLinks`
  * (already normalized) to replace them; omit it to keep the stored list.
  */
 async update(input:any,userId?:string,groupLinks?:SupportGroupLink[]){
   const db=getDb();const existing=(await db.select().from(customerSupportSettings).where(eq(customerSupportSettings.scope,"default")).limit(1))[0];
   const current=existing||DEFAULT_CUSTOMER_SUPPORT_SETTINGS;
   const values={
     scope:"default",
     basicAssistantEnabled:input?.basicAssistantEnabled!==false,
     paidHumanEnabled:input?.paidHumanEnabled!==false,
     paidHumanFee:Math.max(0,Math.min(10_000_000,Math.round(Number(input?.paidHumanFee||0)))),
     paidHumanCurrency:String(input?.paidHumanCurrency||"VND").toUpperCase().slice(0,8),
     emergencyPriority:input?.emergencyPriority!==false,
     zaloQrUrl:publicUrl(input?.zaloQrUrl,current.zaloQrUrl||DEFAULT_CUSTOMER_SUPPORT_SETTINGS.zaloQrUrl),
     wechatQrUrl:publicUrl(input?.wechatQrUrl,current.wechatQrUrl||DEFAULT_CUSTOMER_SUPPORT_SETTINGS.wechatQrUrl),
     zaloChatUrl:publicUrl(input?.zaloChatUrl,current.zaloChatUrl||DEFAULT_CUSTOMER_SUPPORT_SETTINGS.zaloChatUrl),
     wechatChatUrl:publicUrl(input?.wechatChatUrl,current.wechatChatUrl||DEFAULT_CUSTOMER_SUPPORT_SETTINGS.wechatChatUrl),
     // Support chat fields keep their stored value when a client that does not know them saves the form.
     chatEnabled:input?.chatEnabled===undefined?current.chatEnabled:input.chatEnabled!==false,
     zaloFallbackEnabled:input?.zaloFallbackEnabled===undefined?current.zaloFallbackEnabled:input.zaloFallbackEnabled!==false,
     zaloFallbackPhone:zaloPhone(input?.zaloFallbackPhone,current.zaloFallbackPhone),
     zaloFallbackMinutes:input?.zaloFallbackMinutes===undefined?current.zaloFallbackMinutes:clampZaloMinutes(input.zaloFallbackMinutes,current.zaloFallbackMinutes),
     groupLinks:groupLinks??storedGroupLinks(current.groupLinks),
     updatedByUserId:userId||null,
     updatedAt:new Date(),
   };
   if(existing){const[row]=await db.update(customerSupportSettings).set(values).where(eq(customerSupportSettings.id,existing.id)).returning();return row}
   const[row]=await db.insert(customerSupportSettings).values(values).returning();return row;
 }
 /**
  * Support chat settings from web admin (Hỗ trợ → Cấu hình hỗ trợ): chat on/off, the Zalo fallback and the
  * "Tham gia nhóm hỗ trợ" links. Fields left out keep their value. Everything is validated before anything is
  * written; each save that changes something leaves an operations audit log entry (area support_chat_settings).
  */
 async updateChatSettings(input:Record<string,unknown>,userId:string){
   let groupLinks:SupportGroupLink[]|undefined;
   try{groupLinks=input.groupLinks===undefined?undefined:normalizeGroupLinks(input.groupLinks)}
   catch(error){if(error instanceof GroupLinkError)throw new SupportSettingsError(error.code,error.index);throw error}
   const current=await this.get();
   const before=chatState(current);
   const {chatEnabled,zaloFallbackEnabled,zaloFallbackPhone,zaloFallbackMinutes}=input;
   const row=await this.update({...current,chatEnabled,zaloFallbackEnabled,zaloFallbackPhone,zaloFallbackMinutes},userId,groupLinks);
   const after=chatState(row);
   const changed=(Object.keys(after) as Array<keyof typeof after>).filter((key)=>JSON.stringify(before[key])!==JSON.stringify(after[key]));
   if(changed.length){
     await getDb().insert(operationsAuditLogs).values({
       actorUserId:userId,area:"support_chat_settings",action:changed.includes("groupLinks")?"update_group_links":"update",
       targetType:"customer_support_settings",targetId:row.id,
       beforeState:pick(before,changed),afterState:pick(after,changed),metadata:{changed},
     });
   }
   return row;
 }
}

type SettingsRow=Awaited<ReturnType<CustomerSupportSettingsService["get"]>>;
function chatState(row:SettingsRow){
 return {chatEnabled:row.chatEnabled,zaloFallbackEnabled:row.zaloFallbackEnabled,zaloFallbackPhone:row.zaloFallbackPhone,zaloFallbackMinutes:row.zaloFallbackMinutes,groupLinks:storedGroupLinks(row.groupLinks)};
}
function pick<T extends Record<string,unknown>>(state:T,keys:Array<keyof T>){return Object.fromEntries(keys.map((key)=>[key,state[key]]))}
export const customerSupportSettingsService=new CustomerSupportSettingsService();
