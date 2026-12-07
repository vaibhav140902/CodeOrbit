import {AppFrame} from "@/components/layout/app-frame";
export function V2Page({eyebrow,title,description,children}:{eyebrow:string;title:string;description:string;children:React.ReactNode}){return <AppFrame><main className="v2-page"><div className="v2-page-heading"><p className="v2-eyebrow">{eyebrow}</p><h1>{title}</h1><p className="v2-lead">{description}</p></div>{children}</main></AppFrame>}
