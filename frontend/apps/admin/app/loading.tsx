import { Art3D } from "@zhaoxi/ui";
export default function Loading(){return <main style={{minHeight:"100dvh",display:"grid",placeItems:"center",background:"#f7faf8"}}><div style={{width:"min(100%,430px)",padding:24,textAlign:"center"}}><Art3D kind="hourglass" size={48}/><p style={{color:"#64748b",fontWeight:700}}>ZhaoXi đang tải…</p></div></main>}
