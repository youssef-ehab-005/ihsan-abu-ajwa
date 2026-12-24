let SUPABASE_URL=(process.env.SUPABASE_URL||"").trim();
while (SUPABASE_URL.startsWith("-") || SUPABASE_URL.startsWith("–") || SUPABASE_URL.startsWith("—")) SUPABASE_URL=SUPABASE_URL.slice(1).trimStart();
while (SUPABASE_URL.endsWith("/")) SUPABASE_URL=SUPABASE_URL.slice(0,-1);
const SUPABASE_SECRET_KEY=process.env.SUPABASE_SECRET_KEY;
const BUCKET="Lesson-files";
const MAX_SIZE=8*1024*1024;
const TYPES=new Set(["application/pdf","application/msword","application/vnd.openxmlformats-officedocument.wordprocessingml.document","image/jpeg","image/png","image/webp"]);
async function getFirebaseUser(req){
 const header=req.headers.authorization||"";const token=header.startsWith("Bearer ")?header.slice(7):"";if(!token)return null;
 try{const parts=token.split(".");if(parts.length!==3)return null;const h=JSON.parse(Buffer.from(parts[0],"base64url").toString("utf8"));const claims=JSON.parse(Buffer.from(parts[1],"base64url").toString("utf8"));if(!h.kid||h.alg!=="RS256")return null;
 const cr=await fetch("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com");if(!cr.ok)return null;const jwks=await cr.json();const jwk=(jwks.keys||[]).find(k=>k.kid===h.kid);if(!jwk)return null;const key=require("crypto").createPublicKey({key:jwk,format:"jwk"});const valid=require("crypto").verify("RSA-SHA256",Buffer.from(parts[0]+"."+parts[1]),key,Buffer.from(parts[2],"base64url"));const now=Math.floor(Date.now()/1000);const project=process.env.FIREBASE_PROJECT_ID||"ihsan-abu-ajwa";
 if(!valid||claims.aud!==project||claims.iss!==`https://securetoken.google.com/${project}`||!claims.sub||claims.sub.length>128||!claims.exp||claims.exp<=now||!claims.iat||claims.iat>now+60)return null;return {uid:claims.sub,token};}catch(e){console.error("Firebase token verification failed",e.message);return null}
}
async function firestoreDoc(path,token){const r=await fetch(`https://firestore.googleapis.com/v1/projects/${process.env.FIREBASE_PROJECT_ID||"ihsan-abu-ajwa"}/databases/(default)/documents/${path}`,{headers:{Authorization:"Bearer "+token}});if(r.status===404)return null;if(!r.ok){console.error("Firestore lookup failed",r.status,await r.text());throw new Error("firestore_lookup_failed")}return r.json()}
async function isAdmin(user){return !!(await firestoreDoc("admins/"+encodeURIComponent(user.uid),user.token))}
function safePath(path,id){return /^[A-Za-z0-9_-]{1,128}$/.test(id)&&!!path&&!path.includes("..")&&!path.startsWith("/")&&path.startsWith(id+"/")&&path.split("/").length===2}
module.exports=async function handler(req,res){
 if(req.method!=="POST")return res.status(405).json({error:"method_not_allowed"});
 if(!SUPABASE_URL||!SUPABASE_SECRET_KEY)return res.status(500).json({error:"storage_not_configured"});
 try{new URL(SUPABASE_URL)}catch{return res.status(500).json({error:"invalid_supabase_url",detail:"Check SUPABASE_URL in Vercel. It must start with https:// and contain no leading dash or spaces."})}
 const user=await getFirebaseUser(req);if(!user)return res.status(401).json({error:"unauthorized"});
 try{
  const raw=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>64*1024)return res.status(413).json({error:"request_too_large"});raw.push(chunk)}
  let data={};try{data=JSON.parse(Buffer.concat(raw).toString("utf8")||"{}")}catch{return res.status(400).json({error:"invalid_json"})}
  const action=String(data.action||""),id=String(data.lessonId||"");
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(id))return res.status(400).json({error:"invalid_lesson"});
  if(action==="create-upload"){
   if(!(await isAdmin(user)))return res.status(403).json({error:"admin_only"});
   const type=String(data.fileType||"").toLowerCase(),fileSize=Number(data.fileSize||0);
   if(!TYPES.has(type))return res.status(415).json({error:"unsupported_file_type"});
   if(!Number.isFinite(fileSize)||fileSize<=0||fileSize>MAX_SIZE)return res.status(413).json({error:"file_too_large"});
   const ext=type==="application/pdf"?"pdf":type==="application/msword"?"doc":type==="application/vnd.openxmlformats-officedocument.wordprocessingml.document"?"docx":type.split("/")[1].replace("jpeg","jpg");
   const path=id+"/"+Date.now()+"-"+require("crypto").randomUUID()+"."+ext;
   const encoded=path.split("/").map(encodeURIComponent).join("/");
   const signed=await fetch(SUPABASE_URL+"/storage/v1/object/upload/sign/"+BUCKET+"/"+encoded,{method:"POST",headers:{apikey:SUPABASE_SECRET_KEY,"Content-Type":"application/json"},body:"{}"});
   if(!signed.ok){const detail=await signed.text();console.error("Create lesson signed upload URL failed",signed.status,detail);return res.status(502).json({error:"signed_upload_url_failed",detail:detail.slice(0,300)})}
   const result=await signed.json();
   // Supabase returns a URL relative to the Storage API base ("/object/upload/sign/...").
   // Match the official SDK behavior: project URL + "/storage/v1" + returned URL.
   const returnedUrl=String(result.url||"").trim();
   if(!returnedUrl)return res.status(502).json({error:"signed_upload_url_missing",detail:"Supabase did not return a signed upload URL."});
   let signedUrl;
   try{
    const storageBase=SUPABASE_URL+"/storage/v1";
    const isAbsolute=returnedUrl.startsWith("https://")||returnedUrl.startsWith("http://");
    const relativeUrl=returnedUrl.startsWith("/")?returnedUrl:"/"+returnedUrl;
    signedUrl=isAbsolute?new URL(returnedUrl).toString():new URL(storageBase+relativeUrl).toString();
   }catch(parseError){
    console.error("Invalid Supabase signed upload URL",JSON.stringify({returnedUrl,projectUrl:SUPABASE_URL}),parseError.message);
    return res.status(502).json({error:"invalid_signed_upload_url",detail:"Supabase returned an invalid signed upload URL."});
   }
   const token=new URL(signedUrl).searchParams.get("token");
   if(!token)return res.status(502).json({error:"signed_upload_token_missing"});
   return res.status(200).json({path,signedUrl});
  }
  const path=String(data.path||"");if(!safePath(path,id))return res.status(400).json({error:"invalid_path"});
  const lesson=await firestoreDoc("lessonsPrivate/"+encodeURIComponent(id),user.token);if(!lesson)return res.status(404).json({error:"lesson_not_found"});
  const fields=lesson.fields||{},savedPath=fields.filePath?.stringValue||"",courseId=fields.courseId?.stringValue||"";
  if(action==="delete"){
   if(!(await isAdmin(user)))return res.status(403).json({error:"admin_only"});if(savedPath!==path)return res.status(409).json({error:"file_path_mismatch"});
   const del=await fetch(SUPABASE_URL+"/storage/v1/object/"+BUCKET+"/"+path.split("/").map(encodeURIComponent).join("/"),{method:"DELETE",headers:{apikey:SUPABASE_SECRET_KEY}});
   if(!del.ok&&del.status!==404){const detail=await del.text();console.error("Lesson file delete failed",del.status,detail);return res.status(502).json({error:"delete_failed",detail:detail.slice(0,250)})}
   return res.status(200).json({ok:true});
  }
  if(action==="sign"){
   if(savedPath!==path)return res.status(404).json({error:"file_not_found"});let allowed=await isAdmin(user);
   if(!allowed&&courseId){const ent=await firestoreDoc("entitlements/"+encodeURIComponent(user.uid+"_"+courseId),user.token);allowed=!!ent}
   if(!allowed)return res.status(403).json({error:"course_access_required"});
   const signed=await fetch(SUPABASE_URL+"/storage/v1/object/sign/"+BUCKET+"/"+path.split("/").map(encodeURIComponent).join("/"),{method:"POST",headers:{apikey:SUPABASE_SECRET_KEY,"Content-Type":"application/json"},body:JSON.stringify({expiresIn:600})});
   if(!signed.ok){const detail=await signed.text();console.error("Lesson signed URL failed",signed.status,detail);return res.status(502).json({error:"signed_url_failed",detail:detail.slice(0,250)})}
   const result=await signed.json();let signedURL=result.signedURL||result.signedUrl;if(!signedURL)return res.status(502).json({error:"signed_url_missing"});
   if(!signedURL.startsWith("http"))signedURL=SUPABASE_URL+(signedURL.startsWith("/storage/v1")?signedURL:"/storage/v1"+signedURL);
   return res.status(200).json({url:signedURL});
  }
  return res.status(400).json({error:"invalid_action"});
 }catch(e){console.error("Lesson file API error",e);return res.status(500).json({error:e.message||"lesson_file_operation_failed"})}
};
module.exports.config={api:{bodyParser:false}};
