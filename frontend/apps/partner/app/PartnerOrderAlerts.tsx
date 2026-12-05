"use client";
import { Art3D } from "@zhaoxi/ui";
import {useCallback,useEffect,useRef,useState} from "react";
import {useZhaoXiSession} from "@zhaoxi/auth";
import {useZhaoXiLocale} from "@zhaoxi/i18n";
import {useVisiblePolling} from "@zhaoxi/hooks";
import type{ServiceRequestRow}from"@zhaoxi/sdk";
import {IosPersonIcon,IosPhoneIcon} from "./IosIcons";
import {ServiceOrderFacts,newOrderLabel,orderKindOf,runServiceOrderAction} from "./PartnerServiceOrder";
import {NEW_ORDER_POLL_EVENT,setNewOrderCount} from "./_lib/new-order-count";
const copy={
 "zh-CN":{newOrder:"新订单",customer:"客户",customerPhone:"客户电话",address:"配送地址",total:"订单总额",accept:"接单",reject:"拒绝",eta:"预计完成时间",minutes:"分钟",confirm:"确认接单",cancel:"返回",auto:"倒计时结束后，餐品会标记为已准备，等待外部配送安排。",shipVia:"指定配送",customerSelfPay:"客户自付配送费",authExpired:"登录状态已过期，请重新登录后确认订单。",confirmFailed:"无法确认订单，请重试。",confirming:"正在确认…"},
 "zh-TW":{newOrder:"新訂單",customer:"客戶",customerPhone:"客戶電話",address:"配送地址",total:"訂單總額",accept:"接單",reject:"拒絕",eta:"預計完成時間",minutes:"分鐘",confirm:"確認接單",cancel:"返回",auto:"倒數結束後，餐點會標記為已準備，等待外部配送安排。",shipVia:"指定配送",customerSelfPay:"客戶自付運費",authExpired:"登入狀態已過期，請重新登入後確認訂單。",confirmFailed:"無法確認訂單，請再試一次。",confirming:"正在確認…"},
 "vi-VN":{newOrder:"Có đơn hàng mới",customer:"Khách hàng",customerPhone:"Số điện thoại khách",address:"Địa chỉ nhận hàng",total:"Tổng đơn",accept:"Nhận đơn",reject:"Từ chối",eta:"Thời gian dự kiến hoàn thành",minutes:"phút",confirm:"Xác nhận đơn giao",cancel:"Quay lại",auto:"Khi hết thời gian, món được đánh dấu đã sẵn sàng và chờ bố trí đơn vị giao hàng bên ngoài.",shipVia:"Giao qua",customerSelfPay:"Khách tự trả phí ship",authExpired:"Phiên đăng nhập đã hết. Hãy đăng nhập lại rồi xác nhận đơn.",confirmFailed:"Không thể xác nhận đơn. Vui lòng thử lại.",confirming:"Đang xác nhận…"},
 "en-US":{newOrder:"New order",customer:"Customer",customerPhone:"Customer phone",address:"Delivery address",total:"Order total",accept:"Accept",reject:"Reject",eta:"Estimated completion time",minutes:"minutes",confirm:"Confirm order",cancel:"Back",auto:"When the timer ends, the food is marked ready and awaits external delivery arrangement.",shipVia:"Deliver via",customerSelfPay:"Customer pays courier directly",authExpired:"Your sign-in has expired. Sign in again, then confirm the order.",confirmFailed:"Unable to confirm this order. Please try again.",confirming:"Confirming…"}
}as const;
const money=(v:unknown)=>Number(v||0).toLocaleString("vi-VN")+" VND";
function playLoudOrderChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === "suspended") {
      void ctx.resume();
    }
    const now = ctx.currentTime;
    const notes = [
      { freq: 659.25, time: 0.0, dur: 0.35, gain: 0.9 },
      { freq: 880.00, time: 0.16, dur: 0.45, gain: 0.95 },
      { freq: 1174.66, time: 0.34, dur: 0.55, gain: 1.0 },
      { freq: 1760.00, time: 0.52, dur: 0.9, gain: 1.0 },
      { freq: 1174.66, time: 0.88, dur: 0.5, gain: 0.95 },
      { freq: 1760.00, time: 1.06, dur: 1.1, gain: 1.0 },
    ];
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(n.freq, now + n.time);
      gain.gain.setValueAtTime(0.001, now + n.time);
      gain.gain.linearRampToValueAtTime(n.gain, now + n.time + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.time + n.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + n.time);
      osc.stop(now + n.time + n.dur + 0.05);

      const oscHarmonic = ctx.createOscillator();
      const gainHarmonic = ctx.createGain();
      oscHarmonic.type = "triangle";
      oscHarmonic.frequency.setValueAtTime(n.freq * 2, now + n.time);
      gainHarmonic.gain.setValueAtTime(0.001, now + n.time);
      gainHarmonic.gain.linearRampToValueAtTime(n.gain * 0.35, now + n.time + 0.015);
      gainHarmonic.gain.exponentialRampToValueAtTime(0.0001, now + n.time + n.dur * 0.7);
      oscHarmonic.connect(gainHarmonic);
      gainHarmonic.connect(ctx.destination);
      oscHarmonic.start(now + n.time);
      oscHarmonic.stop(now + n.time + n.dur + 0.05);
    }
  } catch (err) {
    console.warn("Unable to play order chime", err);
  }
}

export default function PartnerOrderAlerts(){const session=useZhaoXiSession();const{locale}=useZhaoXiLocale();const t=copy[locale];const orgId=session?.organizationId||"";const[order,setOrder]=useState<ServiceRequestRow|null>(null);const[step,setStep]=useState<"order"|"eta">("order");const[eta,setEta]=useState(15);const[confirming,setConfirming]=useState(false);const[notice,setNotice]=useState("");const seen=useRef(new Set<string>());const pendingIds=useRef<string[]>([]);
 const poll=useCallback(async()=>{if(!orgId)return;try{const r=await fetch(`/api/platform-requests?scope=operations&organizationId=${encodeURIComponent(orgId)}&locale=${locale}`,{cache:"no-store"});const p=await r.json().catch(()=>null);const pending=(Array.isArray(p?.data)?p.data:[]).filter((x:ServiceRequestRow)=>x.status==="assigned"&&(orderKindOf(x)!=="food_delivery"||x.details?.deliveryFulfillmentMode==="external_manual")&&(x.details?.paymentMethod!=="bank_transfer"||Boolean(x.details?.paymentCustomerReportedAt))&&!seen.current.has(x.id));pendingIds.current=pending.map((x:ServiceRequestRow)=>x.id);setNewOrderCount(pending.length);const next=pending[0];if(next&&!order){setOrder(next);window.dispatchEvent(new CustomEvent("zhaoxi:new-order",{detail:next}))}}catch{}},[orgId,locale,order]);
 useVisiblePolling(poll,{enabled:Boolean(orgId),intervalMs:15_000});
 // The right-edge order tab asks for a poll when pressed, so a waiting order opens at once.
 useEffect(()=>{const now=()=>void poll();window.addEventListener(NEW_ORDER_POLL_EVENT,now);return()=>window.removeEventListener(NEW_ORDER_POLL_EVENT,now)},[poll]);
 useEffect(()=>{const open=(event:Event)=>{const next=(event as CustomEvent<ServiceRequestRow>).detail;if(next){setOrder(next);setStep("eta")}};window.addEventListener("zhaoxi-open-order",open);return()=>window.removeEventListener("zhaoxi-open-order",open)},[]);
 useEffect(()=>{if(!order)return;playLoudOrderChime();const chimeTimer=setInterval(()=>playLoudOrderChime(),3200);return()=>clearInterval(chimeTimer)},[order]);
 useEffect(()=>{const unlock=()=>{try{const AudioCtx=window.AudioContext||(window as unknown as {webkitAudioContext:typeof AudioContext}).webkitAudioContext;if(AudioCtx){const c=new AudioCtx();c.resume().then(()=>c.close()).catch(()=>{})}}catch{}};window.addEventListener("click",unlock,{once:true});window.addEventListener("touchstart",unlock,{once:true});window.addEventListener("keydown",unlock,{once:true});return()=>{window.removeEventListener("click",unlock);window.removeEventListener("touchstart",unlock);window.removeEventListener("keydown",unlock)}},[]);
 function close(mark=true){if(order&&mark)seen.current.add(order.id);setNewOrderCount(pendingIds.current.filter(id=>!seen.current.has(id)).length);setOrder(null);setStep("order");setEta(15)}
 async function reject(){if(!order)return;if(orderKindOf(order)!=="food_delivery"){await runServiceOrderAction(order,"reject",orgId).catch(()=>undefined);window.dispatchEvent(new CustomEvent("zhaoxi:fulfillment-updated",{detail:{id:order.id,action:"reject"}}));close();return}await fetch(`/api/partner-fulfillment/${order.id}`,{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({action:"cancelled",note:"partner_cancelled_before_accept"})});close()}
 // Non-food orders have no preparation ETA: accepting is a single step on the module's own endpoint.
 async function acceptService(){
  if(!order||confirming)return;
  const pendingOrder=order;
  setConfirming(true);setNotice("");
  try{
   await runServiceOrderAction(pendingOrder,"accept",orgId);
   close();
   window.dispatchEvent(new CustomEvent("zhaoxi:fulfillment-updated",{detail:{id:pendingOrder.id,action:"accept"}}));
  }catch(error){
   const message=error instanceof Error?error.message:"";
   setNotice(/401|403|AUTH/.test(message)?t.authExpired:message||t.confirmFailed);
  }finally{setConfirming(false)}
 }
 async function confirm(){
  if(!order||confirming)return;
  const pendingOrder=order;
  const pendingEta=eta;
  setConfirming(true);
  setNotice("");
  // The order is accepted optimistically. Authentication is checked by this
  // one mutation request instead of waiting for a separate refresh request.
  close();
  try{
   const response=await fetch(`/api/partner-fulfillment/${pendingOrder.id}`,{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({action:"accept",estimatedMinutes:pendingEta,note:`partner_accept_eta:${pendingEta}`})});
   if(!response.ok){
    const payload=await response.json().catch(()=>null);
    seen.current.delete(pendingOrder.id);
    setOrder(pendingOrder);
    setStep("eta");
    setEta(pendingEta);
    setNotice(response.status===401||response.status===403?t.authExpired:String(payload?.error?.message||payload?.error?.code||t.confirmFailed));
    return;
   }
   try{new Audio("data:audio/wav;base64,UklGRjQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YRAAAACAqKCgoKCgoKCgoKCgoA==").play()}catch{}
   window.dispatchEvent(new CustomEvent("zhaoxi:fulfillment-updated",{detail:{id:pendingOrder.id,action:"accept",estimatedMinutes:pendingEta}}));
  }catch{
   seen.current.delete(pendingOrder.id);
   setOrder(pendingOrder);
   setStep("eta");
   setEta(pendingEta);
   setNotice(t.confirmFailed);
  }finally{setConfirming(false)}
 }
 if(!order)return null;const d=order.details||{};const kind=orderKindOf(order);const isService=kind!=="food_delivery";const bankTransferReported=d.paymentMethod==="bank_transfer"&&Boolean(d.paymentCustomerReportedAt);
 const displayPhone = (typeof d.recipientPhone === "string" && d.recipientPhone.trim()) ? d.recipientPhone.trim() : (order.customerPhone || "");
 const isFriend = Boolean(typeof d.recipientPhone === "string" && d.recipientPhone.trim() && d.recipientPhone.trim() !== order.customerPhone);
 return <div className="zx-order-modal-backdrop" role="dialog" aria-modal="true">
  <section className="zx-order-modal">
    {step==="order"?<>
      <div className="zx-order-bell" onClick={playLoudOrderChime} style={{cursor:"pointer"}} title="Bấm để thử chuông"><Art3D kind="notifications"/></div>
      <small>ZHAOXI PARTNER</small>
      <h2>{bankTransferReported?(locale==="vi-VN"?"Khách đã báo chuyển khoản":locale==="en-US"?"Customer reported a transfer":locale==="zh-TW"?"客戶已回報轉帳":"顾客已报告转账"):isService?newOrderLabel(kind,locale):t.newOrder}</h2>
      <strong className="zx-order-code">{order.requestCode}</strong>
      <h3>{order.serviceName||order.title}</h3>
      {bankTransferReported&&<p style={{margin:"0 0 10px",padding:"10px 12px",borderRadius:12,background:"#fff7ed",color:"#9a3412",fontWeight:800}}>{locale==="vi-VN"?"Khách báo đã chuyển khoản. Hãy kiểm tra tiền vào tài khoản rồi nhận đơn.":locale==="en-US"?"The customer reported a transfer. Check the incoming payment before accepting.":locale==="zh-TW"?"客戶已回報轉帳；請確認款項入帳後再接單。":"顾客已报告转账；请确认款项到账后再接单。"}</p>}
      <div style={{margin:"14px 0",padding:14,borderRadius:16,background:"#F0FDF4",border:"1.5px solid #86EFAC",textAlign:"left",display:"grid",gap:8}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:6}}>
          <span style={{display:"inline-flex",alignItems:"center",gap:6,color:"#166534",fontSize:13,fontWeight:700}}><IosPersonIcon size={15} color="#111827"/> {t.customer}: <b>{order.customerName}</b></span>
          <a href={`tel:${displayPhone}`} style={{display:"inline-flex",alignItems:"center",gap:6,background:"#07C160",color:"#FFFFFF",padding:"6px 14px",borderRadius:999,textDecoration:"none",fontSize:14,fontWeight:800,boxShadow:"0 3px 10px rgba(7,193,96,.25)"}}>
            <IosPhoneIcon size={13} color="#111827"/> {displayPhone || "Khách chưa có SĐT"}{isFriend ? " (Nhận hộ)" : ""}
          </a>
        </div>
        {order.addressText&&<div style={{fontSize:13,color:"#1F2937",lineHeight:1.4}}><Art3D kind="pin"/> <b>{t.address}:</b> {order.addressText}</div>}
        {Boolean(d.deliveryProvider)&&<div style={{display:"inline-flex",alignItems:"center",gap:6,padding:"4px 10px",borderRadius:999,background:d.deliveryProvider==="grab"?"#dcfce7":"#ccfbf1",color:d.deliveryProvider==="grab"?"#15803d":"#0f766e",fontWeight:850,fontSize:13,width:"fit-content"}}><img src={d.deliveryProvider==="grab"?"/couriers/grab.png":"/couriers/green-sm.png"} alt={d.deliveryProvider==="grab"?"Grab":"Green SM"} style={{height:15,width:"auto",objectFit:"contain",verticalAlign:"middle"}}/><span>{t.shipVia} {d.deliveryProvider==="grab"?"Grab":"Xanh SM"} ({t.customerSelfPay})</span></div>}
        {!isService&&d.totalAmount!=null&&<div style={{fontSize:14,fontWeight:800,color:"#078343",marginTop:2}}><Art3D kind="wallet"/> {t.total}: {money(d.totalAmount)}</div>}
        {isService&&<ServiceOrderFacts row={order} locale={locale}/>}
      </div>
      {isService&&notice&&<p role="alert" style={{margin:"0 0 10px",padding:"9px 11px",borderRadius:10,background:"#fff1f2",color:"#b42318",fontSize:13,fontWeight:700}}>{notice}</p>}
      <div className="zx-order-actions">
        <button className="primary" disabled={confirming} onClick={()=>isService?void acceptService():setStep("eta")}>{isService&&confirming?t.confirming:t.accept}</button>
        <button className="danger" onClick={()=>void reject()}>{t.reject}</button>
      </div>
    </>:<>
      <h2>{t.eta}</h2>
      <div style={{margin:"10px 0 14px",padding:12,borderRadius:14,background:"#F0FDF4",border:"1.5px solid #86EFAC",textAlign:"left",display:"grid",gap:6}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:6,flexWrap:"wrap"}}>
          <span style={{display:"inline-flex",alignItems:"center",gap:5,fontSize:13,color:"#166534"}}><IosPersonIcon size={14} color="#111827"/> <b>{order.customerName}</b> · <strong className="zx-order-code" style={{padding:"2px 8px",fontSize:12}}>{order.requestCode}</strong></span>
          <a href={`tel:${displayPhone}`} style={{display:"inline-flex",alignItems:"center",gap:5,background:"#07C160",color:"#FFFFFF",padding:"5px 12px",borderRadius:999,textDecoration:"none",fontSize:13,fontWeight:800}}>
            <IosPhoneIcon size={12} color="#111827"/> {displayPhone || "Chưa có SĐT"}{isFriend ? " (Nhận hộ)" : ""}
          </a>
        </div>
        {order.addressText&&<div style={{fontSize:12,color:"#4B5563",lineHeight:1.35}}><Art3D kind="pin"/> {order.addressText}</div>}
        {Boolean(d.deliveryProvider)&&<div style={{display:"inline-flex",alignItems:"center",gap:6,padding:"3px 8px",borderRadius:999,background:d.deliveryProvider==="grab"?"#dcfce7":"#ccfbf1",color:d.deliveryProvider==="grab"?"#15803d":"#0f766e",fontWeight:850,fontSize:12,width:"fit-content"}}><img src={d.deliveryProvider==="grab"?"/couriers/grab.png":"/couriers/green-sm.png"} alt={d.deliveryProvider==="grab"?"Grab":"Green SM"} style={{height:14,width:"auto",objectFit:"contain",verticalAlign:"middle"}}/><span>{t.shipVia} {d.deliveryProvider==="grab"?"Grab":"Xanh SM"} ({t.customerSelfPay})</span></div>}
      </div>
      <div className="zx-eta-grid">
        {[10,15,20,25,30].map(value=><button key={value} data-active={eta===value} onClick={()=>setEta(value)}><b>{value}</b><span>{t.minutes}</span></button>)}
      </div>
      <p className="zx-auto-note">⏱ {t.auto}</p>
      {notice&&<p role="alert" style={{margin:"0 0 10px",padding:"9px 11px",borderRadius:10,background:"#fff1f2",color:"#b42318",fontSize:13,fontWeight:700}}>{notice}</p>}
      <div className="zx-order-actions">
        <button className="ghost" onClick={()=>setStep("order")}>{t.cancel}</button>
        <button className="primary" disabled={confirming} onClick={()=>void confirm()}>{confirming?t.confirming:t.confirm}</button>
      </div>
    </>}
  </section>
 </div>
}
