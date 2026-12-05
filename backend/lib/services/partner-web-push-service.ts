import webpush from "web-push";
import { eq } from "drizzle-orm";
import { after } from "next/server";
import { getDb } from "@/db";
import { partnerMobilePushDevices, partnerPushSubscriptions } from "@/db/schema";
import { sendExpoPush } from "@/lib/services/expo-push";
import { PARTNER_PUSH_MINIAPP_ID, partnerMobilePushTargets, partnerPushData, partnerPushStore, storeAlertTitle } from "@/lib/services/partner-mobile-push-targets";
import { partnerOrderKind } from "@/lib/services/partner-order-presentation";
import { DEFAULT_PARTNER_PUSH_LANGUAGE, newOrderPushTitle, paidOrderPushTitle, paymentReportedPushTitle, titlesByLanguage, type PartnerPushLanguage } from "@/lib/services/partner-push-copy";

export type PartnerNewOrder = { id: string; requestCode: string; customerName: string; moduleCode?: string | null };

const publicKey=process.env.ZHAOXI_WEB_PUSH_PUBLIC_KEY;
const privateKey=process.env.ZHAOXI_WEB_PUSH_PRIVATE_KEY;
const enabled=Boolean(publicKey&&privateKey);
if(enabled)webpush.setVapidDetails("mailto:admin@zhaoxi.vn",publicKey!,privateKey!);
async function sendMobilePush(organizationId:string,message:{title:(language:PartnerPushLanguage)=>string;body:string;orderId:string;kind:"new_order"|"payment_reported";moduleCode?:string|null}){
  // Active members only, one per token and per physical device (see partner-mobile-push-targets.ts).
  const [uniqueActive,store]=await Promise.all([partnerMobilePushTargets(organizationId),partnerPushStore(organizationId)]);
  if(!uniqueActive.length)return {sent:0,enabled:true};
  // Owners of several stores get every store's alerts: the title names the store, `data` carries its id.
  // Written once per language the store's devices show; every device still goes out in the same Expo batch,
  // where each message carries its own title.
  const titles=titlesByLanguage(uniqueActive.map(device=>device.language),language=>storeAlertTitle(store.name,message.title(language)));
  // One request per Expo project: the Partner app and the ZhaoXi host have different ones (see expo-push.ts).
  const receipts=await sendExpoPush(uniqueActive.map(device=>({
    to:device.token,title:titles.get(device.language),body:message.body,
    sound:"order_alert.wav",priority:"high",channelId:"new-orders",
    data:partnerPushData(store,{orderId:message.orderId,kind:message.kind,moduleCode:message.moduleCode||null,screen:"orders"}),
    categoryId:"ORDER_ACTIONS",mutableContent:true,
  })));
  await Promise.all(receipts.map(async(receipt,index)=>{
    if(receipt?.details?.error==="DeviceNotRegistered"&&uniqueActive[index]){
      await getDb().update(partnerMobilePushDevices).set({enabled:false,updatedAt:new Date()}).where(eq(partnerMobilePushDevices.id,uniqueActive[index].id));
    }
  }));
  return {sent:receipts.filter(x=>x.status==="ok").length,enabled:true};
}
export const partnerWebPushService={
  publicKey:()=>publicKey||null,
  async sendNewOrder(organizationId:string,order:PartnerNewOrder){
    const kind=partnerOrderKind(order.moduleCode);
    // Partner web keeps its Vietnamese title: web push subscriptions carry no language.
    const title=newOrderPushTitle(kind,DEFAULT_PARTNER_PUSH_LANGUAGE);
    const mobile=sendMobilePush(organizationId,{title:language=>newOrderPushTitle(kind,language),body:`${order.requestCode} · ${order.customerName}`,orderId:order.id,kind:"new_order",moduleCode:order.moduleCode});
    if(!enabled)return mobile;
    const subscriptions=await getDb().select().from(partnerPushSubscriptions).where(eq(partnerPushSubscriptions.organizationId,organizationId));
    let sent=0;
    await Promise.all(subscriptions.map(async subscription=>{try{await webpush.sendNotification({endpoint:subscription.endpoint,keys:{p256dh:subscription.p256dh,auth:subscription.auth}},JSON.stringify({title,body:`${order.requestCode} · ${order.customerName}`,url:"/orders",tag:`zhaoxi-order-${order.id}`}));sent++;}catch(error){const code=Number((error as {statusCode?:number})?.statusCode||0);if(code===404||code===410)await getDb().delete(partnerPushSubscriptions).where(eq(partnerPushSubscriptions.id,subscription.id));}}));
    const native=await mobile;return {sent:sent+native.sent,enabled:true};
  },
  /** Alerts the store owner about a new order of any module, after the HTTP response when inside a request. */
  notifyNewOrderAfterResponse(organizationId:string,order:PartnerNewOrder){
    const run=()=>this.sendNewOrder(organizationId,order).catch(error=>console.error("partner new-order push failed",error));
    try{after(run)}catch{void run()}
  },
  /** A PayOS QR order whose payment just arrived: for the store this is the new order. */
  async sendPaidOrder(organizationId:string,order:{id:string;requestCode:string;customerName:string;amount:string;currency:string;moduleCode?:string|null}){
    const body=`${order.customerName} · ${Number(order.amount).toLocaleString("vi-VN")} ${order.currency} · ${order.requestCode}`;
    const mobile=sendMobilePush(organizationId,{title:paidOrderPushTitle,body,orderId:order.id,kind:"new_order",moduleCode:order.moduleCode});
    if(!enabled)return mobile;
    const subscriptions=await getDb().select().from(partnerPushSubscriptions).where(eq(partnerPushSubscriptions.organizationId,organizationId));
    let sent=0;
    await Promise.all(subscriptions.map(async subscription=>{try{await webpush.sendNotification({endpoint:subscription.endpoint,keys:{p256dh:subscription.p256dh,auth:subscription.auth}},JSON.stringify({title:paidOrderPushTitle(DEFAULT_PARTNER_PUSH_LANGUAGE),body,url:"/orders",tag:`zhaoxi-order-${order.id}`,requireInteraction:true,renotify:true}));sent++;}catch(error){const code=Number((error as {statusCode?:number})?.statusCode||0);if(code===404||code===410)await getDb().delete(partnerPushSubscriptions).where(eq(partnerPushSubscriptions.id,subscription.id));}}));
    const native=await mobile;return {sent:sent+native.sent,enabled:true};
  },
  notifyPaidOrderAfterResponse(organizationId:string,order:{id:string;requestCode:string;customerName:string;amount:string;currency:string;moduleCode?:string|null}){
    const run=()=>this.sendPaidOrder(organizationId,order).catch(error=>console.error("partner paid-order push failed",error));
    try{after(run)}catch{void run()}
  },
  async sendPaymentReported(organizationId:string,order:{id:string;requestCode:string;customerName:string;amount:string;currency:string}){
    const mobile=sendMobilePush(organizationId,{title:paymentReportedPushTitle,body:`${order.customerName} · ${Number(order.amount).toLocaleString("vi-VN")} ${order.currency} · ${order.requestCode}`,orderId:order.id,kind:"payment_reported"});
    if(!enabled)return mobile;
    const subscriptions=await getDb().select().from(partnerPushSubscriptions).where(eq(partnerPushSubscriptions.organizationId,organizationId));
    let sent=0;
    await Promise.all(subscriptions.map(async subscription=>{try{await webpush.sendNotification({endpoint:subscription.endpoint,keys:{p256dh:subscription.p256dh,auth:subscription.auth}},JSON.stringify({title:"💳 Khách đã báo chuyển khoản",body:`${order.customerName} · ${Number(order.amount).toLocaleString("vi-VN")} ${order.currency} · ${order.requestCode}. Kiểm tra tiền vào rồi nhận đơn.`,url:"/orders",tag:`zhaoxi-payment-${order.id}`,requireInteraction:true,renotify:true}));sent++;}catch(error){const code=Number((error as {statusCode?:number})?.statusCode||0);if(code===404||code===410)await getDb().delete(partnerPushSubscriptions).where(eq(partnerPushSubscriptions.id,subscription.id));}}));
    const native=await mobile;return {sent:sent+native.sent,enabled:true};
  },
  /**
   * A notice about the store itself (not an order), e.g. the platform fee: every member device of the store
   * in its own language (Expo, `screen: "platform-fee"`), plus the store's web push subscriptions in Vietnamese.
   */
  async sendStoreNotice(organizationId:string,notice:{kind:string;title:(language:PartnerPushLanguage)=>string;body:(language:PartnerPushLanguage)=>string;tag:string;url?:string}){
    const [targets,store]=await Promise.all([partnerMobilePushTargets(organizationId),partnerPushStore(organizationId)]);
    let sent=0;
    if(targets.length){
      const receipts=await sendExpoPush(targets.map(device=>({
        to:device.token,title:storeAlertTitle(store.name,notice.title(device.language)),body:notice.body(device.language),priority:"high",
        data:{kind:notice.kind,screen:"platform-fee",orderId:"",miniappId:PARTNER_PUSH_MINIAPP_ID,organizationId:store.id,organizationName:store.name||null},
      })));
      sent+=receipts.filter(x=>x.status==="ok").length;
      await Promise.all(receipts.map(async(receipt,index)=>{if(receipt?.details?.error==="DeviceNotRegistered"&&targets[index])await getDb().update(partnerMobilePushDevices).set({enabled:false,updatedAt:new Date()}).where(eq(partnerMobilePushDevices.id,targets[index].id));}));
    }
    if(!enabled)return {sent,enabled:true};
    const subscriptions=await getDb().select().from(partnerPushSubscriptions).where(eq(partnerPushSubscriptions.organizationId,organizationId));
    await Promise.all(subscriptions.map(async subscription=>{try{await webpush.sendNotification({endpoint:subscription.endpoint,keys:{p256dh:subscription.p256dh,auth:subscription.auth}},JSON.stringify({title:storeAlertTitle(store.name,notice.title(DEFAULT_PARTNER_PUSH_LANGUAGE)),body:notice.body(DEFAULT_PARTNER_PUSH_LANGUAGE),url:notice.url||"/",tag:notice.tag,requireInteraction:true}));sent++;}catch(error){const code=Number((error as {statusCode?:number})?.statusCode||0);if(code===404||code===410)await getDb().delete(partnerPushSubscriptions).where(eq(partnerPushSubscriptions.id,subscription.id));}}));
    return {sent,enabled:true};
  },
};
