const SUPABASE_URL=process.env.SUPABASE_URL;
const SUPABASE_SECRET_KEY=process.env.SUPABASE_SECRET_KEY;
const BUCKET="Lesson-files";
const MAX_SIZE=8*1024*1024;
const TYPES=new Set(["application/pdf","application/msword","application/vnd.openxmlformats-officedocument.wordprocessingml.document","image/jpeg","image/png","image/webp"]);
async function getFirebaseUser(req){
 const header=req.headers.authorization||"";const token=header.startsWith("Bearer ")?header.slice(7):"";if(!token)return null;
 try{const parts=token.split(".");if(parts.length!==3)return null;const h=JSON.parse(Buffer.from(parts[0],"base64url").toString("utf8"));const claims=JSON.parse(Buffer.from(parts[1],"base64url").toString("utf8"));if(!h.kid||h.alg!=="RS256")return null;
 const cr=await fetch("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com");if(!cr.ok)return null;const jwks=await cr.json();const jwk=(jwks.keys||[]).find(k=>k.kid===h.kid);if(!jwk)return null;const key=require("crypto").createPublicKey({key:jwk,format:"jwk"});const valid=require("crypto").verify("RSA-SHA256",Buffer.from(parts[0]+"."+parts[1]),key,Buffer.from(parts[2],"base64url"));const now=Math.floor(Date.now()/1000);
 if(!valid||claims.aud!==(process.env.FIREBASE_PROJECT_ID || "ihsan-abu-ajwa")||claims.iss!==`https://securetoken.google.com/${process.env.FIREBASE_PROJECT_ID || "ihsan-abu-ajwa"}`||!claims.sub||claims.sub.length>128||!claims.exp||claims.exp<=now||!claims.iat||claims.iat>now+60)return null;return {uid:claims.sub,token};}catch(e){console.error("Firebase token verification failed",e.message);return null}
}
async function firestoreDoc(path,token){const r=await fetch(`https://firestore.googleapis.com/v1/projects/${process.env.FIREBASE_PROJECT_ID || "ihsan-abu-ajwa"}/databases/(default)/documents/${path}`,{headers:{Authorization:"Bearer "+token}});if(r.status===404)return null;if(!r.ok)throw new Error("firestore_lookup_failed");return r.json()}
async function isAdmin(user){return !!(await firestoreDoc("admins/"+encodeURIComponent(user.uid),user.token));}
async function storageRequest(method,path,body,contentType){const url=SUPABASE_URL+"/storage/v1/object/"+(method==="POST"&&body&&contentType==="application/json"?"sign/":"")+BUCKET+"/"+path.split("/").map(encodeURIComponent).join("/");const headers={apikey:SUPABASE_SECRET_KEY};if(contentType)headers["Content-Type"]=contentType;if(method==="POST"&&contentType==="application/json")body=JSON.stringify(body);return fetch(url,{method,headers,body});}
async function readBody(req){const chunks=[];let n=0;for await(const c of req){n+=c.length;if(n>MAX_SIZE+4096)throw new Error("file_too_large");chunks.push(c)}return Buffer.concat(chunks)}
module.exports=async function handler(req,res){
 if(req.method!=="POST")return res.status(405).json({error:"method_not_allowed"});if(!SUPABASE_URL||!SUPABASE_SECRET_KEY)return res.status(500).json({error:"storage_not_configured"});
 const user=await getFirebaseUser(req);if(!user)return res.status(401).json({error:"unauthorized"});
 try{
  const url=new URL(req.url,"https://localhost");const lessonId=String(url.searchParams.get("lessonId")||"");
  if(req.headers["content-type"]&&req.headers["content-type"]!=="application/json"){
   if(!/^[A-Za-z0-9_-]{1,128}$/.test(lessonId))return res.status(400).json({error:"invalid_lesson"});if(!(await isAdmin(user)))return res.status(403).json({error:"admin_only"});
   const type=String(req.headers["content-type"]).split(";")[0].toLowerCase();if(!TYPES.has(type))return res.status(415).json({error:"unsupported_file_type"});
   const declared=Number(req.headers["content-length"]||0);if(declared>MAX_SIZE)return res.status(413).json({error:"file_too_large"});const bytes=await readBody(req);if(!bytes.length)return res.status(400).json({error:"empty_file"});
   const ext=type==="application/pdf"?"pdf":type==="application/msword"?"doc":type==="application/vnd.openxmlformats-officedocument.wordprocessingml.document"?"docx":type.split("/")[1].replace("jpeg","jpg");const path=lessonId+"/"+Date.now()+"-"+require("crypto").randomUUID()+"."+ext;
   const up=await fetch(SUPABASE_URL+"/storage/v1/object/"+BUCKET+"/"+path.split("/").map(encodeURIComponent).join("/"),{method:"POST",headers:{apikey:SUPABASE_SECRET_KEY,"Content-Type":type,"x-upsert":"false"},body:bytes});if(!up.ok){const detail=await up.text();console.error("Lesson file upload failed",up.status,detail);return res.status(502).json({error:"supabase_upload_failed",detail:detail.slice(0,250)})}return res.status(200).json({path});
  }
  const raw=await readBody(req);let data={};try{data=JSON.parse(raw.toString("utf8")||"{}")}catch{return res.status(400).json({error:"invalid_json"})}
  const action=data.action,path=String(data.path||""),id=String(data.lessonId||"");if(!/^[A-Za-z0-9_-]{1,128}$/.test(id)||!path||path.includes("..")||path.startsWith("/")||!path.startsWith(id+"/")||path.split("/").length!==2)return res.status(400).json({error:"invalid_path"});
  const lesson=await firestoreDoc("lessonsPrivate/"+encodeURIComponent(id),user.token);if(!lesson)return res.status(404).json({error:"lesson_not_found"});const fields=lesson.fields||{};const savedPath=fields.filePath?.stringValue||"";const courseId=fields.courseId?.stringValue||"";
  if(action==="delete"){if(!(await isAdmin(user)))return res.status(403).json({error:"admin_only"});if(savedPath!==path)return res.status(409).json({error:"file_path_mismatch"});const del=await fetch(SUPABASE_URL+"/storage/v1/object/"+BUCKET+"/"+path.split("/").map(encodeURIComponent).join("/"),{method:"DELETE",headers:{apikey:SUPABASE_SECRET_KEY}});if(!del.ok&&del.status!==404){console.error("Lesson file delete failed",del.status,await del.text());return res.status(502).json({error:"delete_failed"})}return res.status(200).json({ok:true})}
  if(action==="sign"){if(savedPath!==path)return res.status(404).json({error:"file_not_found"});let allowed=await isAdmin(user);if(!allowed&&courseId){const ent=await firestoreDoc("entitlements/"+encodeURIComponent(user.uid+"_"+courseId),user.token);allowed=!!ent}if(!allowed)return res.status(403).json({error:"course_access_required"});const signed=await fetch(SUPABASE_URL+"/storage/v1/object/sign/"+BUCKET+"/"+path.split("/").map(encodeURIComponent).join("/"),{method:"POST",headers:{apikey:SUPABASE_SECRET_KEY,"Content-Type":"application/json"},body:JSON.stringify({expiresIn:600})});if(!signed.ok){console.error("Lesson signed URL failed",signed.status,await signed.text());return res.status(502).json({error:"signed_url_failed"})}const result=await signed.json();let signedURL=result.signedURL||result.signedUrl;if(!signedURL)return res.status(502).json({error:"signed_url_missing"});if(!signedURL.startsWith("http"))signedURL=SUPABASE_URL+(signedURL.startsWith("/storage/v1")?signedURL:"/storage/v1"+signedURL);return res.status(200).json({url:signedURL})}
  return res.status(400).json({error:"invalid_action"});
 }catch(e){console.error("Lesson file API error",e);return res.status(e.message==="file_too_large"?413:500).json({error:e.message==="file_too_large"?"file_too_large":"lesson_file_operation_failed"})}
};
module.exports.config={api:{bodyParser:false}};
