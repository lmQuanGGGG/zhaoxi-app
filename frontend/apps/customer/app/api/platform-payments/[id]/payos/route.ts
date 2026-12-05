import { NextRequest } from "next/server";
export const dynamic="force-dynamic";
// Proxy to the backend PayOS QR of an order payment: POST opens/reuses the QR, GET polls, DELETE cancels.
const backend=()=>((process.env.ZHAOXI_BACKEND_URL||process.env.NEXT_PUBLIC_ZHAOXI_API_URL||"").includes("zhaoxi-backend.vercel.app")?"https://zhaoxi-app-puce.vercel.app":(process.env.ZHAOXI_BACKEND_URL||process.env.NEXT_PUBLIC_ZHAOXI_API_URL||"https://zhaoxi-app-puce.vercel.app")).replace(/\/+$/,"");
async function forward(request:NextRequest,context:{params:Promise<{id:string}>},method:"GET"|"POST"|"DELETE"){
  const {id}=await context.params;
  try{
    const token=request.cookies.get("zx_access_v2")?.value;
    const response=await fetch(`${backend()}/api/payments/${encodeURIComponent(id)}/payos`,{method,headers:{"content-type":"application/json",...(token?{authorization:`Bearer ${token}`}:{})},body:method==="POST"?"{}":undefined,cache:"no-store"});
    return Response.json(await response.json(),{status:response.status});
  }catch{return Response.json({ok:false,error:{message:"Backend unavailable"}},{status:503})}
}
export function GET(request:NextRequest,context:{params:Promise<{id:string}>}){return forward(request,context,"GET")}
export function POST(request:NextRequest,context:{params:Promise<{id:string}>}){return forward(request,context,"POST")}
export function DELETE(request:NextRequest,context:{params:Promise<{id:string}>}){return forward(request,context,"DELETE")}
