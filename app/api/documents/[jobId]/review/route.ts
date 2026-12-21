import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function PATCH(request:Request,{params}:{params:Promise<{jobId:string}>}) {
  const {jobId}=await params;
  const supabase=await createClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) return NextResponse.json({error:"Please sign in first."},{status:401});

  let body:{updates?:{id:string;value:string}[]};
  try { body=await request.json(); } catch { return NextResponse.json({error:"Invalid review request."},{status:400}); }
  if(!Array.isArray(body.updates) || body.updates.length>2000) return NextResponse.json({error:"Invalid field updates."},{status:400});
  if(body.updates.length===0) return NextResponse.json({ok:true,updated:0});

  let admin;
  try { admin=createAdminClient(); } catch { return NextResponse.json({error:"Secure review updates are not configured."},{status:503}); }

  const {data:job}=await admin.from("document_jobs").select("id").eq("id",jobId).eq("user_id",user.id).maybeSingle();
  if(!job) return NextResponse.json({error:"Batch not found."},{status:404});
  const {data:files}=await admin.from("document_files").select("id").eq("job_id",jobId).eq("user_id",user.id);
  const fileIds=(files||[]).map(f=>f.id);
  if(!fileIds.length && body.updates.length) return NextResponse.json({error:"No documents in this batch."},{status:400});
  const {data:rows,error:rowsError}=await admin.from("document_extractions").select("id").in("file_id",fileIds);
  if(rowsError) return NextResponse.json({error:rowsError.message},{status:500});
  const allowed=new Set((rows||[]).map(r=>r.id));
  if(body.updates.some(u=>!u || typeof u.id!=="string" || typeof u.value!=="string" || !allowed.has(u.id))) {
    return NextResponse.json({error:"One or more fields do not belong to this batch."},{status:400});
  }

  for(const update of body.updates) {
    const {error}=await admin.from("document_extractions").update({
      corrected_value:update.value,user_corrected:true,updated_at:new Date().toISOString()
    }).eq("id",update.id);
    if(error) return NextResponse.json({error:error.message},{status:500});
  }
  return NextResponse.json({ok:true,updated:body.updates.length});
}
