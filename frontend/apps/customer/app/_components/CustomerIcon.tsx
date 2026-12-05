import type {CSSProperties} from "react";
import {ZxIcon,type ZxIconName} from "@zhaoxi/ui/zx-icon";

/** The web's names for the app's stroke glyphs (customer-mobile `ZxIcon`), so web and app draw the same icons. */
export type CustomerIconName=ZxIconName;
export function CustomerIcon({name,className,style,size,filled}:{name:CustomerIconName;className?:string;style?:CSSProperties;size?:number;filled?:boolean}){return <ZxIcon name={name} className={className} style={style} size={size} filled={filled}/>}
