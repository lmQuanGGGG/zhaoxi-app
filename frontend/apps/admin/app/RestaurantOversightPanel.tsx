"use client";
import {useEffect,useMemo,useState} from "react";
import {useZhaoXiLocale} from "@zhaoxi/i18n";
import {getCached,setCached} from "./_lib/client-cache";
import {PanelHead,SectionTitle,Segmented,Stat,StatGrid} from "./_components/panel-kit";

type Restaurant={
 id:string;code:string;name:string;phone:string|null;addressText:string|null;status:"active"|"pending"|"suspended";
 platformControl:{paused:boolean;reason:string};
 restaurantOperations:{manualPaused:boolean;pauseReason:string;maxActiveKitchenOrders:number;autoPauseWhenCapacity:boolean;businessHoursEnabled:boolean;timezone:string};
 services:{total:number;enabled:number;soldOut:number};members:{total:number;active:number};coupons:{total:number;enabled:number;used:number};
 orders:{total:number;completed:number;cancelled:number;active:number};
 revenue:{gmv:number;foodRevenue:number;promotionDiscount:number;couponDiscount:number;deliverySubsidy:number};
};
type ListData={periodDays:number;summary:{restaurants:number;active:number;suspended:number;platformPaused:number;orders:number;completed:number;gmv:number};restaurants:Restaurant[]};
type Detail={restaurant:Restaurant;analytics:any;members:any[];coupons:any[];services:any[]};

const copy={
 "zh-CN":{pauseOn:"已暂停",pauseOff:"未暂停",uses:"次使用",title:"餐厅平台监管",subtitle:"集中查看所有餐厅、订单、收入、优惠活动和平台控制状态。",restaurants:"餐厅",active:"正常",suspended:"已停用",paused:"平台暂停",orders:"订单",gmv:"交易总额",search:"搜索餐厅、编号或电话",all:"全部",open:"查看",platformPause:"平台暂停接单",resume:"恢复接单",suspend:"停用餐厅",activate:"启用餐厅",reason:"平台操作原因",detail:"餐厅详情",foodRevenue:"餐品收入",promotion:"菜品促销",coupon:"优惠券优惠",shipSubsidy:"配送补贴",completed:"已完成",cancelled:"已取消",processing:"处理中",services:"菜品",soldOut:"售罄",members:"商家账号",campaigns:"优惠券",kitchen:"厨房容量",partnerPause:"商家自行暂停",businessHours:"营业时间控制",topItems:"热销菜品",campaignPerformance:"优惠券表现",refresh:"刷新",close:"关闭",days7:"7天",days30:"30天",days90:"90天",confirmSuspend:"确定停用这个餐厅吗？停用后将无法接收新订单。",empty:"暂无餐厅"},
 "zh-TW":{pauseOn:"已暫停",pauseOff:"未暫停",uses:"次使用",title:"餐廳平台監管",subtitle:"集中查看所有餐廳、訂單、收入、優惠活動與平台控制狀態。",restaurants:"餐廳",active:"正常",suspended:"已停用",paused:"平台暫停",orders:"訂單",gmv:"交易總額",search:"搜尋餐廳、編號或電話",all:"全部",open:"查看",platformPause:"平台暫停接單",resume:"恢復接單",suspend:"停用餐廳",activate:"啟用餐廳",reason:"平台操作原因",detail:"餐廳詳情",foodRevenue:"餐點收入",promotion:"餐點促銷",coupon:"優惠券優惠",shipSubsidy:"配送補貼",completed:"已完成",cancelled:"已取消",processing:"處理中",services:"餐點",soldOut:"售罄",members:"商家帳號",campaigns:"優惠券",kitchen:"廚房容量",partnerPause:"商家自行暫停",businessHours:"營業時間控制",topItems:"熱銷餐點",campaignPerformance:"優惠券表現",refresh:"重新整理",close:"關閉",days7:"7天",days30:"30天",days90:"90天",confirmSuspend:"確定停用這個餐廳嗎？停用後將無法接收新訂單。",empty:"暫無餐廳"},
 "vi-VN":{pauseOn:"Đang tạm ngưng",pauseOff:"Không",uses:"lượt dùng",title:"Nhà hàng",subtitle:"Tình trạng, đơn hàng và doanh thu của từng nhà hàng.",restaurants:"Nhà hàng",active:"Đang hoạt động",suspended:"Đã khóa",paused:"Tạm ngưng nhận đơn",orders:"Đơn hàng",gmv:"Tổng giao dịch",search:"Tìm nhà hàng, mã hoặc số điện thoại",all:"Tất cả",open:"Xem",platformPause:"Tạm ngưng nhận đơn",resume:"Cho nhận đơn lại",suspend:"Khóa nhà hàng",activate:"Mở lại nhà hàng",reason:"Lý do",detail:"Chi tiết nhà hàng",foodRevenue:"Doanh thu món",promotion:"Ưu đãi món",coupon:"Giảm coupon",shipSubsidy:"Trợ giá giao hàng",completed:"Hoàn thành",cancelled:"Đã hủy",processing:"Đang xử lý",services:"Món",soldOut:"Hết món",members:"Tài khoản đối tác",campaigns:"Coupon",kitchen:"Công suất bếp",partnerPause:"Đối tác tự tạm dừng",businessHours:"Kiểm soát giờ mở cửa",topItems:"Món bán chạy",campaignPerformance:"Hiệu quả coupon",refresh:"Làm mới",close:"Đóng",days7:"7 ngày",days30:"30 ngày",days90:"90 ngày",confirmSuspend:"Khóa nhà hàng này? Sau khi khóa, nhà hàng sẽ không nhận được đơn mới.",empty:"Chưa có nhà hàng"},
 "en-US":{pauseOn:"Paused",pauseOff:"No",uses:"uses",title:"Platform restaurant oversight",subtitle:"Centrally monitor restaurants, orders, revenue, promotions and operating controls.",restaurants:"Restaurants",active:"Active",suspended:"Suspended",paused:"Platform paused",orders:"Orders",gmv:"GMV",search:"Search restaurant, code or phone",all:"All",open:"View",platformPause:"Pause orders by platform",resume:"Resume orders",suspend:"Suspend restaurant",activate:"Activate restaurant",reason:"Platform action reason",detail:"Restaurant detail",foodRevenue:"Food revenue",promotion:"Item promotion",coupon:"Coupon discount",shipSubsidy:"Delivery subsidy",completed:"Completed",cancelled:"Cancelled",processing:"In progress",services:"Items",soldOut:"Sold out",members:"Partner accounts",campaigns:"Coupons",kitchen:"Kitchen capacity",partnerPause:"Partner paused",businessHours:"Business-hour control",topItems:"Top items",campaignPerformance:"Coupon performance",refresh:"Refresh",close:"Close",days7:"7 days",days30:"30 days",days90:"90 days",confirmSuspend:"Suspend this restaurant? It will stop receiving new orders.",empty:"No restaurants yet"}
} as const;
const money=(v:number)=>`${Math.round(v||0).toLocaleString("vi-VN")} VND`;
const neg=(v:number)=>Math.round(v||0)===0?money(0):`−${money(v)}`;

export default function RestaurantOversightPanel(){
 const{locale}=useZhaoXiLocale();const t=copy[locale];
 const[days,setDays]=useState<7|30|90>(30);
 const cacheKey=`admin_restaurants_${days}`;
 const[data,setData]=useState<ListData|null>(()=>getCached<ListData>(cacheKey));
 const[query,setQuery]=useState("");const[filter,setFilter]=useState<"all"|"active"|"suspended"|"paused">("all");const[selected,setSelected]=useState<string>("");const[detail,setDetail]=useState<Detail|null>(null);const[reason,setReason]=useState("");const[busy,setBusy]=useState("");const[error,setError]=useState("");
 async function load(){
  try{
    const r=await fetch(`/api/admin-restaurants?days=${days}`,{cache:"no-store"});
    const j=await r.json();
    if(!r.ok||!j?.ok)throw new Error(j?.error?.code||"LOAD_FAILED");
    setData(j.data);
    setCached(cacheKey,j.data);
    setError("");
  }catch(e){
    setError(e instanceof Error?e.message:"LOAD_FAILED");
  }
 }
 async function loadDetail(id:string){setSelected(id);setDetail(null);const r=await fetch(`/api/admin-restaurants/${id}?days=${days}`,{cache:"no-store"});const j=await r.json();if(r.ok&&j?.ok)setDetail(j.data)}
 useEffect(()=>{void load()},[days,cacheKey]);
 useEffect(()=>{if(selected)void loadDetail(selected)},[days,selected]);
 const rows=useMemo(()=>{const q=query.trim().toLowerCase();return(data?.restaurants||[]).filter(x=>{if(filter==="active"&&x.status!=="active")return false;if(filter==="suspended"&&x.status!=="suspended")return false;if(filter==="paused"&&!x.platformControl.paused)return false;return!q||[x.name,x.code,x.phone||"",x.addressText||""].some(v=>v.toLowerCase().includes(q))})},[data,query,filter]);
 async function action(action:string){
  if(!selected)return;if(action==="suspend"&&!window.confirm(t.confirmSuspend))return;
  setBusy(action);setError("");
  try{const r=await fetch(`/api/admin-restaurants/${selected}`,{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({action,reason})});const j=await r.json();if(!r.ok||!j?.ok)throw new Error(j?.error?.code||"UPDATE_FAILED");setReason("");await Promise.all([load(),loadDetail(selected)])}catch(e){setError(e instanceof Error?e.message:"UPDATE_FAILED")}finally{setBusy("")}
 }
 const summary=data?.summary;
 return <section style={{display:"grid",gap:14}}>
  <PanelHead icon={{service:"food"}} title={t.title} sub={t.subtitle} actions={<><Segmented label={t.title} value={String(days) as "7"|"30"|"90"} onChange={v=>setDays(Number(v) as 7|30|90)} options={[{value:"7",label:t.days7},{value:"30",label:t.days30},{value:"90",label:t.days90}]}/><button type="button" onClick={()=>void load()} className="zx-admin-action zx-admin-action--quiet">↻ {t.refresh}</button></>}/>
  {summary&&<StatGrid min={150}><Stat icon="store" label={t.restaurants} value={String(summary.restaurants)}/><Stat icon="check" label={t.active} value={String(summary.active)}/><Stat icon="cancel" label={t.suspended} value={String(summary.suspended)}/><Stat icon="hourglass" label={t.paused} value={String(summary.platformPaused)}/><Stat icon="orders" label={t.orders} value={String(summary.orders)}/><Stat icon="wallet" label={t.gmv} value={money(summary.gmv)}/></StatGrid>}
  <section style={card}><div style={{display:"grid",gridTemplateColumns:"1fr auto",gap:8}}><input value={query} onChange={e=>setQuery(e.target.value)} placeholder={t.search} style={input}/><select value={filter} onChange={e=>setFilter(e.target.value as any)} style={input}><option value="all">{t.all}</option><option value="active">{t.active}</option><option value="suspended">{t.suspended}</option><option value="paused">{t.paused}</option></select></div>
   {error&&<p style={{color:"#b42318",fontSize:12}}>{error}</p>}
   <div style={{display:"grid",gap:8,marginTop:10}}>{!rows.length?<small>{t.empty}</small>:rows.map(x=><article key={x.id} style={{padding:"14px 16px",borderRadius:16,background:"#fff",boxShadow:"0 6px 22px rgba(15,23,42,.06)",display:"grid",gridTemplateColumns:"1fr auto",gap:12,alignItems:"center"}}>
    <div style={{minWidth:0}}><div style={{display:"flex",gap:6,alignItems:"center",flexWrap:"wrap"}}><b style={{fontSize:16}} title={x.code}>{x.name}</b><Badge text={x.status==="suspended"?t.suspended:x.platformControl.paused?t.paused:t.active} bad={x.status==="suspended"||x.platformControl.paused}/></div><div style={{display:"flex",flexWrap:"wrap",gap:"4px 18px",marginTop:6,fontSize:14,color:"#475569"}}><span>{x.phone||"—"}</span><span><b style={{color:"#0f172a"}}>{x.orders.total}</b> {t.orders.toLowerCase()}</span><span>{t.foodRevenue}: <b style={{color:"#0f172a"}}>{money(x.revenue.foodRevenue)}</b></span><span>{t.gmv}: <b style={{color:"#0f172a"}}>{money(x.revenue.gmv)}</b></span></div></div>
    <button onClick={()=>void loadDetail(x.id)} style={{border:0,borderRadius:10,padding:"8px 10px",background:"#ecfdf5",color:"#067647",fontWeight:850}}>{t.open}</button>
   </article>)}</div>
  </section>
  {selected&&<div style={overlay} onMouseDown={e=>{if(e.target===e.currentTarget)setSelected("")}}><section style={modal}>{!detail?<p>…</p>:<><header style={{display:"flex",justifyContent:"space-between",gap:10}}><div><h2 style={{margin:"0 0 4px"}}>{detail.restaurant.name}</h2><small>{detail.restaurant.code} · {(t as unknown as Record<string,string>)[detail.restaurant.status]??detail.restaurant.status}</small></div><button onClick={()=>setSelected("")} style={close}>×</button></header>
   <StatGrid min={150}><Stat icon="wallet" label={t.gmv} value={money(detail.analytics.revenue.gmv)}/><Stat icon="receipt" label={t.foodRevenue} value={money(detail.analytics.revenue.foodRevenue)}/><Stat icon="check" label={t.completed} value={String(detail.analytics.orders.completed)}/><Stat icon="cancel" label={t.cancelled} value={String(detail.analytics.orders.cancelled)}/><Stat icon="cooking" label={t.processing} value={String(detail.analytics.orders.inProgress)}/><Stat icon="promotions" label={t.promotion} value={neg(detail.analytics.revenue.itemPromotionDiscount)}/><Stat icon="coupons" label={t.coupon} value={neg(detail.analytics.revenue.couponDiscount)}/><Stat icon="delivery" label={t.shipSubsidy} value={neg(detail.analytics.revenue.deliverySubsidy)}/></StatGrid>
   <StatGrid min={150}><Stat icon="clipboard" label={t.services} value={`${detail.restaurant.services.enabled}/${detail.restaurant.services.total}`}/><Stat icon="attention" label={t.soldOut} value={String(detail.restaurant.services.soldOut)}/><Stat icon="people" label={t.members} value={`${detail.restaurant.members.active}/${detail.restaurant.members.total}`}/><Stat icon="coupons" label={t.campaigns} value={`${detail.restaurant.coupons.enabled}/${detail.restaurant.coupons.total}`}/><Stat icon="cooking" label={t.kitchen} value={String(detail.restaurant.restaurantOperations.maxActiveKitchenOrders)}/><Stat icon="hourglass" label={t.partnerPause} value={detail.restaurant.restaurantOperations.manualPaused?t.pauseOn:t.pauseOff}/></StatGrid>
   <section style={card}><SectionTitle icon="medal">{t.topItems}</SectionTitle><div style={{display:"grid",gap:5,marginTop:7}}>{detail.analytics.topItems?.slice(0,5).map((x:any,i:number)=><div key={x.serviceId} style={{display:"flex",justifyContent:"space-between",gap:8,fontSize:12}}><span>{i+1}. {x.name} · ×{x.quantity}</span><b>{money(x.revenue)}</b></div>)||null}</div></section>
   <section style={card}><SectionTitle icon="chart">{t.campaignPerformance}</SectionTitle><div style={{display:"grid",gap:5,marginTop:7}}>{detail.analytics.campaignPerformance?.slice(0,5).map((x:any)=><div key={x.id} style={{display:"flex",justifyContent:"space-between",gap:8,fontSize:12}}><span>{x.code} · {x.periodRedemptions} {t.uses}</span><b>{money(x.completedRevenue)}</b></div>)||null}</div></section>
   <section style={card}><label style={{display:"grid",gap:5,fontSize:12,color:"#64748b"}}>{t.reason}<textarea value={reason} onChange={e=>setReason(e.target.value)} rows={2} style={input}/></label><div style={{display:"grid",gridTemplateColumns:"repeat(2,1fr)",gap:7,marginTop:8}}>{detail.restaurant.platformControl.paused?<button disabled={!!busy} onClick={()=>void action("resume")} style={good}>{t.resume}</button>:<button disabled={!!busy} onClick={()=>void action("pause")} style={warn}>{t.platformPause}</button>}{detail.restaurant.status==="suspended"?<button disabled={!!busy} onClick={()=>void action("activate")} style={good}>{t.activate}</button>:<button disabled={!!busy} onClick={()=>void action("suspend")} style={danger}>{t.suspend}</button>}</div></section>
  </>}</section></div>}
 </section>
}
function Badge({text,bad}:{text:string;bad:boolean}){return <span style={{padding:"3px 10px",borderRadius:999,background:bad?"#fff1f2":"#ecfdf5",color:bad?"#b42318":"#067647",fontSize:12,fontWeight:700}}>{text}</span>}
const card={padding:14,borderRadius:20,background:"#f8faf9"} as const;
const input={width:"100%",boxSizing:"border-box",border:"1px solid #dbe5df",borderRadius:10,padding:"9px 10px",background:"#fff",font:"inherit"} as const;
const overlay={position:"fixed",inset:0,zIndex:100,background:"rgba(15,23,42,.48)",display:"grid",placeItems:"center",padding:12} as const;
const modal={width:"min(100%,760px)",maxHeight:"92vh",overflowY:"auto",background:"#f8faf9",borderRadius:20,padding:14,display:"grid",gap:10} as const;
const close={border:0,borderRadius:999,width:32,height:32,background:"#eef2f0",fontSize:18} as const;
const good={border:0,borderRadius:11,padding:10,background:"#07c160",color:"#fff",fontWeight:850} as const;
const warn={border:0,borderRadius:11,padding:10,background:"#fff7ed",color:"#c2410c",fontWeight:850} as const;
const danger={border:0,borderRadius:11,padding:10,background:"#fff1f2",color:"#b42318",fontWeight:850} as const;
