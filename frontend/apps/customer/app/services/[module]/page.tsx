import { serviceModules } from "@zhaoxi/branding";import ServiceBrowser from "../../_components/ServiceBrowser";import TravelBrowser from "../../du-lich/TravelBrowser";
type Props={params:Promise<{module:string}>};
// Prerender the known modules so <Link> prefetches the whole page and navigation is instant;
// other module codes still render on demand.
export function generateStaticParams(){return serviceModules.map(item=>({module:item.id}))}
export default async function Page({params}:Props){const{module}=await params;return module==="travel"?<TravelBrowser/>:<ServiceBrowser moduleCode={module}/>}
