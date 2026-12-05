import {NextResponse} from "next/server";
import { publicCacheHeaders, CONFIG_TTL } from "../../_lib/edge-cache";
export const dynamic="force-dynamic";
const backend=()=>((process.env.ZHAOXI_BACKEND_URL||process.env.NEXT_PUBLIC_ZHAOXI_API_URL||"").match(/zhaoxi-backend\.vercel\.app|zhaoxi-app-puce\.vercel\.app/)?"https://api.zhaoxi.trieuhymedia.net":(process.env.ZHAOXI_BACKEND_URL||process.env.NEXT_PUBLIC_ZHAOXI_API_URL||"https://api.zhaoxi.trieuhymedia.net")).replace(/\/+$/,"");
export async function GET(){
  try{const r=await fetch(`${backend()}/api/customer-ui-config`,{cache:"no-store",signal:AbortSignal.timeout(10000)});const j=await r.json();return NextResponse.json(j,{status:r.status,headers:publicCacheHeaders(r.ok,CONFIG_TTL)})}
  catch{return NextResponse.json({ok:false,error:{code:"CUSTOMER_UI_UNAVAILABLE"}},{status:503})}
}
