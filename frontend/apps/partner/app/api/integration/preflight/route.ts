export const runtime="edge";
import { NextResponse } from "next/server";
export const dynamic="force-dynamic";
const backend=()=>((process.env.ZHAOXI_BACKEND_URL||process.env.NEXT_PUBLIC_ZHAOXI_API_URL||"").match(/zhaoxi-backend\.vercel\.app|zhaoxi-app-puce\.vercel\.app/)?"https://api.zhaoxi.trieuhymedia.net":(process.env.ZHAOXI_BACKEND_URL||process.env.NEXT_PUBLIC_ZHAOXI_API_URL||"https://api.zhaoxi.trieuhymedia.net")).replace(/\/+$/,"");
export async function GET(){
  try{
    const response=await fetch(`${backend()}/api/integration/preflight`,{cache:"no-store",headers:{"cache-control":"no-cache"},signal:AbortSignal.timeout(10000)});
    const payload=(await response.json().catch(()=>null))||{};
    return NextResponse.json({...payload,platformApp:"partner"},{status:response.status,headers:{"cache-control":"no-store"}});
  }catch{
    return NextResponse.json({ok:false,platformApp:"partner",error:{message:"Backend unavailable",code:"BACKEND_UNAVAILABLE"}},{status:503,headers:{"cache-control":"no-store"}});
  }
}
