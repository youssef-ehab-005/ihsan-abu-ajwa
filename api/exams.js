const admin = require("firebase-admin");

function getAdmin() {
  if (admin.apps.length) return admin;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error("firebase_admin_not_configured");
  let serviceAccount;
  try { serviceAccount = JSON.parse(raw); }
  catch { throw new Error("firebase_service_account_json_invalid"); }
  if (typeof serviceAccount.private_key === "string") serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, "\n");
  admin.initializeApp({ credential: admin.credential.cert(serviceAccount), projectId: process.env.FIREBASE_PROJECT_ID || "ihsan-abu-ajwa" });
  return admin;
}
const send = (res, code, body) => res.status(code).json(body);
async function userFrom(req, db) {
  const h = req.headers.authorization || "";
  if (!h.startsWith("Bearer ")) return null;
  try { return await getAdmin().auth().verifyIdToken(h.slice(7)); } catch { return null; }
}
async function isAdmin(db, uid) {
  const snap = await db.collection("admins").doc(uid).get();
  return snap.exists;
}
async function owns(db, uid, courseId) {
  const snap = await db.collection("entitlements").doc(uid + "_" + courseId).get();
  return snap.exists && snap.data().uid === uid && snap.data().courseId === courseId;
}
function cleanQuestions(input) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 100) throw new Error("يجب إضافة من 1 إلى 100 سؤال.");
  return input.map((q, i) => {
    const type = q.type === "tf" ? "tf" : "mcq";
    const prompt = String(q.prompt || "").trim().slice(0, 1000);
    if (!prompt) throw new Error("نص السؤال رقم " + (i + 1) + " مطلوب.");
    if (type === "tf") {
      if (typeof q.answer !== "boolean") throw new Error("إجابة صح/خطأ للسؤال " + (i + 1) + " غير صحيحة.");
      return { type, prompt, points: Math.max(1, Math.min(100, Number(q.points) || 1)), answer: q.answer };
    }
    const options = Array.isArray(q.options) ? q.options.map(x => String(x).trim().slice(0, 300)).filter(Boolean).slice(0, 6) : [];
    const answer = Number(q.answer);
    if (options.length < 2 || !Number.isInteger(answer) || answer < 0 || answer >= options.length) throw new Error("اختيارات أو إجابة السؤال " + (i + 1) + " غير صحيحة.");
    return { type, prompt, options, points: Math.max(1, Math.min(100, Number(q.points) || 1)), answer };
  });
}
module.exports = async function handler(req, res) {
  if (req.method !== "POST") return send(res, 405, { error: "method_not_allowed" });
  let a, db;
  try { a = getAdmin(); db = a.firestore(); } catch (e) { return send(res, 500, { error: e.message }); }
  const user = await userFrom(req, db);
  if (!user) return send(res, 401, { error: "unauthorized" });
  const body = req.body || {};
  const action = String(body.action || "");
  try {
    if (action.startsWith("admin-")) {
      if (!(await isAdmin(db, user.uid))) return send(res, 403, { error: "admin_only" });
      if (action === "admin-create") {
        const title = String(body.title || "").trim().slice(0, 160);
        const courseId = String(body.courseId || "").trim();
        const durationMinutes = Math.max(1, Math.min(240, Number(body.durationMinutes) || 30));
        const maxAttempts = Math.max(1, Math.min(10, Number(body.maxAttempts) || 1));
        const questions = cleanQuestions(body.questions);
        if (!title || !courseId || !(await db.collection("courses").doc(courseId).get()).exists) return send(res, 400, { error: "بيانات الامتحان أو الكورس غير صحيحة." });
        const startAt = body.startAt ? new Date(body.startAt) : null;
        const endAt = body.endAt ? new Date(body.endAt) : null;
        if ((startAt && isNaN(startAt)) || (endAt && isNaN(endAt)) || (startAt && endAt && endAt <= startAt)) return send(res, 400, { error: "موعد إتاحة الامتحان غير صحيح." });
        const totalPoints = questions.reduce((s, q) => s + q.points, 0);
        const ref = db.collection("exams").doc();
        const publicQuestions = questions.map(({ answer, ...q }) => q);
        await db.runTransaction(async tx => {
          tx.set(ref, { title, courseId, durationMinutes, maxAttempts, startAt: startAt ? a.firestore.Timestamp.fromDate(startAt) : null, endAt: endAt ? a.firestore.Timestamp.fromDate(endAt) : null, published: body.published !== false, questions: publicQuestions, totalPoints, questionCount: questions.length, createdAt: a.firestore.FieldValue.serverTimestamp(), createdBy: user.uid });
          tx.set(db.collection("examAnswerKeys").doc(ref.id), { answers: questions.map(q => q.answer), points: questions.map(q => q.points), createdAt: a.firestore.FieldValue.serverTimestamp() });
        });
        return send(res, 200, { ok: true, examId: ref.id });
      }
      if (action === "admin-list") {
        const snap = await db.collection("exams").orderBy("createdAt", "desc").limit(100).get();
        return send(res, 200, { exams: snap.docs.map(d => ({ id: d.id, ...d.data(), startAt: d.data().startAt?.toDate?.().toISOString() || null, endAt: d.data().endAt?.toDate?.().toISOString() || null })) });
      }
      if (action === "admin-results") {
        const examId = String(body.examId || "");
        const snap = await db.collection("examAttempts").where("examId", "==", examId).limit(500).get();
        const results = snap.docs.map(d => { const x = d.data(); return { id: d.id, studentName: x.studentName || x.email || x.uid, email: x.email || "", score: x.score, totalPoints: x.totalPoints, submittedAt: x.submittedAt?.toDate?.().toISOString() || null, status: x.status }; }).sort((a,b) => String(b.submittedAt || "").localeCompare(String(a.submittedAt || "")));
        return send(res, 200, { results });
      }
      if (action === "admin-toggle") {
        const ref = db.collection("exams").doc(String(body.examId || ""));
        const snap = await ref.get(); if (!snap.exists) return send(res, 404, { error: "exam_not_found" });
        await ref.update({ published: !!body.published, updatedAt: a.firestore.FieldValue.serverTimestamp() });
        return send(res, 200, { ok: true });
      }
      return send(res, 400, { error: "invalid_action" });
    }
    if (action === "student-list") {
      const courseId = String(body.courseId || "");
      if (!(await owns(db, user.uid, courseId))) return send(res, 403, { error: "course_access_required" });
      const snap = await db.collection("exams").where("courseId", "==", courseId).get();
      const now = Date.now();
      const exams = [];
      for (const d of snap.docs) {
        const x = d.data(), start = x.startAt?.toMillis?.() || 0, end = x.endAt?.toMillis?.() || 0;
        if (!x.published || (start && now < start) || (end && now > end)) continue;
        const attempts = await db.collection("examAttempts").where("examId", "==", d.id).get();
        const attemptsUsed = attempts.docs.filter(a => a.data().uid === user.uid).length;
        exams.push({ id: d.id, title: x.title, durationMinutes: x.durationMinutes, totalPoints: x.totalPoints, questionCount: x.questionCount, attemptsUsed, maxAttempts: x.maxAttempts });
      }
      return send(res, 200, { exams });
    }
    if (action === "start") {
      const examId = String(body.examId || ""), ref = db.collection("exams").doc(examId), snap = await ref.get();
      if (!snap.exists) return send(res, 404, { error: "exam_not_found" });
      const exam = snap.data();
      if (!exam.published || !(await owns(db, user.uid, exam.courseId))) return send(res, 403, { error: "course_access_required" });
      const now = Date.now(), start = exam.startAt?.toMillis?.() || 0, end = exam.endAt?.toMillis?.() || 0;
      if ((start && now < start) || (end && now > end)) return send(res, 403, { error: "exam_not_available" });
      const previous = await db.collection("examAttempts").where("examId", "==", examId).get();
      if (previous.docs.filter(d => d.data().uid === user.uid).length >= exam.maxAttempts) return send(res, 403, { error: "attempt_limit_reached" });
      const attempt = db.collection("examAttempts").doc();
      const questions = exam.questions.map(q => q.type === "mcq" ? { type: q.type, prompt: q.prompt, options: q.options, points: q.points } : { type: q.type, prompt: q.prompt, points: q.points });
      await attempt.set({ examId, courseId: exam.courseId, uid: user.uid, email: user.email || "", studentName: user.name || user.email || "", startedAt: a.firestore.Timestamp.now(), expiresAt: a.firestore.Timestamp.fromMillis(now + exam.durationMinutes * 60000), status: "in_progress", answers: {}, score: null, totalPoints: exam.totalPoints });
      return send(res, 200, { attemptId: attempt.id, title: exam.title, durationMinutes: exam.durationMinutes, expiresAt: new Date(now + exam.durationMinutes * 60000).toISOString(), questions });
    }
    if (action === "submit") {
      const attemptId = String(body.attemptId || ""), answers = body.answers;
      if (!attemptId || !answers || typeof answers !== "object" || Array.isArray(answers)) return send(res, 400, { error: "invalid_submission" });
      const attemptRef = db.collection("examAttempts").doc(attemptId);
      const result = await db.runTransaction(async tx => {
        const attemptSnap = await tx.get(attemptRef);
        if (!attemptSnap.exists) throw new Error("attempt_not_found");
        const attempt = attemptSnap.data();
        if (attempt.uid !== user.uid) throw new Error("attempt_not_owned");
        if (attempt.status !== "in_progress") throw new Error("already_submitted");
        const examSnap = await tx.get(db.collection("exams").doc(attempt.examId));
        const keySnap = await tx.get(db.collection("examAnswerKeys").doc(attempt.examId));
        if (!examSnap.exists || !keySnap.exists) throw new Error("exam_data_missing");
        const exam = examSnap.data(), keys = keySnap.data();
        const expired = Date.now() > attempt.expiresAt.toMillis() + 5000;
        const submitted = {};
        let score = 0;
        for (let i = 0; i < exam.questions.length; i++) {
          const raw = answers[String(i)];
          let value = raw;
          if (exam.questions[i].type === "mcq") value = Number.isInteger(Number(raw)) ? Number(raw) : -1;
          else value = raw === true || raw === "true" ? true : raw === false || raw === "false" ? false : null;
          submitted[String(i)] = value;
          if (value === keys.answers[i]) score += Number(keys.points[i] || 0);
        }
        tx.update(attemptRef, { answers: submitted, score, totalPoints: exam.totalPoints, submittedAt: a.firestore.FieldValue.serverTimestamp(), status: expired ? "submitted_late" : "submitted" });
        return { score, totalPoints: exam.totalPoints, percentage: Math.round(score / Math.max(1, exam.totalPoints) * 100), expired };
      });
      return send(res, 200, { ok: true, ...result });
    }
    return send(res, 400, { error: "invalid_action" });
  } catch (e) {
    const known = ["attempt_not_found","attempt_not_owned","already_submitted","exam_data_missing"].includes(e.message);
    console.error("Exams API:", e.message);
    return send(res, known ? 400 : 400, { error: e.message || "exam_operation_failed" });
  }
};
