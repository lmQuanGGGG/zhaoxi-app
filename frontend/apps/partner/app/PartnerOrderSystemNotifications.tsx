"use client";
import { Art3D } from "@zhaoxi/ui";
import {useEffect,useState} from "react";
import {useRouter} from "next/navigation";
import {useZhaoXiSession} from "@zhaoxi/auth";
import {useZhaoXiLocale} from "@zhaoxi/i18n";
import {NEW_ORDER_POLL_EVENT,useNewOrderCount} from "./_lib/new-order-count";
type Order={id?:string;requestCode?:string;customerName?:string};
/** The tab's own words; ko-KR is ready for when the partner web offers Korean. */
const copy:Record<string,{tab:string;enable:string;open:string;pending:(count:number)=>string}>={
 "vi-VN":{tab:"Đơn mới",enable:"Bật thông báo đơn mới",open:"Mở danh sách đơn hàng",pending:n=>`${n} đơn mới chưa xem`},
 "en-US":{tab:"New orders",enable:"Enable new order alerts",open:"Open orders",pending:n=>`${n} new ${n===1?"order":"orders"} waiting`},
 "zh-CN":{tab:"新订单",enable:"开启新订单通知",open:"打开订单列表",pending:n=>`${n} 个新订单待查看`},
 "zh-TW":{tab:"新訂單",enable:"開啟新訂單通知",open:"打開訂單列表",pending:n=>`${n} 個新訂單待查看`},
 "ko-KR":{tab:"새 주문",enable:"새 주문 알림 켜기",open:"주문 목록 열기",pending:n=>`확인하지 않은 새 주문 ${n}건`},
};
const key=(value:string)=>Uint8Array.from(atob(value.replace(/-/g,"+").replace(/_/g,"/")+"===".slice((value.length+3)%4)),x=>x.charCodeAt(0));
/** A tap is a user gesture: let the order chime play from now on (browsers keep audio asleep until one). */
function wakeAudio(){try{const AudioCtx=window.AudioContext||(window as unknown as {webkitAudioContext:typeof AudioContext}).webkitAudioContext;if(AudioCtx){const c=new AudioCtx();c.resume().then(()=>c.close()).catch(()=>{})}}catch{}}

export default function PartnerOrderSystemNotifications(){
 const session=useZhaoXiSession();const{locale}=useZhaoXiLocale();const router=useRouter();const count=useNewOrderCount();
 const t=copy[locale]||copy["vi-VN"];
 const[permission,setPermission]=useState<NotificationPermission|"unsupported">("unsupported");const[registration,setRegistration]=useState<ServiceWorkerRegistration|null>(null);
 useEffect(()=>{if(!("serviceWorker" in navigator)||!("Notification" in window))return;setPermission(Notification.permission);void navigator.serviceWorker.register("/partner-order-sw.js",{scope:"/"}).then(setRegistration).catch(()=>{});},[]);
 useEffect(()=>{const onOrder=(event:Event)=>{const order=(event as CustomEvent<Order>).detail;if(registration&&permission==="granted")registration.active?.postMessage({type:"ZX_NEW_ORDER",order});};window.addEventListener("zhaoxi:new-order",onOrder);return()=>window.removeEventListener("zhaoxi:new-order",onOrder)},[permission,registration]);
 async function enable(){const next=await Notification.requestPermission();setPermission(next);if(next!=="granted"||!registration||!session?.organizationId)return;const config=await fetch("/api/partner-push/subscription",{cache:"no-store"}).then(r=>r.json());if(!config?.data?.publicKey)return;const subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key(config.data.publicKey)});await fetch("/api/partner-push/subscription",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({organizationId:session.organizationId,subscription})});}
 const needsEnable=permission==="default";
 // One tap: wake the chime, then turn system alerts on while they are still undecided; otherwise open the
 // waiting order (PartnerOrderAlerts polls now and shows it) or, with nothing waiting, the order list.
 function press(){wakeAudio();if(needsEnable){void enable();return}if(count>0){window.dispatchEvent(new Event(NEW_ORDER_POLL_EVENT));return}router.push("/")}
 const label=needsEnable?t.enable:count>0?t.pending(count):t.open;
 /* Bookmark tab docked on the right edge: three-line grip, vertical label, the app's 3D bell with the waiting count. */
 return <button type="button" onClick={press} className="zx-order-tab" data-pending={count>0?"true":undefined} aria-label={label} title={label}>
  <svg className="zx-order-tab__grip" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 7h12M6 12h12M6 17h12"/></svg>
  <span className="zx-order-tab__label" aria-hidden="true">{t.tab}</span>
  <span className="zx-order-tab__bell" aria-hidden="true"><Art3D kind="notifications" size={18}/>{count>0&&<i>{count>9?"9+":count}</i>}</span>
 </button>;
}
