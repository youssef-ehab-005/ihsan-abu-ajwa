import { auth, db, collection, getDocs, onAuthStateChanged } from "./firebase-client.js";
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function api(action, data={}) {
  const token = await auth.currentUser.getIdToken(true);
  const r = await fetch("/api/exams", {method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({action,...data})});
  const x = await r.json().catch(()=>({}));
  if (!r.ok) throw new Error(x.error || "تعذر تنفيذ العملية");
  return x;
}
async function loadExamCourses() {
  const s = await getDocs(collection(db,"courses"));
  $("examCourse").innerHTML = s.docs.map(d => '<option value="'+esc(d.id)+'">'+esc(d.data().title || d.id)+'</option>').join("");
}
function parseQuestions() {
  let q; try { q=JSON.parse($("examQuestions").value); } catch { throw new Error("صيغة الأسئلة JSON غير صحيحة."); }
  return q;
}
$("examForm").onsubmit = async e => {
  e.preventDefault();
  const msg=$("examMessage"); msg.textContent="جارٍ إنشاء الامتحان...";
  try {
    const x=await api("admin-create",{title:$("examTitle").value.trim(),courseId:$("examCourse").value,durationMinutes:Number($("examDuration").value),maxAttempts:Number($("examAttempts").value),startAt:$("examStart").value ? new Date($("examStart").value).toISOString() : null,endAt:$("examEnd").value ? new Date($("examEnd").value).toISOString() : null,published:$("examPublished").checked,questions:parseQuestions()});
    msg.textContent="تم إنشاء الامتحان بنجاح. رقم الامتحان: "+x.examId;
    e.target.reset(); $("examAttempts").value="1"; $("examDuration").value="30"; $("examPublished").checked=true;
    loadExams();
  } catch(err) { msg.textContent="تعذر إنشاء الامتحان: "+err.message; }
};
async function loadExams() {
  $("examList").textContent="جارٍ تحميل الامتحانات...";
  try {
    const x=await api("admin-list");
    $("examList").innerHTML=x.exams.map(ex=>'<div class="row"><b>'+esc(ex.title)+'</b><p>'+esc(ex.courseId)+' • '+ex.questionCount+' سؤال • '+ex.durationMinutes+' دقيقة • '+(ex.published?'منشور':'مخفي')+'</p><button class="btn outline" data-toggle="'+esc(ex.id)+'" data-published="'+(!ex.published)+'">'+(ex.published?'إيقاف النشر':'نشر')+'</button> <button class="btn outline" data-results="'+esc(ex.id)+'">عرض النتائج</button><div id="results-'+esc(ex.id)+'"></div></div>').join("") || "لا توجد امتحانات بعد.";
    $("examList").querySelectorAll("[data-toggle]").forEach(b=>b.onclick=async()=>{try{await api("admin-toggle",{examId:b.dataset.toggle,published:b.dataset.published==="true"});loadExams()}catch(e){alert(e.message)}});
    $("examList").querySelectorAll("[data-results]").forEach(b=>b.onclick=async()=>{const box=$("results-"+b.dataset.results);box.textContent="جارٍ تحميل النتائج...";try{const r=await api("admin-results",{examId:b.dataset.results});box.innerHTML=r.results.map(v=>'<p>'+esc(v.studentName)+' — '+v.score+'/'+v.totalPoints+' ('+Math.round(v.score/Math.max(1,v.totalPoints)*100)+'%)</p>').join("") || "لا توجد محاولات مكتملة."; }catch(e){box.textContent=e.message}});
  } catch(e) { $("examList").textContent="تعذر تحميل الامتحانات: "+e.message; }
}
$("refreshExams").onclick=loadExams;
onAuthStateChanged(auth, user => { if (user) { loadExamCourses().catch(e=>$("examMessage").textContent=e.message); loadExams(); } });
