import { NextRequest } from "next/server";
export const dynamic="force-dynamic";
const backend=()=>((process.env.ZHAOXI_BACKEND_URL||process.env.NEXT_PUBLIC_ZHAOXI_API_URL||"").match(/zhaoxi-backend\.vercel\.app|zhaoxi-app-puce\.vercel\.app/)?"https://api.zhaoxi.trieuhymedia.net":(process.env.ZHAOXI_BACKEND_URL||process.env.NEXT_PUBLIC_ZHAOXI_API_URL||"https://api.zhaoxi.trieuhymedia.net")).replace(/\/+$/,"");
export async function PATCH(request:NextRequest,context:{params:Promise<{id:string}>}){
  const {id}=await context.params;
  try{
    const payload=await request.json();
    const token=request.cookies.get("zx_access_v2")?.value;
    const response=await fetch(`${backend()}/api/service-requests/${encodeURIComponent(id)}/status`,{method:"PATCH",headers:{"content-type":"application/json",...(token?{authorization:`Bearer ${token}`}:{})},body:JSON.stringify(payload),cache:"no-store"});
    return Response.json(await response.json(),{status:response.status});
  }catch{return Response.json({ok:false,error:{message:"Backend unavailable"}},{status:503})}
}
