import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request:Request) {
  const supabase=await createClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) return NextResponse.json({error:"Please sign in first."},{status:401});
  let body:{jobId?:string};
  try { body=await request.json(); } catch { return NextResponse.json({error:"Invalid request."},{status:400}); }
  if(!body.jobId) return NextResponse.json({error:"Missing batch ID."},{status:400});

  const {data:job}=await supabase.from("document_jobs").select("id,status").eq("id",body.jobId).eq("user_id",user.id).maybeSingle();
  if(!job) return NextResponse.json({ok:true});
  if(job.status!=="uploaded") return NextResponse.json({error:"Only unprocessed uploads can be cancelled."},{status:409});

  const {data:objects}=await supabase.storage.from("private-documents").list(`${user.id}/${job.id}`,{limit:100});
  const paths=(objects||[]).map(o=>`${user.id}/${job.id}/${o.name}`);
  if(paths.length) await supabase.storage.from("private-documents").remove(paths);
  const {error}=await supabase.from("document_jobs").delete().eq("id",job.id).eq("user_id",user.id);
  if(error) return NextResponse.json({error:error.message},{status:500});
  return NextResponse.json({ok:true});
}
