import {eq} from "drizzle-orm";
import {getDb} from "@/db";
import {customerSupportSettings} from "@/db/schema";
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
} as const;

export class SupportSettingsError extends Error{}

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
 async update(input:any,userId?:string){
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
     updatedByUserId:userId||null,
     updatedAt:new Date(),
   };
   if(existing){const[row]=await db.update(customerSupportSettings).set(values).where(eq(customerSupportSettings.id,existing.id)).returning();return row}
   const[row]=await db.insert(customerSupportSettings).values(values).returning();return row;
 }
}
export const customerSupportSettingsService=new CustomerSupportSettingsService();
