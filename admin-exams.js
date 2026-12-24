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
let questionCounter=0;
function addQuestion(){
 const id=++questionCounter;
 const card=document.createElement("div");card.className="question-card";card.dataset.questionId=id;
 card.innerHTML='<button type="button" class="remove-question btn outline">حذف السؤال</button><h4>السؤال '+id+'</h4><label>نص السؤال<textarea class="q-prompt" rows="2" required placeholder="اكتب السؤال هنا..."></textarea></label><div class="grid"><label>نوع السؤال<select class="q-type"><option value="mcq">اختيار من متعدد</option><option value="tf">صح أو خطأ</option></select></label><label>الدرجة<input class="q-points" type="number" min="1" max="100" value="1" required></label></div><div class="q-mcq"><label>الاختيارات — حدد الإجابة الصحيحة</label><div class="question-options">'+[0,1,2,3].map(i=>'<div class="correct-choice"><input type="radio" class="q-correct" name="correct-'+id+'" value="'+i+'" '+(i===0?'checked':'')+'><input class="q-option" data-option="'+i+'" placeholder="الاختيار '+(i+1)+'" '+(i<2?'required':'')+'></div>').join("")+'</div></div><div class="q-tf hidden"><label>الإجابة الصحيحة<select class="q-tf-answer"><option value="true">صح</option><option value="false">خطأ</option></select></label></div>';
 card.querySelector(".q-type").onchange=e=>{const mcq=e.target.value==="mcq";card.querySelector(".q-mcq").classList.toggle("hidden",!mcq);card.querySelector(".q-tf").classList.toggle("hidden",mcq);card.querySelectorAll(".q-option,.q-correct").forEach(x=>x.disabled=!mcq);};
 card.querySelector(".remove-question").onclick=()=>{card.remove();renumberQuestions();};
 $("examQuestionList").appendChild(card);renumberQuestions();
}
function renumberQuestions(){document.querySelectorAll("#examQuestionList .question-card h4").forEach((h,i)=>h.textContent="السؤال "+(i+1));}
function parseQuestions(){
 const cards=[...document.querySelectorAll("#examQuestionList .question-card")];
 if(!cards.length)throw new Error("أضف سؤالًا واحدًا على الأقل.");
 return cards.map((card,i)=>{
  const type=card.querySelector(".q-type").value,prompt=card.querySelector(".q-prompt").value.trim(),points=Number(card.querySelector(".q-points").value)||1;
  if(!prompt)throw new Error("اكتب نص السؤال رقم "+(i+1)+".");
  if(type==="tf")return {type:"tf",prompt,answer:card.querySelector(".q-tf-answer").value==="true",points};
  const inputs=[...card.querySelectorAll(".q-option")],options=inputs.map(x=>x.value.trim());
  if(options[0]===""||options[1]==="")throw new Error("اكتب اختيارين على الأقل للسؤال "+(i+1)+".");
  const correct=card.querySelector(".q-correct:checked");
  if(!correct||!options[Number(correct.value)])throw new Error("حدد إجابة صحيحة موجودة للسؤال "+(i+1)+".");
  const filtered=options.filter(Boolean),originalIndex=Number(correct.value),answer=options.slice(0,originalIndex).filter(Boolean).length;
  return {type:"mcq",prompt,options:filtered,answer,points};
 });
}
$("addExamQuestion").onclick=addQuestion;
addQuestion();
$("examForm").onsubmit = async e => {
  e.preventDefault();
  const msg=$("examMessage"); msg.textContent="جارٍ إنشاء الامتحان...";
  try {
    const x=await api("admin-create",{title:$("examTitle").value.trim(),courseId:$("examCourse").value,durationMinutes:Number($("examDuration").value),maxAttempts:Number($("examAttempts").value),startAt:$("examStart").value ? new Date($("examStart").value).toISOString() : null,endAt:$("examEnd").value ? new Date($("examEnd").value).toISOString() : null,published:$("examPublished").checked,questions:parseQuestions()});
    msg.textContent="تم إنشاء الامتحان بنجاح. رقم الامتحان: "+x.examId;
    e.target.reset(); $("examAttempts").value="1"; $("examDuration").value="30"; $("examPublished").checked=true; $("examQuestionList").innerHTML="";questionCounter=0;addQuestion();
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
