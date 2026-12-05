"use client";
import Link from "next/link";
import {usePathname} from "next/navigation";
import {useCallback,useState} from "react";
import {useVisiblePolling} from "@zhaoxi/hooks";
import {getCached,isCachedFresh,revalidateCached} from "../_lib/client-cache";
import {apiLocale,useZhaoXiAppLocale} from "@zhaoxi/i18n";
import styles from "./MiniTabBar.module.css";
const labels={
"zh-CN":{home:"首页",explore:"探索",messages:"消息",orders:"订单",profile:"我的"},
"zh-TW":{home:"首頁",explore:"探索",messages:"消息",orders:"訂單",profile:"我的"},
"vi-VN":{home:"Trang chủ",explore:"Khám phá",messages:"Tin nhắn",orders:"Đơn hàng",profile:"Cá nhân"},
"en-US":{home:"Home",explore:"Explore",messages:"Messages",orders:"Orders",profile:"Profile"},
"ko-KR":{home:"홈",explore:"탐색",messages:"메시지",orders:"주문",profile:"내 정보"}} as const;
type Unread={messages:number;notifications:number;total:number};
export default function MiniTabBar(){
 const path=usePathname();const{locale}=useZhaoXiAppLocale();const t=labels[locale];const unreadKey=`customer_unread_${locale}`;const[unread,setUnread]=useState<Unread>(()=>getCached<Unread>(unreadKey)||{messages:0,notifications:0,total:0});
 // The badge survives page changes via the shared cache; poll only while visible and share one request across tabs bars.
 const load=useCallback(async()=>{try{setUnread(await revalidateCached(unreadKey,async()=>{const j=await fetch(`/api/customer-unread-summary?locale=${encodeURIComponent(apiLocale(locale))}`,{cache:"no-store"}).then(r=>r.json());if(!j?.ok)throw new Error("UNREAD_SUMMARY_UNAVAILABLE");return{messages:Number(j.data?.messages||0),notifications:Number(j.data?.notifications||0),total:Number(j.data?.total||0)}}))}catch{}},[locale,unreadKey]);
 const[loadOnMount]=useState(()=>!isCachedFresh(unreadKey,10_000));useVisiblePolling(load,{intervalMs:20_000,immediate:loadOnMount});
 const items=[{href:"/",icon:"⌂",label:t.home},{href:"/search",icon:"⌕",label:t.explore},{href:"/messages",icon:"◌",label:t.messages,badge:unread.messages},{href:"/orders",icon:"▤",label:t.orders},{href:"/profile",icon:"♙",label:t.profile}];
 return <nav className={styles.bar} aria-label="Main navigation">{items.map(i=>{const active=i.href==="/"?path===i.href:path.startsWith(i.href);return <Link key={i.href} href={i.href} className={`${styles.item} ${active?styles.active:""}`}><span className={styles.iconWrap}><span className={styles.icon}>{i.icon}</span>{Boolean(i.badge)&&<em>{Math.min(99,Number(i.badge))}</em>}</span><b>{i.label}</b></Link>})}</nav>
}
