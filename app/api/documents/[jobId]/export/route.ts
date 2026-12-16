import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createXlsx } from "@/lib/export/xlsx";

export const runtime = "nodejs";

function valueOf(row:any) {
  return row.user_corrected && row.corrected_value!==null ? row.corrected_value : row.field_value;
}
function asText(value:any) {
  if(value===null || value===undefined) return "";
  return typeof value==="string" ? value : JSON.stringify(value);
}
function csvCell(value:any) {
  const text=asText(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g,'""')}"` : text;
}

export async function GET(request:Request,{params}:{params:Promise<{jobId:string}>}) {
  const {jobId}=await params;
  const supabase=await createClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user) return NextResponse.json({error:"Please sign in first."},{status:401});

  const {data:job}=await supabase.from("document_jobs").select("id").eq("id",jobId).eq("user_id",user.id).maybeSingle();
  if(!job) return NextResponse.json({error:"Batch not found."},{status:404});

  const {data:files,error}=await supabase.from("document_files")
    .select("original_filename,document_extractions(field_key,field_value,source_page,evidence,confidence,review_required,user_corrected,corrected_value)")
    .eq("job_id",jobId).eq("user_id",user.id);
  if(error) return NextResponse.json({error:error.message},{status:500});

  const rows=(files||[]).flatMap(file=>(file.document_extractions||[]).map((field:any)=>({
    filename:file.original_filename,field:field.field_key,value:valueOf(field),source_page:field.source_page,
    evidence:field.evidence,confidence:field.confidence,review_required:field.review_required
  })));
  const format=new URL(request.url).searchParams.get("format")||"csv";
  const headers=["filename","field","value","source_page","evidence","confidence","review_required"];
  if(format==="xlsx") {
    const workbook=createXlsx(headers,rows.map(row=>[row.filename,row.field,asText(row.value),row.source_page,row.evidence,row.confidence,row.review_required]));
    return new NextResponse(new Uint8Array(workbook),{
      headers:{
        "Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition":`attachment; filename="batchdoc-${jobId}.xlsx"`,
        "Cache-Control":"no-store"
      }
    });
  }
  if(format==="json") return new NextResponse(JSON.stringify({jobId,rows},null,2),{
    headers:{"Content-Type":"application/json; charset=utf-8","Content-Disposition":`attachment; filename="batchdoc-${jobId}.json"`}
  });
  if(format!=="csv") return NextResponse.json({error:"Supported formats are csv, xlsx, and json."},{status:400});
  const csv=[headers.join(","),...rows.map(row=>headers.map(key=>csvCell((row as any)[key])).join(","))].join("\r\n");
  return new NextResponse("\uFEFF"+csv,{
    headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":`attachment; filename="batchdoc-${jobId}.csv"`}
  });
}
