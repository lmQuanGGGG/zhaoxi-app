import {NextRequest} from "next/server";export const dynamic="force-dynamic";
const backend=()=>((process.env.ZHAOXI_BACKEND_URL||process.env.NEXT_PUBLIC_ZHAOXI_API_URL||"").match(/zhaoxi-backend\.vercel\.app|zhaoxi-app-puce\.vercel\.app/)?"https://api.zhaoxi.trieuhymedia.net":(process.env.ZHAOXI_BACKEND_URL||process.env.NEXT_PUBLIC_ZHAOXI_API_URL||"https://api.zhaoxi.trieuhymedia.net")).replace(/\/+$/,"");
/**
 * Every listed item repeats its organization's metadata, and some organizations store
 * images inline as base64 data URLs (e.g. a ~300 KB bank-transfer QR). With 100 items that
 * made the food listing ~31 MB. Listings never render those fields; the checkout reads
 * them from the service detail endpoint, so drop inline data URLs here.
 */
function withoutInlineOrganizationMedia(payload:any){
  if(!Array.isArray(payload?.data))return payload;
  const data=payload.data.map((item:any)=>{
    const meta=item?.organizationMetadata;
    if(!meta||typeof meta!=="object")return item;
    const entries=Object.entries(meta).filter(([,value])=>!(typeof value==="string"&&value.startsWith("data:")));
    return entries.length===Object.keys(meta).length?item:{...item,organizationMetadata:Object.fromEntries(entries)};
  });
  return{...payload,data};
}
export async function GET(request:NextRequest){const token=request.cookies.get("zx_access_v2")?.value;const headers:Record<string,string>=token?{authorization:`Bearer ${token}`}:{};try{const response=await fetch(`${backend()}/api/customer-nearby-services?${request.nextUrl.searchParams.toString()}`,{headers,cache:"no-store"});return Response.json(withoutInlineOrganizationMedia(await response.json()),{status:response.status,headers:{"cache-control":"no-store"}})}catch{return Response.json({ok:false,data:[],error:{code:"LOCATION_UNAVAILABLE"}},{status:503})}}
