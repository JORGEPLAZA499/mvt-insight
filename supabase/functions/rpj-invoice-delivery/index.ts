import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import pdfMake from "npm:pdfmake@0.2.20/build/pdfmake.js";
import fonts from "npm:pdfmake@0.2.20/build/vfs_fonts.js";
import { sendLovableEmail } from "npm:@lovable.dev/email-js@0.1.0";
import { attemptDelivery, type Attempt } from "./send-policy.ts";
import { invoiceTaxView } from "./invoice-tax-view.ts";

pdfMake.addVirtualFileSystem(fonts);
const url = Deno.env.get("SUPABASE_URL")!;
const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {auth:{persistSession:false}});
const sender = "noreply@notify.spyware.rpjsoftware.com";
const senderDomain = sender.split("@")[1];
const emailGateway = "lovable" as string;
const brand = "RPJ Software";
function money(cents:number, currency:string) {
  return new Intl.NumberFormat("en-IE",{style:"currency",currency}).format(cents/100);
}
function escapeHtml(value:unknown) {
  return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
}
async function documentFor(j:any) {
  const select=()=>db.from("rpj_invoice_documents").select("pdf_base64,download_token").eq("job_id",j.id).maybeSingle();
  let {data:doc,error}=await select();
  if(error) throw new Error("storage");
  if(doc) return doc;
  const tax=invoiceTaxView(j);
  const b=j.billing;
  const day=(date:string)=>date.slice(0,10);
  const definition={info:{title:"Invoice "+j.invoice_no},defaultStyle:{fontSize:11},content:[
    {text:"INVOICE / FACTURA",fontSize:22,bold:true,margin:[0,0,0,14]},
    {text:"RPJ SOFTWARE INNOVATION LIMITED",bold:true},
    "56 Fitzwilliam Square, N-Suite B02, Dublin 2, D02 X224, Ireland",
    "CRO 705961    VAT "+tax.issuerVat,
    {text:j.invoice_no,bold:true,margin:[0,18,0,4]},
    "Invoice date: "+day(j.issued_at)+"    Paid: "+day(j.paid_at),
    {text:"Bill to",bold:true,margin:[0,18,0,4]},b.name,b.address,[b.postal,b.city,b.country].filter(Boolean).join(" "),
    ...(b.taxId?["Tax ID: "+b.taxId]:[]),b.email,
    {margin:[0,18,0,12],table:{widths:["*","auto","auto","auto"],body:[
      [{text:"Product or service",bold:true},{text:"Net amount",bold:true},{text:"Tax",bold:true},{text:"Total",bold:true}],
      [{text:[tax.description,{text:"\n"+(tax.jurisdiction||"—")+" · "+tax.treatment+" · "+(tax.rateBps/100)+"%",fontSize:9,color:"#555555"}]},
        money(tax.netMinor,j.currency),money(tax.taxMinor,j.currency),money(tax.totalMinor,j.currency)],
      [{text:"Total paid",bold:true},"","",{text:money(tax.totalMinor,j.currency),bold:true}]
    ]}}, tax.note || "", {text:brand,margin:[0,18,0,0]}]};
  const pdf_base64=await new Promise<string>((resolve,reject)=>{
    try { pdfMake.createPdf(definition).getBase64(resolve); } catch(e) { reject(e); }
  });
  const result=await db.from("rpj_invoice_documents").insert({job_id:j.id,pdf_base64});
  if(result.error && result.error.code!=="23505") throw new Error("storage");
  ({data:doc,error}=await select());
  if(error||!doc) throw new Error("storage");
  return doc;
}
async function deliver(j:any):Promise<Attempt> {
  const doc=await documentFor(j);
  const tax=invoiceTaxView(j);
  const subject=brand+" | Invoice "+j.invoice_no;
  const link=url+"/functions/v1/rpj-invoice-delivery?document="+doc.download_token;
  const breakdown="Net / Base: "+money(tax.netMinor,j.currency)+" · Tax / IVA ("+(tax.rateBps/100)+"%): "+money(tax.taxMinor,j.currency)+" · Total: "+money(tax.totalMinor,j.currency);
  const text="Invoice "+j.invoice_no+" · "+tax.description+"\n"+breakdown+"\n"+(tax.jurisdiction||"—")+" · "+tax.treatment+"\n"+tax.note+"\n"+link;
  const html='<p>Invoice '+escapeHtml(j.invoice_no)+'</p><p>'+escapeHtml(tax.description)+'</p><p>'+escapeHtml(breakdown)+'</p><p>'+escapeHtml((tax.jurisdiction||"—")+" · "+tax.treatment)+'</p><p>'+escapeHtml(tax.note)+'</p><p><a href="'+escapeHtml(link)+'">Download PDF / Descargar PDF</a></p>';
  const rotate=async(expected:number,reason:string)=>{
    const {data,error}=await db.rpc("rpj_invoice_rotate_send_key",{p_job:j.id,p_expected:expected,p_reason:reason});
    const row=data?.[0];
    if(error||!row) return null;
    console.log("[invoice] send key rotated",JSON.stringify({job:j.id,generation:row.new_generation,reason}));
    return {generation:row.new_generation,key:row.new_key};
  };
  const send=async(key:string)=>{
    if(emailGateway==="resend"){
      const response=await fetch("https://api.resend.com/emails",{method:"POST",
        headers:{Authorization:"Bearer "+Deno.env.get("RESEND_API_KEY"),"Content-Type":"application/json","Idempotency-Key":key},
        body:JSON.stringify({from:brand+" <"+sender+">",to:[j.billing.email],subject,text,
          attachments:[{filename:j.invoice_no+".pdf",content:doc.pdf_base64}]})});
      if(!response.ok){
        const body=await response.text();
        let code:string|null=null;try{code=JSON.parse(body)?.name??null;}catch{/* keep null */}
        throw Object.assign(new Error("mail_"+response.status),{status:response.status,code});
      }
      return await response.json();
    }
    return await sendLovableEmail({to:j.billing.email,from:brand+" <"+sender+">",sender_domain:senderDomain,subject,text,
      html,
      purpose:"transactional",label:"sales-invoice",idempotency_key:key},
      {apiKey:Deno.env.get("LOVABLE_API_KEY")!,sendUrl:Deno.env.get("LOVABLE_SEND_URL")});
  };
  return attemptDelivery(j,send,rotate);
}
Deno.serve(async req=>{
  const token=new URL(req.url).searchParams.get("document");
  if(req.method==="GET" && token && /^[0-9a-f-]{36}$/i.test(token)){
    const {data}=await db.from("rpj_invoice_documents").select("pdf_base64,created_at").eq("download_token",token).maybeSingle();
    if(!data||Date.parse(data.created_at)<Date.now()-90*86400000) return new Response(null,{status:404});
    const bytes=Uint8Array.from(atob(data.pdf_base64),c=>c.charCodeAt(0));
    return new Response(bytes,{headers:{"Content-Type":"application/pdf","Content-Disposition":"attachment; filename=invoice.pdf","Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex"}});
  }
  const key=req.headers.get("x-dispatch-key");
  if(req.method!=="POST"||!key) return new Response(null,{status:403});
  const {data:config}=await db.from("rpj_invoice_worker").select("dispatch_key").eq("singleton",true).single();
  if(!config || config.dispatch_key!==key) return new Response(null,{status:403});
  if(!Deno.env.get(emailGateway==="resend"?"RESEND_API_KEY":"LOVABLE_API_KEY")) return new Response(null,{status:503});
  for(let i=0;i<8;i++){
    const {data,error}=await db.rpc("claim_rpj_invoice");
    if(error) return new Response(null,{status:503});
    const j=data?.[0];if(!j) break;
    try{
      const out=await deliver(j);
      const at=new Date().toISOString();
      if(out.status==="accepted"){
        const {error:save}=await db.from("rpj_invoice_jobs").update({sent_at:at,accepted_at:at,provider_message:out.providerId,
          send_key:out.key,send_generation:out.generation,last_error:null,locked_until:null}).eq("id",j.id).is("sent_at",null);
        console.log("[invoice] accepted",JSON.stringify({job:j.id,generation:out.generation,at}));
        if(save) console.error("[invoice] accepted but not recorded; next attempt reuses the same key");
      }else if(out.status==="suppressed"){
        await db.from("rpj_invoice_jobs").update({last_error:"suppressed_"+out.reason,locked_until:null,next_attempt:"infinity"}).eq("id",j.id).is("sent_at",null);
      }else{
        console.error("[invoice] delivery not accepted",JSON.stringify({job:j.id,generation:out.generation,reason:out.reason}));
        await db.from("rpj_invoice_jobs").update({last_error:out.reason.slice(0,64),locked_until:null,
          next_attempt:new Date(Date.now()+900000).toISOString()}).eq("id",j.id).is("sent_at",null);
      }
    }catch(e){
      console.error("[invoice] delivery failed", e instanceof Error ? e.message.slice(0,160) : "unknown");
      await db.from("rpj_invoice_jobs").update({last_error:"dispatch_failed",locked_until:null,next_attempt:new Date(Date.now()+900000).toISOString()}).eq("id",j.id).is("sent_at",null);
    }
  }
  await db.rpc("rpj_invoice_retry_sync");
  return new Response(null,{status:204});
});
