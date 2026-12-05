export const runtime="edge";
import { NextResponse } from "next/server";
export const dynamic="force-dynamic";
const backend=()=>((process.env.ZHAOXI_BACKEND_URL||process.env.NEXT_PUBLIC_ZHAOXI_API_URL||"").match(/zhaoxi-backend\.vercel\.app|zhaoxi-app-puce\.vercel\.app/)?"https://api.zhaoxi.trieuhymedia.net":(process.env.ZHAOXI_BACKEND_URL||process.env.NEXT_PUBLIC_ZHAOXI_API_URL||"https://api.zhaoxi.trieuhymedia.net")).replace(/\/+$/,"");
export async function GET(){
  try{
    const response=await fetch(`${backend()}/api/integration/runtime`,{cache:"no-store",headers:{"cache-control":"no-cache"},signal:AbortSignal.timeout(10000)});
    const payload=(await response.json().catch(()=>null))||{};
    return NextResponse.json({...payload,platformApp:"partner",platformRelease:"16.12"},{status:response.status,headers:{"cache-control":"no-store"}});
  }catch{
    return NextResponse.json({ready:false,platformApp:"partner",platformRelease:"16.12",error:{message:"Backend runtime gate unavailable",code:"BACKEND_RUNTIME_UNAVAILABLE"}},{status:503,headers:{"cache-control":"no-store"}});
  }
}
