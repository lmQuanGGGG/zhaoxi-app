import { NextRequest } from "next/server";
import { publicCacheHeaders, CATALOG_TTL } from "../../../_lib/edge-cache";
export const dynamic = "force-dynamic";
type Context={params:Promise<{id:string}>};
const backend=()=>((process.env.ZHAOXI_BACKEND_URL||process.env.NEXT_PUBLIC_ZHAOXI_API_URL||"").match(/zhaoxi-backend\.vercel\.app|zhaoxi-app-puce\.vercel\.app/)?"https://api.zhaoxi.trieuhymedia.net":(process.env.ZHAOXI_BACKEND_URL||process.env.NEXT_PUBLIC_ZHAOXI_API_URL||"https://api.zhaoxi.trieuhymedia.net")).replace(/\/+$/,"");
export async function GET(request:NextRequest, context:Context){
  const {id}=await context.params;
  const locale=request.nextUrl.searchParams.get("locale")||"zh-CN";
  try { const response=await fetch(`${backend()}/api/services/${encodeURIComponent(id)}?locale=${encodeURIComponent(locale)}`,{cache:"no-store"}); const data=await response.json(); return Response.json(data,{status:response.status,headers:publicCacheHeaders(response.ok,CATALOG_TTL)}); }
  catch { return Response.json({ok:false,error:"Backend unavailable"},{status:503}); }
}
