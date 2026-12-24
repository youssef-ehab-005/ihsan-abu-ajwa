import { auth } from "./firebase-client.js";
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let currentCourse=null, attempt=null, timer=null, answers={};
async function call(action,data={}) {
 const token=await auth.currentUser.getIdToken(true);
 const r=await fetch("/api/exams",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({action,...data})});
 const x=await r.json().catch(()=>({}));
 if(!r.ok) throw new Error(x.error||"تعذر تنفيذ العملية");
 return x;
}
function root(){return document.getElementById("studentExams");}
async function loadExams(){
 const box=root(); if(!box||!currentCourse)return;
 box.innerHTML="<h3>📝 امتحانات الكورس</h3><p>جارٍ تحميل الامتحانات...</p>";
 if(!auth.currentUser){box.innerHTML="<h3>📝 امتحانات الكورس</h3><p>سجّل الدخول لعرض الامتحانات.</p>";return;}
 try{
  const x=await call("student-list",{courseId:currentCourse});
  box.innerHTML="<h3>📝 امتحانات الكورس</h3>"+(x.exams.length?x.exams.map(ex=>'<div class="row"><b>'+esc(ex.title)+'</b><p>'+ex.questionCount+' سؤال • '+ex.durationMinutes+' دقيقة • '+ex.totalPoints+' درجة • المحاولات '+ex.attemptsUsed+'/'+ex.maxAttempts+'</p><button class="btn primary" data-start-exam="'+esc(ex.id)+'" '+(ex.attemptsUsed>=ex.maxAttempts?'disabled':'')+'>ابدأ الامتحان</button></div>').join(""):"<p>لا توجد امتحانات متاحة حاليًا.</p>");
  box.querySelectorAll("[data-start-exam]").forEach(b=>b.onclick=()=>startExam(b.dataset.startExam));
 }catch(e){box.innerHTML="<h3>📝 امتحانات الكورس</h3><p>"+esc(e.message)+"</p>";}
}
async function startExam(examId){
 const box=root();box.innerHTML="<p>جارٍ تجهيز الامتحان...</p>";
 try{
  attempt=await call("start",{examId});answers={};
  renderAttempt();
 }catch(e){box.innerHTML="<p>تعذر بدء الامتحان: "+esc(e.message)+"</p><button class='btn outline' id='reloadStudentExams'>رجوع</button>";box.querySelector("#reloadStudentExams").onclick=loadExams;}
}
function renderAttempt(){
 const box=root();
 box.innerHTML='<div class="exam-head"><h3>'+esc(attempt.title)+'</h3><strong id="examClock">...</strong></div><form id="examAnswerForm">'+attempt.questions.map((q,i)=>{
  const options=q.type==="mcq"?q.options.map((o,j)=>'<label class="exam-option"><input type="radio" name="q'+i+'" value="'+j+'" required> '+esc(o)+'</label>').join(""):'<label class="exam-option"><input type="radio" name="q'+i+'" value="true" required> صح</label><label class="exam-option"><input type="radio" name="q'+i+'" value="false" required> خطأ</label>';
  return '<div class="row exam-question"><b>'+(i+1)+'. '+esc(q.prompt)+'</b><p>'+q.points+' درجة</p>'+options+'</div>';
 }).join("")+'<button class="btn primary" type="submit">تسليم الامتحان</button><p id="examSubmitMessage"></p></form>';
 const end=Date.parse(attempt.expiresAt);
 const tick=()=>{const left=Math.max(0,end-Date.now()),m=Math.floor(left/60000),s=Math.floor(left%60000/1000);const clock=document.getElementById("examClock");if(clock)clock.textContent="الوقت المتبقي: "+m+":"+String(s).padStart(2,"0");if(left<=0){clearInterval(timer);submitExam(true)}};
 clearInterval(timer);tick();timer=setInterval(tick,1000);
 document.getElementById("examAnswerForm").onsubmit=e=>{e.preventDefault();submitExam(false)};
}
async function submitExam(auto){
 if(!attempt)return;const form=document.getElementById("examAnswerForm");if(!form)return;
 const msg=document.getElementById("examSubmitMessage");
 if(!auto&&!form.reportValidity())return;
 form.querySelectorAll("input,button").forEach(x=>x.disabled=true);
 if(msg)msg.textContent="جارٍ تصحيح الإجابات...";
 attempt.questions.forEach((q,i)=>{const chosen=form.querySelector('input[name="q'+i+'"]:checked');if(chosen)answers[String(i)]=q.type==="mcq"?Number(chosen.value):chosen.value==="true";});
 try{
  const result=await call("submit",{attemptId:attempt.attemptId,answers});
  clearInterval(timer);attempt=null;
  root().innerHTML='<div class="exam-result"><h3>تم تسليم الامتحان</h3><strong>'+result.score+' / '+result.totalPoints+'</strong><p>النسبة: '+result.percentage+'%</p>'+(result.expired?'<p>تم التسليم بعد انتهاء الوقت.</p>':'')+'<button class="btn outline" id="backExamList">العودة للامتحانات</button></div>';
  document.getElementById("backExamList").onclick=loadExams;
 }catch(e){if(msg)msg.textContent="تعذر التسليم: "+e.message;form.querySelectorAll("input,button").forEach(x=>x.disabled=false);}
}
window.addEventListener("course-opened",e=>{
 currentCourse=e.detail?.courseId||null;
 let box=document.getElementById("studentExams");
 if(!box){box=document.createElement("section");box.id="studentExams";box.style.cssText="margin-top:22px;padding-top:18px;border-top:1px solid #e4eaf3";document.getElementById("courseDetails")?.appendChild(box);}
 if(e.detail?.owned)loadExams();else box.innerHTML="<h3>📝 امتحانات الكورس</h3><p>الامتحانات متاحة للطلاب المشتركين في الكورس.</p>";
});
const style=document.createElement("style");style.textContent=".exam-head{display:flex;justify-content:space-between;gap:12px;align-items:center}.exam-head strong{color:#2457a6}.exam-option{display:block;padding:9px 12px;margin:8px 0;background:#f4f7fc;border-radius:9px}.exam-option input{width:auto;margin-left:8px}.exam-result{text-align:center;padding:20px}.exam-result strong{display:block;font-size:32px;color:#2457a6;margin:14px}";document.head.appendChild(style);
