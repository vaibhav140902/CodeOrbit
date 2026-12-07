import {V2Page} from "@/components/v2/page";import {DriveJoin} from "@/components/v2/workflows";
export const metadata={robots:{index:false,follow:false}};
export default async function Page({params}:{params:Promise<{invite:string}>}){const {invite}=await params;return <V2Page eyebrow="Campus invitation" title="Make time for practice." description="Join the event with your own account. Your sharing choices stay unchanged."><DriveJoin invite={invite}/></V2Page>}
