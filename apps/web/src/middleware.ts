import {NextResponse,type NextRequest} from "next/server";
export function middleware(req:NextRequest){const p=req.nextUrl.pathname;
 if(p.startsWith("/api/")&&!p.startsWith("/api/v2/")&&!p.startsWith("/api/resume/")&&p!=="/api/v2-card"&&p!=="/api/health"&&!/^\/api\/platform\/(run|submit|problems)(\/|$)/.test(p)&&p!=="/api/platform/billing/webhook")return NextResponse.json({message:"This legacy capability is retired. Use the current CodeOrbit workflow."},{status:410,headers:{"Cache-Control":"no-store"}});
 return NextResponse.next();}
export const config={matcher:["/api/:path*"]};
