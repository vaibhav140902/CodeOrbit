import {V2Page} from "@/components/v2/page";import {PublicProfile} from "@/components/v2/workflows";
export const metadata={robots:{index:false,follow:false}};
export default async function Page({params}:{params:Promise<{handle:string}>}){const {handle}=await params;return <V2Page eyebrow="Shared evidence" title="Work, with context." description="Only the profile owner can make this record visible."><PublicProfile handle={handle}/></V2Page>}
