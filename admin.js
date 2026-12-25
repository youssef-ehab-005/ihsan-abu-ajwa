import {auth,db,onAuthStateChanged,signInWithEmailAndPassword,signOut,collection,getDocs,doc,getDoc,setDoc,deleteDoc,query,where,updateDoc,serverTimestamp} from "./firebase-client.js";
const $=id=>document.getElementById(id);const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
$("adminLogout").onclick=async()=>{if(!auth.currentUser)return;try{await signOut(auth)}catch(err){alert("تعذر تسجيل الخروج: "+err.message)}};\n$("adminLoginForm").onsubmit=async e=>{e.preventDefault();try{await signInWithEmailAndPassword(auth,$("adminEmail").value,$("adminPassword").value)}catch(err){$("adminMessage").textContent="فشل الدخول: "+err.code}};
onAuthStateChanged(auth,async u=>{if(!u){$("adminLogin").classList.remove("hidden");$("adminApp").classList.add("hidden");return}const a=await getDoc(doc(db,"admins",u.uid));if(!a.exists()){$("adminMessage").textContent="الحساب ليس مديرًا.";await signOut(auth);return}$("adminLogin").classList.add("hidden");$("adminApp").classList.remove("hidden");loadSettings();loadCourses();loadLessonFiles();loadRequests();loadApprovedRequests()});
async function loadSettings(){const s=await getDoc(doc(db,"settings","payment"));if(s.exists()){const p=s.data();$("instapay").value=p.instapay||"";$("vodafone").value=p.vodafoneCash||"";$("instructions").value=p.instructions||""}}
$("savePayment").onclick=async()=>{try{await setDoc(doc(db,"settings","payment"),{instapay:$("instapay").value.trim(),vodafoneCash:$("vodafone").value.trim(),instructions:$("instructions").value.trim()},{merge:true});alert("تم حفظ الإعدادات")}catch(e){alert("تعذر الحفظ: "+e.message)}};
$("courseForm").onsubmit=async e=>{e.preventDefault();const id=String(Date.now());const c={title:$("courseTitle").value.trim(),stage:$("courseStage").value.trim(),grade:$("courseGrade").value.trim(),section:$("courseSection").value.trim(),description:$("courseDescription").value.trim(),price:Number($("coursePrice").value)||0};await setDoc(doc(db,"courses",id),c);e.target.reset();loadCourses()};
async function loadCourses(){const s=await getDocs(collection(db,"courses"));const cs=s.docs.map(d=>({id:d.id,...d.data()}));$("lessonCourse").innerHTML=cs.map(c=>'<option value="'+esc(c.id)+'">'+esc(c.title)+"</option>").join("");$("adminCourses").innerHTML=cs.map(c=>'<p class="row">'+esc(c.title)+" — "+Number(c.price||0)+' جنيه <button data-del="'+esc(c.id)+'">حذف</button></p>').join("")||"لا توجد كورسات";$("adminCourses").querySelectorAll("[data-del]").forEach(b=>b.onclick=async()=>{if(confirm("حذف الكورس؟")){await deleteDoc(doc(db,"courses",b.dataset.del));loadCourses()}})}

async function lessonFileRequest(action,{lessonId,path,...extra}={}){
 const token=await auth.currentUser.getIdToken(true);
 const response=await fetch("/api/lesson-file",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({action,lessonId,path,...extra})});
 const result=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(result.detail||result.error||"تعذر تنفيذ العملية على ملف الدرس");return result;
}
async function putLessonFile(lessonId,file){
 if(!file)return null;
 const ok=["application/pdf","application/msword","application/vnd.openxmlformats-officedocument.wordprocessingml.document","image/jpeg","image/png","image/webp"];
 if(!ok.includes(file.type))throw new Error("نوع الملف غير مدعوم. استخدم PDF أو Word أو صورة.");
 if(file.size>8*1024*1024)throw new Error("الحد الأقصى 8 ميجابايت.");
 const signed=await lessonFileRequest("create-upload",{lessonId,fileType:file.type,fileSize:file.size});
 const uploaded=await fetch(signed.signedUrl,{method:"PUT",headers:{"Content-Type":file.type},body:file});
 if(!uploaded.ok){const detail=await uploaded.text();console.error("Direct lesson upload failed",uploaded.status,detail);throw new Error("فشل رفع الملف إلى التخزين ("+uploaded.status+"): "+detail.slice(0,180))}
 return {filePath:signed.path,fileName:file.name,fileType:file.type,fileSize:file.size};
}
$("lessonForm").onsubmit=async e=>{
 e.preventDefault();const id=String(Date.now()),courseId=$("lessonCourse").value,url=$("lessonUrl").value.trim();
 if(!/(youtube\.com\/(watch\?v=|embed\/|shorts\/)|youtu\.be\/)/i.test(url)){alert("أدخل رابط YouTube صحيحًا");return}
 try{const attachment=await putLessonFile(id,$("lessonFile").files[0]);await setDoc(doc(db,"lessonsPublic",id),{courseId,title:$("lessonTitle").value.trim(),description:$("lessonDescription").value.trim()});await setDoc(doc(db,"lessonsPrivate",id),{courseId,videoUrl:url,...(attachment||{})});e.target.reset();alert("تم حفظ الدرس"+(attachment?" مع الملف":""));loadLessonFiles()}catch(err){alert("تعذر حفظ الدرس: "+err.message)}
};
async function loadLessonFiles(){
 try{
  const [pub,priv]=await Promise.all([getDocs(collection(db,"lessonsPublic")),getDocs(collection(db,"lessonsPrivate"))]);
  const privateById=new Map(priv.docs.map(d=>[d.id,d.data()]));
  $("lessonFiles").innerHTML=pub.docs.map(d=>{const p=privateById.get(d.id)||{};return '<div class="row"><b>'+esc(d.data().title||"درس")+'</b><p>'+(p.fileName?"📎 "+esc(p.fileName)+" ("+(Number(p.fileSize||0)/1048576).toFixed(2)+" MB)":"لا يوجد ملف مرفق")+'</p>'+(p.filePath?'<p><button class="btn outline" data-remove-lesson-file="'+esc(d.id)+'">حذف الملف المرفق</button></p>':"")+'<label>رفع أو استبدال الملف<input type="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp" data-upload-lesson="'+esc(d.id)+'"></label><p><button class="btn danger" data-delete-lesson="'+esc(d.id)+'">حذف الدرس بالكامل</button></p></div>'}).join("")||"لا توجد دروس.";
  $("lessonFiles").querySelectorAll("[data-upload-lesson]").forEach(input=>input.onchange=async()=>{const file=input.files[0];if(!file)return;try{const id=input.dataset.uploadLesson,p=privateById.get(id)||{},f=await putLessonFile(id,file);if(p.filePath)await lessonFileRequest("delete",{lessonId:id,path:p.filePath});await updateDoc(doc(db,"lessonsPrivate",id),f);alert("تم رفع الملف.");loadLessonFiles()}catch(err){alert("تعذر رفع الملف: "+err.message)}});
  $("lessonFiles").querySelectorAll("[data-remove-lesson-file]").forEach(btn=>btn.onclick=async()=>{if(!confirm("حذف ملف الدرس؟"))return;try{const p=privateById.get(btn.dataset.removeLessonFile);if(p?.filePath)await lessonFileRequest("delete",{lessonId:btn.dataset.removeLessonFile,path:p.filePath});await updateDoc(doc(db,"lessonsPrivate",btn.dataset.removeLessonFile),{filePath:"",fileName:"",fileType:"",fileSize:0});loadLessonFiles()}catch(err){alert("تعذر حذف الملف: "+err.message)}});
  $("lessonFiles").querySelectorAll("[data-delete-lesson]").forEach(btn=>btn.onclick=async()=>{
   if(!confirm("سيتم حذف الدرس بالكامل والفيديو والملف المرفق إن وجد. هل تريد المتابعة؟"))return;
   const id=btn.dataset.deleteLesson,p=privateById.get(id)||{};
   try{
    if(p.filePath)await lessonFileRequest("delete",{lessonId:id,path:p.filePath});
    await Promise.all([deleteDoc(doc(db,"lessonsPublic",id)),deleteDoc(doc(db,"lessonsPrivate",id))]);
    alert("تم حذف الدرس بالكامل.");
    loadLessonFiles();
   }catch(err){alert("تعذر حذف الدرس: "+err.message)}
  });
 }catch(err){$("lessonFiles").textContent="تعذر تحميل الدروس: "+err.message}
}
$("refreshLessonFiles").onclick=loadLessonFiles;
$("refreshRequests").onclick=loadRequests;

$("refreshApprovedRequests").onclick=loadApprovedRequests;
async function loadApprovedRequests(){
 const s=await getDocs(query(collection(db,"paymentRequests"),where("status","==","approved")));
 if(s.empty){$("approvedRequests").textContent="لا توجد طلبات دفع مؤكدة حتى الآن.";return}
 $("approvedRequests").innerHTML=s.docs.map(d=>{
  const x=d.data();
  return '<div class="row"><b>'+esc(x.email||x.uid)+'</b> — '+esc(x.courseTitle)+' — '+Number(x.amount||0)+' جنيه <span class="pill">تم التأكيد</span> <a href="#" data-approved-receipt="'+esc(x.receiptPath||"")+'">عرض صورة الإيصال</a> <button data-delete-approved="'+d.id+'">حذف</button></div>';
 }).join("");
 $("approvedRequests").querySelectorAll("[data-approved-receipt]").forEach(a=>a.onclick=async e=>{
  e.preventDefault();a.textContent="جارٍ فتح الإيصال...";
  try{
   const token=await auth.currentUser.getIdToken(true);
   const response=await fetch("/api/receipt-url",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({path:a.dataset.approvedReceipt})});
   const result=await response.json();if(!response.ok)throw new Error(result.error||"تعذر فتح الإيصال");
   const preview=document.createElement("img");preview.src=result.url;preview.alt="إيصال الدفع";preview.style.cssText="display:block;max-width:100%;max-height:420px;object-fit:contain;margin:14px 0;border:1px solid #e5eee9;border-radius:12px;background:#fff";a.parentElement.appendChild(preview);a.textContent="تم عرض الإيصال";
  }catch(err){a.textContent="إعادة المحاولة";alert("تعذر فتح الإيصال: "+err.message)}
 });
 $("approvedRequests").querySelectorAll("[data-delete-approved]").forEach(b=>b.onclick=async()=>{
  if(!confirm("هل تريد حذف طلب الدفع المؤكد نهائيًا؟"))return;
  try{await deleteDoc(doc(db,"paymentRequests",b.dataset.deleteApproved));loadApprovedRequests()}
  catch(err){alert("تعذر حذف الطلب: "+err.message)}
 });
}

async function loadRequests(){const s=await getDocs(query(collection(db,"paymentRequests"),where("status","==","pending")));if(s.empty){$("requests").textContent="لا توجد طلبات معلقة.";return}$("requests").innerHTML=s.docs.map(d=>{const x=d.data();return '<div class="row"><b>'+esc(x.email||x.uid)+"</b> — "+esc(x.courseTitle)+" — "+Number(x.amount||0)+' جنيه <a href="#" data-receipt="'+esc(x.receiptPath||"")+'">عرض الإيصال</a> <button data-delete-request="'+d.id+'">حذف الطلب</button> <button data-approve="'+d.id+'">اعتماد بعد التحقق</button></div>'}).join("");$("requests").querySelectorAll("[data-receipt]").forEach(a=>a.onclick=async e=>{if(a.dataset.ready==="true")return;e.preventDefault();a.textContent="جارٍ تجهيز الإيصال...";a.style.pointerEvents="none";try{const token=await auth.currentUser.getIdToken(true);const response=await fetch("/api/receipt-url",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({path:a.dataset.receipt})});const result=await response.json();if(!response.ok)throw new Error(result.error||"تعذر إنشاء رابط الإيصال");a.href=result.url;a.target="_blank";a.rel="noopener noreferrer";a.dataset.ready="true";a.textContent="اضغط هنا لفتح الإيصال";a.style.pointerEvents="auto";a.style.color="#087f5b";a.style.fontWeight="bold"}catch(err){a.textContent="إعادة محاولة عرض الإيصال";a.style.pointerEvents="auto";alert("تعذر تجهيز الإيصال: "+err.message)}});$("requests").querySelectorAll("[data-approve]").forEach(b=>b.onclick=async()=>{if(!confirm("تأكدت من وصول المبلغ بالفعل؟"))return;try{const reqRef=doc(db,"paymentRequests",b.dataset.approve);const snap=await getDoc(reqRef);if(!snap.exists()||snap.data().status!=="pending")throw new Error("الطلب غير موجود أو تمت مراجعته");const p=snap.data();await setDoc(doc(db,"entitlements",p.uid+"_"+p.courseId),{uid:p.uid,courseId:p.courseId,requestId:b.dataset.approve,grantedAt:serverTimestamp()});await updateDoc(reqRef,{status:"approved",reviewedAt:serverTimestamp(),reviewedBy:auth.currentUser.uid});alert("تم اعتماد الدفع ومنح صلاحية الكورس");loadRequests()}catch(err){alert("فشل الاعتماد: "+err.message)}});$("requests").querySelectorAll("[data-delete-request]").forEach(b=>b.onclick=async()=>{if(!confirm("هل تريد حذف طلب الدفع هذا نهائيًا؟"))return;try{await deleteDoc(doc(db,"paymentRequests",b.dataset.deleteRequest));loadRequests()}catch(err){alert("تعذر حذف الطلب: "+err.message)}})}
