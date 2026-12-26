import {auth,db,onAuthStateChanged,signInWithEmailAndPassword,createUserWithEmailAndPassword,signInWithPopup,GoogleAuthProvider,signInWithRedirect,getRedirectResult,signOut,updateProfile,updateEmail,updatePassword,EmailAuthProvider,reauthenticateWithCredential,sendPasswordResetEmail,setDoc,collection,getDocs,doc,getDoc,addDoc,query,where,serverTimestamp} from "./firebase-client.js";
const $=id=>document.getElementById(id);let courses=[],lessons=[],payment={},selectedStage="",selectedGrade="";
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function load(){try{const r=await Promise.all([getDocs(collection(db,"courses")),getDocs(collection(db,"lessonsPublic")),getDoc(doc(db,"settings","payment"))]);courses=r[0].docs.map(d=>({id:d.id,...d.data()})).filter(c=>{const stage=String(c.stage||"").replace(/[أإآ]/g,"ا");const subject=String(c.subject||c.section||"").replace(/[أإآ]/g,"ا");return (stage.includes("اعدادي")||stage.includes("ثانوي"))&&subject.includes("فرنس")});lessons=r[1].docs.map(d=>({id:d.id,...d.data()}));payment=r[2].exists()?r[2].data():{};render()}catch(e){console.error(e);$("courseGrid").textContent="تعذر تحميل الكورسات. راجع إعداد Firestore."}}
function render(){const visible=courses.filter(c=>(!selectedStage||String(c.stage||"").includes(selectedStage))&&(!selectedGrade||String(c.grade||"").replace(/[أإآ]/g,"ا").includes(selectedGrade.replace(/[أإآ]/g,"ا"))));$("courseGrid").innerHTML=visible.length?visible.map(c=>'<article class="card"><span class="muted">'+esc(c.stage)+' · '+esc(c.grade)+'</span><h3>'+esc(c.title)+'</h3><p>'+esc(c.description||"")+'</p><b>'+Number(c.price||0)+' جنيه</b><p><button data-course="'+esc(c.id)+'">عرض الكورس</button></p></article>').join(""):"لا توجد كورسات لهذا الصف حاليًا."}
function ytId(url){try{const u=new URL(url);if(u.hostname.includes("youtu.be"))return u.pathname.slice(1);if(u.searchParams.get("v"))return u.searchParams.get("v");const m=u.pathname.match(/\/(?:embed|shorts)\/([^/]+)/);return m?m[1]:""}catch{return ""}}
$("courseGrid").addEventListener("click",async e=>{const b=e.target.closest("[data-course]");if(!b)return;const c=courses.find(x=>x.id===b.dataset.course);if(!c)return;const user=auth.currentUser;let owned=false;if(user){const q=await getDocs(query(collection(db,"entitlements"),where("uid","==",user.uid),where("courseId","==",c.id)));owned=!q.empty}
let html="<h2>"+esc(c.title)+"</h2><p>"+esc(c.description||"")+"</p><b>السعر: "+Number(c.price||0)+" جنيه</b>";const ls=lessons.filter(l=>l.courseId===c.id);
if(owned){for(const l of ls){const p=await getDoc(doc(db,"lessonsPrivate",l.id));const data=p.exists()?p.data():{},id=ytId(data.videoUrl);let attachment="";if(data.filePath){try{const token=await auth.currentUser.getIdToken(true);const response=await fetch("/api/lesson-file",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({action:"sign",lessonId:l.id,path:data.filePath})});const result=await response.json();if(!response.ok)throw new Error(result.error||"تعذر فتح الملف");const fileUrl=result.url;attachment='<p><a class="btn outline" href="'+esc(fileUrl)+'" target="_blank" rel="noopener">📎 تحميل ملف الدرس: '+esc(data.fileName||"ملف الدرس")+'</a></p>'}catch(err){console.warn("تعذر تحميل ملف الدرس",err)}}html+='<div class="row"><b>'+esc(l.title)+'</b>'+(id?'<iframe class="video" src="https://www.youtube-nocookie.com/embed/'+encodeURIComponent(id)+'?controls=0&rel=0&playsinline=1" allowfullscreen></iframe>':"<p>الفيديو غير متاح.</p>")+attachment+"</div>"}}
else{html+='<p class="status">🔒 الدروس مقفولة حتى تأكيد الدفع.</p>';ls.forEach(l=>html+='<div class="row">🔒 '+esc(l.title)+"</div>");html+="<p>InstaPay: "+esc(payment.instapay||"غير محدد")+"</p><p>Vodafone Cash: "+esc(payment.vodafoneCash||"غير محدد")+"</p><p>"+esc(payment.instructions||"حوّل المبلغ وأرفق الإيصال للمراجعة.")+'</p><label>إيصال التحويل<input id="receipt" type="file" accept="image/*,application/pdf"></label><p id="receiptSize" class="status">حجم الإيصال: لم يتم اختيار ملف (الحد الأقصى 8 MB)</p><button id="sendRequest">إرسال طلب الدفع</button><p id="requestMessage"></p>'}
$("courseDetails").innerHTML=html;$("courseModal").classList.remove("hidden");window.dispatchEvent(new CustomEvent("course-opened",{detail:{courseId:c.id,owned}}));
$("receipt")?.addEventListener("change",()=>{const file=$("receipt").files[0];const info=$("receiptSize");if(!file){info.textContent="حجم الإيصال: لم يتم اختيار ملف (الحد الأقصى 8 MB)";return}const mb=file.size/(1024*1024);info.textContent="حجم الإيصال: "+mb.toFixed(2)+" MB من 8 MB"+(file.size>8*1024*1024?" — الملف أكبر من الحد المسموح، اختر ملفًا أصغر.":" — الحجم مناسب.");info.style.color=file.size>8*1024*1024?"#b42318":"#16845b";});
$("sendRequest")?.addEventListener("click",async()=>{if(!auth.currentUser){$("requestMessage").textContent="سجّل الدخول أولًا.";return}const file=$("receipt").files[0];if(!file){$("requestMessage").textContent="أرفق الإيصال أولًا.";return}if(file.size>8*1024*1024){$("requestMessage").textContent="الحد الأقصى 8 ميجابايت.";return}let stage="رفع إيصال التحويل";try{const token=await auth.currentUser.getIdToken();const upload=await fetch("/api/upload-receipt",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":file.type},body:file});const result=await upload.json();if(!upload.ok)throw new Error((result.error||"upload_failed")+(result.detail?": "+result.detail:""));stage="حفظ طلب الدفع في Firestore";await addDoc(collection(db,"paymentRequests"),{uid:auth.currentUser.uid,email:auth.currentUser.email,courseId:c.id,courseTitle:c.title,amount:Number(c.price||0),receiptPath:result.path,status:"pending",createdAt:serverTimestamp()});$("requestMessage").textContent="تم إرسال الطلب للمراجعة."}catch(err){console.error("Payment request error:",stage,err);$("requestMessage").textContent="فشل "+stage+" — "+(err.message||"راجع إعدادات الخدمة")}});
});
$("closeProfile").onclick=()=>$("profileModal").classList.add("hidden");$("closeModal").onclick=()=>$("authModal").classList.add("hidden");$("closeCourse").onclick=()=>$("courseModal").classList.add("hidden");
async function saveStudentProfile(user){
 await setDoc(doc(db,"studentProfiles",user.uid),{
  name:user.displayName||"",email:user.email||"",photoURL:user.photoURL||"",
  provider:user.providerData?.[0]?.providerId||"unknown",updatedAt:serverTimestamp()
 },{merge:true});
}
$("googleLoginButton").onclick=async()=>{
 const button=$("googleLoginButton"),message=$("message");
 button.disabled=true;message.textContent="جارٍ تسجيل الدخول بحساب Google...";
 try{
  const provider=new GoogleAuthProvider();
  provider.setCustomParameters({prompt:"select_account"});
  await signInWithRedirect(auth,provider);
  await saveStudentProfile(result.user);
  message.textContent="تم تسجيل الدخول بنجاح.";
  $("authModal").classList.add("hidden");
 }catch(err){
  console.error("Google sign-in failed:",err);
  message.textContent=err.code==="auth/popup-closed-by-user"?"تم إغلاق نافذة تسجيل الدخول.":"تعذر تسجيل الدخول بجوجل: "+(err.code||err.message);
 }finally{button.disabled=false}
};
$("authForm").onsubmit=async e=>{e.preventDefault();try{const result=await signInWithEmailAndPassword(auth,$("email").value,$("password").value);await saveStudentProfile(result.user);$("message").textContent="تم تسجيل الدخول";$("authModal").classList.add("hidden")}catch(err){$("message").textContent="تعذر الدخول: "+err.code}};
$("registerButton").onclick=async()=>{try{const result=await createUserWithEmailAndPassword(auth,$("email").value,$("password").value);await saveStudentProfile(result.user);$("message").textContent="تم إنشاء الحساب"}catch(err){$("message").textContent="تعذر إنشاء الحساب: "+err.code}};
$("accountButton").onclick=()=>{const menu=$("accountMenu");menu.classList.toggle("hidden");$("accountButton").setAttribute("aria-expanded",String(!menu.classList.contains("hidden")))};
$("loginAction").onclick=()=>{$("accountMenu").classList.add("hidden");$("authModal").classList.remove("hidden")};
$("logoutAction").onclick=async()=>{try{await signOut(auth);$("accountMenu").classList.add("hidden")}catch(err){alert("تعذر تسجيل الخروج: "+err.message)}};
$("profileAction").onclick=async()=>{const u=auth.currentUser;if(!u)return;$("accountMenu").classList.add("hidden");$("profileStatus").textContent="";$("profileName").value=u.displayName||"";$("profileEmailCurrent").value=u.email||"";$("profileEmailNew").value="";$("profileCurrentPassword").value="";$("profileNewPassword").value="";try{const p=await getDoc(doc(db,"studentProfiles",u.uid));$("profilePhone").value=p.exists()?(p.data().phone||""):""}catch(e){$("profilePhone").value=""}$("profileModal").classList.remove("hidden")};

$("profileForm").onsubmit=async e=>{e.preventDefault();const u=auth.currentUser;if(!u)return;const status=$("profileStatus");status.textContent="جارٍ حفظ البيانات...";try{const name=$("profileName").value.trim(),phone=$("profilePhone").value.trim(),newEmail=$("profileEmailNew").value.trim(),current=$("profileCurrentPassword").value,newPass=$("profileNewPassword").value;await updateProfile(u,{displayName:name});await setDoc(doc(db,"studentProfiles",u.uid),{name,phone,email:u.email||"",updatedAt:serverTimestamp()},{merge:true});if(newEmail||newPass){if(!current)throw new Error("اكتب كلمة المرور الحالية للتحقق قبل تغيير الإيميل أو كلمة المرور.");const credential=EmailAuthProvider.credential(u.email,current);await reauthenticateWithCredential(u,credential);if(newEmail)await updateEmail(u,newEmail);if(newPass)await updatePassword(u,newPass);await setDoc(doc(db,"studentProfiles",u.uid),{email:u.email||newEmail,updatedAt:serverTimestamp()},{merge:true});$("profileEmailCurrent").value=u.email||newEmail} $("accountName").textContent=name||u.email;$("accountButton").title=name||u.email;status.textContent="تم حفظ بيانات الحساب بنجاح."; $("profileCurrentPassword").value="";$("profileNewPassword").value="";$("profileEmailNew").value="";}catch(err){console.error(err);status.textContent="تعذر الحفظ: "+(err.code||err.message);}};
$("resetPasswordEmail").onclick=async()=>{const u=auth.currentUser;if(!u||!u.email)return;try{await sendPasswordResetEmail(auth,u.email);$("profileStatus").textContent="تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني."}catch(err){$("profileStatus").textContent="تعذر إرسال الرابط: "+err.message}};

getRedirectResult(auth).then(async result=>{
 if(result?.user){
  await saveStudentProfile(result.user);
  $("message").textContent="تم تسجيل الدخول باستخدام Google بنجاح.";
  $("authModal").classList.add("hidden");
 }
}).catch(err=>{
 console.error("Google redirect sign-in failed:",err);
 $("message").textContent="تعذر إكمال تسجيل الدخول بجوجل: "+(err.code||err.message);
});
onAuthStateChanged(auth,u=>{$("accountName").textContent=u?(u.displayName||u.email||"حساب الطالب"):"حساب الطالب";$("loginAction").classList.toggle("hidden",!!u);$("profileAction").classList.toggle("hidden",!u);$("logoutAction").classList.toggle("hidden",!u);$("accountButton").title=u?(u.displayName||u.email):"تسجيل الدخول أو إنشاء حساب";});
document.querySelectorAll("[data-stage]").forEach(b=>b.addEventListener("click",()=>{
 selectedStage=b.dataset.stage;selectedGrade="";
 const grades=selectedStage.includes("الإعدادية")?["الصف الأول الإعدادي","الصف الثاني الإعدادي","الصف الثالث الإعدادي"]:["الصف الأول الثانوي","الصف الثاني الثانوي","الصف الثالث الثانوي"];
 $("gradeTitle").textContent=selectedStage+" — اختار الصف";
 $("gradeOptions").innerHTML=grades.map(g=>'<button type="button" class="stage" data-grade="'+g+'"><div class="stage-icon">📚</div><h3>'+g+'</h3><p>عرض كورسات الصف</p></button>').join("");
 $("gradePicker").classList.remove("hidden");
 $("gradeOptions").querySelectorAll("[data-grade]").forEach(x=>x.addEventListener("click",()=>{
  selectedGrade=x.dataset.grade;$("courseGrid").scrollIntoView({behavior:"smooth",block:"start"});render();
  $("gradeTitle").textContent="كورسات "+selectedGrade;
 }));
 $("gradePicker").scrollIntoView({behavior:"smooth",block:"center"});
}));
$("changeStage").onclick=()=>{$("gradePicker").classList.add("hidden");selectedStage="";selectedGrade="";render()};
load();
