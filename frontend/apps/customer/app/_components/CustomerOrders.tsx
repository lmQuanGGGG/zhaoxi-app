"use client";
import Link from "next/link";
import {useCallback,useEffect,useMemo,useState} from "react";
import {apiLocale,statusLabels,useZhaoXiAppLocale} from "@zhaoxi/i18n";
import {CustomerPageHeader,CustomerShell} from "./CustomerShell";
import {Art3D} from "@zhaoxi/ui/art3d";
import {CustomerServiceIcon} from "./CustomerServiceIcon";
import styles from "../orders.module.css";

type Order={id:string;requestCode:string;status:string;title:string;description?:string|null;serviceName?:string|null;moduleName?:string|null;moduleCode?:string|null;organizationName?:string|null;createdAt:string;details?:Record<string,unknown>};
type Filter="all"|"active"|"completed"|"cancelled";
const copy={
"zh-CN":{title:"我的订单",loading:"正在加载…",empty:"暂无订单",emptyDesc:"您还没有提交服务订单。",explore:"浏览服务",detail:"查看详情",all:"全部",active:"处理中",completed:"已完成",cancelled:"已取消",orders:"笔订单",total:"金额",housing:"租房意向",travel:"旅游预约"},
"zh-TW":{title:"我的訂單",loading:"正在載入…",empty:"暫無訂單",emptyDesc:"您還沒有送出服務訂單。",explore:"瀏覽服務",detail:"查看詳情",all:"全部",active:"處理中",completed:"已完成",cancelled:"已取消",orders:"筆訂單",total:"金額",housing:"租房意向",travel:"旅遊預約"},
"vi-VN":{title:"Đơn của tôi",loading:"Đang tải…",empty:"Chưa có đơn hàng",emptyDesc:"Bạn chưa gửi yêu cầu dịch vụ nào.",explore:"Khám phá dịch vụ",detail:"Xem chi tiết",all:"Tất cả",active:"Đang xử lý",completed:"Hoàn thành",cancelled:"Đã hủy",orders:"đơn",total:"Giá trị",housing:"Yêu cầu thuê nhà",travel:"Booking du lịch"},
"en-US":{title:"My orders",loading:"Loading…",empty:"No orders",emptyDesc:"You have not submitted any service orders.",explore:"Explore services",detail:"View details",all:"All",active:"Active",completed:"Completed",cancelled:"Cancelled",orders:"orders",total:"Value",housing:"Rental inquiries",travel:"Travel bookings"},
"ko-KR":{title:"내 주문",loading:"불러오는 중…",empty:"주문 내역이 없어요",emptyDesc:"아직 요청한 서비스가 없어요.",explore:"서비스 둘러보기",detail:"상세 보기",all:"전체",active:"진행 중",completed:"완료",cancelled:"취소됨",orders:"주문 수",total:"금액",housing:"임대 문의",travel:"여행 예약"}} as const;

import { useClientSWR } from "../_lib/client-cache";

const activeStatuses=new Set(["new","reviewing","assigned","accepted","in_progress","waiting_customer"]);
const cancelledStatuses=new Set(["cancelled","rejected"]);

export default function CustomerOrders(){
 const{locale}=useZhaoXiAppLocale();const t=copy[locale];const[filter,setFilter]=useState<Filter>("all");
 const cacheKey = `customer_orders_${locale}`;
 const fetchOrders = useCallback(async (): Promise<Order[]> => {
   const codes=JSON.parse(localStorage.getItem("zhaoxi-request-codes")||"[]") as string[];
   const params=new URLSearchParams({locale:apiLocale(locale),mine:"1"});if(codes.length)params.set("codes",codes.join(","));
   try{const r=await fetch(`/api/platform-requests?${params}`,{cache:"no-store"});const j=await r.json();return Array.isArray(j?.data)?j.data:[]}catch{return[]}
 },[locale]);
 const { data: cachedOrders, loading } = useClientSWR<Order[]>(cacheKey, fetchOrders, { ttlMs: 15000 });
 const orders = cachedOrders || [];
 const visible=useMemo(()=>orders.filter(o=>filter==="all"||filter==="active"?filter==="all"||activeStatuses.has(o.status):filter==="completed"?o.status==="completed":cancelledStatuses.has(o.status)),[orders,filter]);
 const counts=useMemo(()=>({all:orders.length,active:orders.filter(o=>activeStatuses.has(o.status)).length,completed:orders.filter(o=>o.status==="completed").length,cancelled:orders.filter(o=>cancelledStatuses.has(o.status)).length}),[orders]);
 const sum=useMemo(()=>visible.reduce((n,o)=>n+Number(o.details?.totalAmount||0),0),[visible]);
 const tabs:[Filter,string][]=[["all",t.all],["active",t.active],["completed",t.completed],["cancelled",t.cancelled]];
 return <CustomerShell>
   <CustomerPageHeader title={t.title}/>
   <section className={styles.body}>
    <div className={styles.orderSummary}><div><small>{t.orders}</small><strong>{visible.length}</strong></div><div><small>{t.total}</small><strong>{sum>0?`${Math.round(sum).toLocaleString("vi-VN")} VND`:"—"}</strong></div></div>
    <div className={styles.inquiryRow}>{(["housing","travel"] as const).map(kind=><Link key={kind} href={`/${kind}/requests`} className={styles.inquiryTile}><CustomerServiceIcon serviceId={kind} size={34}/><div><b>{t[kind]}</b></div><i aria-hidden="true">›</i></Link>)}</div>
    <nav className={styles.orderFilters}>{tabs.map(([id,label])=><button key={id} onClick={()=>setFilter(id)} data-active={filter===id}>{label}<span>{counts[id]}</span></button>)}</nav>
    {loading&&!cachedOrders?<div className={styles.list} aria-busy="true" aria-label={t.loading}>{[0,1,2].map(i=><div key={i} className={styles.skeletonCard}><i className="app-skeleton" style={{height:12,width:"38%"}}/><i className="app-skeleton" style={{height:16,width:"72%"}}/><i className="app-skeleton" style={{height:12,width:"54%"}}/></div>)}</div>:!visible.length?<div className={styles.empty}><span><Art3D kind="orders" size={38}/></span><h2>{t.empty}</h2><p>{t.emptyDesc}</p><Link href="/">{t.explore}</Link></div>:<div className={styles.list}>{visible.map(o=><Link href={o.moduleCode==="housing"||o.moduleCode==="travel"?`/${o.moduleCode}/requests`:`/order/${o.id}`} className={styles.card} key={o.id}>
      <div className={styles.row}><code>{o.requestCode}</code><span data-status={o.status}>{statusLabels[locale][o.status]||o.status}</span></div>
      <small>{o.organizationName||o.moduleName||"ZhaoXi"}</small><h2>{o.serviceName||o.title}</h2>
      {o.description&&<p>{o.description}</p>}
      {Number(o.details?.totalAmount||0)>0&&<strong className={styles.orderAmount}>{Math.round(Number(o.details?.totalAmount)).toLocaleString("vi-VN")} {String(o.details?.currency||"VND")}</strong>}
      <footer><time>{new Date(o.createdAt).toLocaleString(locale)}</time><span>{t.detail} ›</span></footer>
    </Link>)}</div>}
   </section>
 </CustomerShell>
}
