import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { detectDocumentType, MAX_FILE_BYTES, MAX_FILES_PER_BATCH, MAX_PAGES_PER_BATCH, MAX_PAGES_PER_FILE } from "@/lib/document-types";

export const runtime = "nodejs";

type FinalFile = { name:string; size:number; pageCount:number; path:string };

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data:{user} } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({error:"Please sign in first."},{status:401});

  let body:{jobId?:string;files?:FinalFile[]};
  try { body=await request.json(); } catch { return NextResponse.json({error:"Invalid finalize request."},{status:400}); }
  if (!body.jobId || !Array.isArray(body.files) || !body.files.length || body.files.length>MAX_FILES_PER_BATCH) {
    return NextResponse.json({error:"Invalid batch details."},{status:400});
  }

  const {data:job,error:jobError}=await supabase.from("document_jobs")
    .select("id,total_files,total_pages,status").eq("id",body.jobId).eq("user_id",user.id).maybeSingle();
  if (jobError || !job) return NextResponse.json({error:"Batch not found."},{status:404});
  if (job.status!=="uploaded" || job.total_files!==body.files.length) return NextResponse.json({error:"Batch state does not match uploaded files."},{status:409});

  const {data:existing}=await supabase.from("document_files").select("id,storage_path").eq("job_id",job.id).eq("user_id",user.id);
  if (existing?.length) {
    if (existing.length===body.files.length && body.files.every(f=>existing.some(e=>e.storage_path===f.path))) {
      return NextResponse.json({jobId:job.id,status:"uploaded",totalFiles:job.total_files,totalPages:job.total_pages,estimatedCredits:job.total_pages});
    }
    return NextResponse.json({error:"This batch has already been finalized."},{status:409});
  }

  let pageSum=0;
  for (const f of body.files) {
    if (typeof f.name!=="string" || typeof f.path!=="string" || !Number.isInteger(f.size) || !Number.isInteger(f.pageCount)) return NextResponse.json({error:"Invalid file metadata."},{status:400});
    if (f.size<=0 || f.size>MAX_FILE_BYTES || f.pageCount<1 || f.pageCount>MAX_PAGES_PER_FILE) return NextResponse.json({error:`${f.name}: file size or page count is outside allowed limits.`},{status:400});
    if (!f.path.startsWith(`${user.id}/${job.id}/`) || !f.path.toLowerCase().endsWith(".pdf")) return NextResponse.json({error:"Invalid storage path."},{status:400});
    pageSum+=f.pageCount;
  }
  if (pageSum!==job.total_pages || pageSum>MAX_PAGES_PER_BATCH) return NextResponse.json({error:"Page totals do not match the initialized batch."},{status:400});

  const {data:stored,error:storageError}=await supabase.storage.from("private-documents").list(`${user.id}/${job.id}`,{limit:100});
  if (storageError) return NextResponse.json({error:storageError.message},{status:500});
  const names=new Set((stored||[]).map(item=>item.name));
  for (const f of body.files) {
    const filename=f.path.split("/").pop()!;
    const object=(stored||[]).find(item=>item.name===filename);
    if (!names.has(filename) || !object) return NextResponse.json({error:`Upload is incomplete: ${f.name} is not present in private storage.`},{status:409});
    const actualSize=Number(object.metadata?.size);
    if (Number.isFinite(actualSize) && actualSize!==f.size) return NextResponse.json({error:`Uploaded size does not match the selected file: ${f.name}.`},{status:409});
  }

  const fileRows=body.files.map(f=>({
    job_id:job.id,user_id:user.id,original_filename:f.name,storage_path:f.path,file_size:f.size,
    page_count:f.pageCount,document_type:detectDocumentType(f.name),status:"uploaded"
  }));
  const {data:created,error:fileError}=await supabase.from("document_files").insert(fileRows).select("id,page_count");
  if (fileError || !created) return NextResponse.json({error:fileError?.message||"Could not save uploaded file records."},{status:500});

  const pageRows=created.flatMap(f=>Array.from({length:f.page_count},(_,i)=>({file_id:f.id,page_number:i+1,status:"queued"})));
  const {error:pageError}=await supabase.from("document_pages").insert(pageRows);
  if (pageError) {
    await supabase.from("document_jobs").delete().eq("id",job.id).eq("user_id",user.id);
    return NextResponse.json({error:pageError.message},{status:500});
  }

  return NextResponse.json({jobId:job.id,status:"uploaded",totalFiles:job.total_files,totalPages:job.total_pages,estimatedCredits:job.total_pages});
}
