// V70 pilot: read-only presentation of the authorized V68.5 live evidence payload.
// No new data fetches, storage, authorization rules or approval mutations.
const missing = 'غير متاح في بيانات المصدر';
const clean = v => typeof v === 'string' && v.trim() ? v.trim() : missing;
const number = v => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : null;
const displayed = (v, suffix = '') => v === null ? '—' : `${v}${suffix}`;
const statusLabels = {pending:'بانتظار المراجعة والاعتماد',approved:'معتمد ومرتبط',rejected:'مرفوض',revision_required:'يحتاج استكمالًا'};
const scopeLabels = {admin:'المدرسة',teacher:'حساب المعلم',personal:'حسابي',self:'حسابي'};

export function originalEvidenceUrl(value) {
  try {
    const target = new URL(value);
    if (target.protocol !== 'https:' || target.username || target.password || target.port) return null;
    if (!(target.hostname === 'tamkeen-schools.com' || target.hostname.endsWith('.tamkeen-schools.com'))) return null;
    if ([...target.searchParams.keys()].some(k => /token|secret|key|auth|session/i.test(k)) || target.hash) return null;
    return target.href;
  } catch { return null; }
}

export function verifiedCharterLink(source={}) {
  const at=source.report_link_verified_at;
  const url=originalEvidenceUrl(source.report_url);
  if(!url || typeof at!=='string' || !Number.isFinite(Date.parse(at)))return null;
  const u=new URL(url);
  if(u.hostname==='tamkeen-schools.com'||u.pathname!=='/'||!/^\?school=[a-z0-9]([a-z0-9-]*[a-z0-9])?&open=ethics$/.test(u.search))return null;
  return {url,verifiedAt:at};
}

export function evidenceMetrics(raw = {}) {
  const total = number(raw.total_teachers), completed = number(raw.completed),
    inProgress = number(raw.in_progress), remaining = number(raw.remaining), notStarted = number(raw.not_started), percentage = number(raw.completion_rate);
  const issues = [];
  if ([total,completed,inProgress,remaining,notStarted].some(v => v !== null && !Number.isInteger(v))) issues.push('أعداد المعلمين الواردة تحتاج تحققًا.');
  if (total !== null && completed !== null && completed > total) issues.push('عدد المكتملين يتجاوز الإجمالي.');
  if (total !== null && completed !== null && remaining !== null && completed + remaining !== total) issues.push('الإجمالي والمكتمل والمتبقي غير متطابقين.');
  if (remaining !== null && inProgress !== null && inProgress > remaining) issues.push('قيد الاستكمال يتجاوز المتبقي.');
  if (remaining !== null && inProgress !== null && notStarted !== null && inProgress + notStarted !== remaining) issues.push('أعداد قيد الاستكمال ومن لم يبدأ تحتاج تحققًا.');
  if (percentage !== null && (percentage > 100 || (total > 0 && completed !== null && Math.abs(percentage - completed / total * 100) > 0.05))) issues.push('نسبة الاستكمال لا تطابق الأعداد الواردة.');
  return {total,completed,inProgress,remaining,notStarted,percentage,issues,rows:[
    ['إجمالي المعلمين',displayed(total)],['الإقرارات المكتملة',displayed(completed)],
    ['قيد الاستكمال',displayed(inProgress)],['لم يبدأ',displayed(notStarted)],['إجمالي غير المكتمل',displayed(remaining)],['نسبة الاستكمال',displayed(percentage,'%')]
  ]};
}

export function adminFollowup(raw = {}) {
  if (raw.scope !== 'admin' || !raw.admin_followup || typeof raw.admin_followup !== 'object') return null;
  const a=raw.admin_followup;
  const submitted=number(a.submitted),draft=number(a.draft),notStarted=number(a.not_started);
  if([submitted,draft,notStarted].every(v=>v===null))return null;
  const total=number(raw.total_teachers), issues=[];
  if([submitted,draft,notStarted].some(v=>v!==null&&!Number.isInteger(v)))issues.push('أعداد المتابعة الإدارية تحتاج تحققًا.');
  if(total!==null&&[submitted,draft,notStarted].every(v=>v!==null)&&submitted+draft+notStarted!==total)issues.push('أعداد المتابعة الإدارية لا تتطابق مع إجمالي المعلمين.');
  return {rows:[['متابعة إدارية مرسلة',displayed(submitted)],['متابعة إدارية قيد الإعداد',displayed(draft)],['لم تبدأ المتابعة الإدارية',displayed(notStarted)]],issues};
}

// A trusted source must explicitly supply this proof. Never synthesize from totals.
// Public Ministry reference, not a Tamkeen report link and not a stored attachment.
const charterReference=Object.freeze({
  title:'مدونة قواعد السلوك الوظيفي وأخلاقيات الوظيفة لشاغلي الوظائف التعليمية',
  url:'https://www.moe.gov.sa/media/uploads/d3/d36cf3cc192042786adf084658028366a5e663150a4b9adf9ac45bebd8de5308.pdf',
  decisionDate:'1447/2/3هـ'
});
function archivedCharterReference(raw={}){
  return raw?.official_charter_reference?.url===charterReference.url&&raw.official_charter_reference.decision_date===charterReference.decisionDate?{...charterReference}:null;
}
function forwardedTeacherCount(raw={}){
  if(raw.scope!=='admin')return null;
  const n=number(raw.teacher_forwarded_count),completed=number(raw.completed);
  return Number.isInteger(n)&&Number.isInteger(completed)&&n<=completed?n:null;
}
export function verifiedPracticeSample(raw={}){
  const p=raw?.practice_sample;
  if(raw?.scope!=='admin'||number(raw.completed)===null||number(raw.completed)<1||!p||p.schema_version!==1||
     p.kind!=='redacted_completed_acknowledgement'||typeof raw.cycle!=='string'||!raw.cycle.trim()||p.cycle!==raw.cycle||
     p.read_domains!==8||p.answered_items!==64||p.acknowledgement_recorded!==true||p.submission_recorded!==true)return null;
  // Explicit allowlist; do not retain unrecognized identity, grade, note or timestamp fields.
  return {readDomains:p.read_domains,answeredItems:p.answered_items,acknowledgementRecorded:true,submissionRecorded:true,...(p.origin==='teacher_account'&&forwardedTeacherCount(raw)>0?{origin:'teacher_account'}:{})};
}

export function buildLiveEvidenceReport({source={}, match={}, element={}, schoolName, link, readAt}={}) {
  const raw = source.report && typeof source.report === 'object' ? source.report : {};
  const metrics = evidenceMetrics(raw);
  const status = link ? (statusLabels[link.status] || 'حالة غير معروفة — تحتاج مراجعة') : 'لم يُرشّح بعد';
  const snapshot = link?.approved_snapshot && typeof link.approved_snapshot === 'object' ? evidenceMetrics(link.approved_snapshot) : null;
  const ethics=source.source_type==='ethics_report';
  const verifiedLink=ethics?verifiedCharterLink(source):null;
  const snapshotVerifiedLink=ethics?verifiedCharterLink(link?.approved_snapshot||{}):null;
  const sourceUrl=ethics?(verifiedLink?.url||null):originalEvidenceUrl(source.report_url || source.source_url || raw.report_url || raw.source_url || source.url || raw.url);
  const approvedAt = clean(link?.approved_at || (link?.status==='approved'?link?.reviewed_at:null) || link?.approved_snapshot?.approved_at);
  return { title:clean(source.title), schoolName:clean(schoolName), element:clean(element.title),
    scope:scopeLabels[raw.scope] || missing, cycle:clean(raw.cycle), readAt:clean(readAt), generatedAt:clean(raw.generated_at), sourceUrl,
    description:clean(source.description), matchReason:clean(match.match_reason), missingRequirements:clean(match.missing_requirements),
    metrics, adminFollowup:adminFollowup(raw), status, reviewNotes:clean(link?.review_notes), snapshot, approvedAt, sourceLinkVerifiedAt:verifiedLink?.verifiedAt||null,
    snapshotAdmin:link?.approved_snapshot ? adminFollowup(link.approved_snapshot) : null,
    snapshotSourceUrl:snapshotVerifiedLink?.url||null,snapshotSourceLinkVerifiedAt:snapshotVerifiedLink?.verifiedAt||null,
    approved:link?.status==='approved', snapshotScope:scopeLabels[link?.approved_snapshot?.scope]||missing, snapshotCycle:clean(link?.approved_snapshot?.cycle), snapshotGeneratedAt:clean(link?.approved_snapshot?.generated_at),
    officialReference:ethics?{...charterReference}:null,
    snapshotOfficialReference:ethics?archivedCharterReference(link?.approved_snapshot||{}):null,
    practiceSample:ethics?verifiedPracticeSample(raw):null,
    teacherForwardedCount:ethics?forwardedTeacherCount(raw):null,
    snapshotTeacherForwardedCount:ethics?forwardedTeacherCount(link?.approved_snapshot||{}):null,
    snapshotPractice:ethics?verifiedPracticeSample(link?.approved_snapshot||{}):null,
    ethics,
    limitation:'شاهد داعم؛ نسبة استكمال الإقرارات ليست نسبة تحقق المؤشر، ولا يثبت التقرير العنصر بمفرده.' };
}

function el(doc, parent, tag, value, className) {
  const n = doc.createElement(tag); if(value !== undefined && value !== null) n.textContent = value;
  if(className) n.className=className; parent.append(n); return n;
}

function formatTimestamp(value){
  // Only convert unambiguous zoned ISO timestamps; preserve other source values.
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)||!Number.isFinite(Date.parse(value)))return value;
  return new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:true}).format(new Date(value))+' (بتوقيت السعودية)';
}
function addFacts(doc,parent,rows,kind='') {
  const dl=el(doc,parent,'dl',null,'v70-facts'+(kind?' '+kind:''));
  for(const [label,value] of rows){const pair=el(doc,dl,'div');el(doc,pair,'dt',label);el(doc,pair,'dd',value);}
  return dl;
}

export function renderReportBody(doc,parent,report) {
  el(doc,parent,'h3',report.title,'v70-title');
  el(doc,parent,'p','تمكين معلم · تقرير حي · '+report.status,'v70-status');
  addFacts(doc,parent,[['المدرسة',report.schoolName],['العنصر',report.element],['نطاق التقرير',report.scope],['الدورة',report.cycle==='first-cycle'?'الدورة الأولى':report.cycle],['وقت إنشاء بيانات المصدر',formatTimestamp(report.generatedAt)],['آخر قراءة من المصدر',formatTimestamp(report.readAt)]],'v70-context');
  el(doc,parent,'h4','الإنجاز الموثق في تمكين');
  addFacts(doc,parent,report.metrics.rows,'v70-metrics');
  if(report.teacherForwardedCount!=null)el(doc,parent,'p','المعلمون الذين أرسلوا شاهد الممارسة مباشرة: '+report.teacherForwardedCount,'v70-note');
  if(report.ethics)el(doc,parent,'p','يُحتسب الإقرار مكتملًا عند إرسال المعلم إقراره الذاتي مع توثيق وقت الإقرار والإرسال. لا يعني ذلك وجود توقيع إلكتروني مستقل.','v70-note');
  for(const issue of report.metrics.issues)el(doc,parent,'p',issue,'v70-warning');
  el(doc,parent,'h4','صلة الشاهد بالعنصر');
  el(doc,parent,'p',report.matchReason);el(doc,parent,'p',report.limitation,'v70-warning');
  el(doc,parent,'h4','الوصف والإجراءات');el(doc,parent,'p',report.description);
  if(report.ethics){
    el(doc,parent,'h4','تقرير ممارسة المعلمين');
    el(doc,parent,'p','يبيّن التقرير عدد الإقرارات المرسلة والموثقة وقيد الاستكمال ومن لم يبدأ. التفاصيل الفردية والنماذج الأصلية تُراجع داخل تمكين حسب الصلاحية.');
    el(doc,parent,'h4','تقرير المتابعة الإدارية');
    if(report.adminFollowup){addFacts(doc,parent,report.adminFollowup.rows);for(const issue of report.adminFollowup.issues)el(doc,parent,'p',issue,'v70-warning');el(doc,parent,'p','تُعرض حالة إرسال المتابعة فقط؛ لا تُنقل درجات أو ملاحظات أو أسماء، ولا تُحتسب نتائج التقويم في تحقق العنصر.','v70-note');}
    else el(doc,parent,'p','أعداد المتابعة الإدارية غير متاحة في حمولة المصدر لهذا النطاق. لا يُستنتج إنجاز الإدارة من أعداد الإقرارات.','v70-note');
  }
  el(doc,parent,'p','المرفقات والتوقيعات المستقلة لا تُعرض ما لم يوفرها المصدر المصرح به.','v70-note');
  el(doc,parent,'h4','متطلبات الاستكمال');el(doc,parent,'p',report.missingRequirements);
  el(doc,parent,'h4','حالة الإرفاق والمراجعة');el(doc,parent,'p',report.status);
  if(report.reviewNotes!==missing)el(doc,parent,'p','ملاحظات المراجعة: '+report.reviewNotes);
  if(report.snapshot){el(doc,parent,'h4','نسخة البيانات عند الاعتماد');el(doc,parent,'p','تظل مستقلة عن القراءة الحية.');addFacts(doc,parent,report.snapshot.rows,'v70-metrics');if(report.snapshotAdmin){el(doc,parent,'h4','المتابعة الإدارية وقت الاعتماد');addFacts(doc,parent,report.snapshotAdmin.rows);}if(report.approvedAt!==missing)el(doc,parent,'p','وقت الاعتماد: '+formatTimestamp(report.approvedAt));}
  else el(doc,parent,'p','لا تتوافر نسخة اعتماد محفوظة لهذا الشاهد بعد.','v70-note');
  if(report.ethics){const practice=el(doc,parent,'details',null,'v70-practice-preview');el(doc,practice,'summary','شاهد الممارسة الفعلية');if(report.practiceSample)renderPracticeAnnex(doc,practice,report.practiceSample);else el(doc,practice,'p','لم يزوّد المصدر بنموذج ممارسة مكتمل قابل للإرفاق.','v70-note');}
  if(report.officialReference)renderOfficialReference(doc,parent,report.officialReference);
  el(doc,parent,'h4','المصدر الأصلي');
  if(report.sourceUrl){const a=el(doc,parent,'a','فتح التقرير الأصلي في تمكين');a.href=report.sourceUrl;a.target='_blank';a.rel='noopener noreferrer';if(report.sourceLinkVerifiedAt)el(doc,parent,'p','تم التحقق من الرابط: '+formatTimestamp(report.sourceLinkVerifiedAt),'v70-note');}
  else el(doc,parent,'p','لم يزوّد المصدر الحالي التقرير برابط مباشر موثّق؛ لا يُنشأ رابط افتراضي.','v70-note');
  return parent;
}

const css = `.v70-report{direction:rtl;text-align:right;color:inherit;padding:12px;background:#f4f8f6;border:1px solid #bed5cb;border-radius:12px;margin:12px 0;overflow-wrap:anywhere}.v70-report h3,.v70-report h4{margin:16px 0 7px;color:#185849}.v70-report p{margin:6px 0;line-height:1.7}.v70-facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:8px;margin:10px 0}.v70-facts div{min-width:0;background:white;border:1px solid #dce8e1;border-radius:8px;padding:10px}.v70-facts dt{font-size:.85em;color:#47645a}.v70-facts dd{font-weight:700;margin:5px 0 0}.v70-status{font-weight:700}.v70-warning{background:#fff4dc;color:#76511b;padding:8px;border-radius:6px}.v70-note{color:#53675e;font-size:.9em}.v70-report a{color:#145f4c;text-decoration:underline}.v70-report summary{cursor:pointer;font-weight:700;color:#145f4c}.v70-report button{margin-top:10px}`;


function renderOfficialReference(doc,parent,reference,{compact=false}={}){
  const area=el(doc,parent,'section',null,'v70-official-reference'+(compact?' v70-regulatory-additional':''));
  el(doc,area,'h4','مرجع تنظيمي إضافي — وزارة التعليم');
  const a=el(doc,area,'a',reference.title);a.href=reference.url;a.target='_blank';a.rel='noopener noreferrer';
  el(doc,area,'p','تاريخ القرار: '+reference.decisionDate+' · وثيقة مرجعية (PDF)، لا تُعد شاهدًا على التنفيذ.','v70-note');
}
function practicalReferenceSummary(sample,{archived=false}={}){
  if(!sample)return archived?'لا يتوفر نموذج ممارسة موثّق محفوظ في هذه النسخة.':'لا يتوفر نموذج ممارسة موثّق في بيانات المصدر الحالية.';
  if(sample.origin==='teacher_account')return 'نموذج إقرار مكتمل أُرسل مباشرة من حساب المعلم في تمكين. التفاصيل في الملحق مجهّل الهوية.';
  return 'نموذج إقرار مكتمل من سجل تمكين الموثّق. التفاصيل في الملحق مجهّل الهوية.';
}
function renderPracticalServiceLink(doc,parent,report,practice,{archived=false}={}){
  const url=archived?report.snapshotSourceUrl:report.sourceUrl;
  const at=archived?report.snapshotSourceLinkVerifiedAt:report.sourceLinkVerifiedAt;
  const verified=verifiedCharterLink({report_url:url,report_link_verified_at:at});
  if(!verified){
    el(doc,parent,'p',archived?'رابط المصدر الموثّق غير محفوظ في هذه النسخة.':'يظهر زر فتح الممارسة بعد توثيق رابط المصدر في تمكين.','v70-note');
    return;
  }
  const a=el(doc,parent,'a',practice?.origin==='teacher_account'?'عرض نموذج الممارسة الفعلية في تمكين':'فتح خدمة السلوك الوظيفي في تمكين','v70-practical-link');
  a.href=verified.url;a.target='_blank';a.rel='noopener noreferrer';
  el(doc,parent,'p',archived?'يفتح الخدمة الحية وفق صلاحية الحساب، ولا يغيّر نسخة الاعتماد المحفوظة.':'يفتح خدمة السلوك الوظيفي بعد الدخول وفق صلاحية الحساب، وليس رابطًا لسجل معلم بعينه.','v70-note');
  el(doc,parent,'p','تم التحقق من الرابط: '+formatTimestamp(verified.verifiedAt),'v70-note');
}
function renderPracticeAnnex(doc,parent,sample,{archived=false}={}){
  const annex=el(doc,parent,'section',null,'v70-practice-annex');
  el(doc,annex,'p','المرجع العملي — تمكين معلم','v70-exec-school');
  el(doc,annex,'h3','إقرار الاطلاع والتقييم الذاتي — نموذج مكتمل','v70-title');
  el(doc,annex,'p',archived?'مستخرج من سجل مكتمل محفوظ ضمن بيانات الاعتماد.':'مستخرج من سجل مكتمل فعلي في مصدر التقرير.','v70-exec-subtitle');
  if(sample.origin==='teacher_account')el(doc,annex,'p','شاهد مقدم مباشرة من حساب معلم مكتمل، دون كشف هويته.','v70-note');
  addFacts(doc,annex,[['مجالات الميثاق التي تم الاطلاع عليها',sample.readDomains+' / 8'],['بنود التقييم الذاتي المستكملة',sample.answeredItems+' / 64'],['الإقرار الإلكتروني','تم الإقرار'],['حالة الإرسال','تم الإرسال']],'v70-practice-facts');
  el(doc,annex,'p','نموذج إثبات مجهّل الهوية من السجل الأصلي، لا يعرض اسم المعلم أو درجاته أو ملاحظاته، ولا يمثل توقيعًا إلكترونيًا مستقلًا.','v70-note');
  return annex;
}
/* Executive report: source figures only, with review diagnostics kept in the internal report. */
export function renderAchievementReport(doc,parent,report,{archived=false}={}){
  if(archived&&(!report.approved||!report.snapshot))throw Error('لا تتوافر نسخة اعتماد محفوظة.');
  const metrics=archived?report.snapshot:report.metrics;
  const followup=archived?report.snapshotAdmin:report.adminFollowup;
  const head=el(doc,parent,'header',null,'v70-exec-head');
  el(doc,head,'p',report.schoolName,'v70-exec-school');
  el(doc,head,'p','تمكين معلم — الشواهد الرقمية','v70-exec-platform');
  el(doc,head,'h3',report.title,'v70-title');
  el(doc,head,'p',archived?'تقرير الإنجاز — نسخة البيانات عند الاعتماد':'تقرير الإنجاز — البيانات الحية','v70-exec-subtitle');
  el(doc,head,'p',archived?'حالة النسخة: معتمدة ومحفوظة':'حالة ربط الشاهد: '+report.status,'v70-exec-status');
  if(!archived&&report.approved)el(doc,head,'p','هذه قراءة حية مستقلة عن نسخة الاعتماد المحفوظة.','v70-exec-version');
  const info=el(doc,parent,'div',null,'v70-exec-meta');
  const scope=archived?report.snapshotScope:report.scope;
  if(scope!==missing)el(doc,info,'p','نطاق التقرير: '+scope);
  const cycle=archived?report.snapshotCycle:report.cycle;
  if(cycle!==missing)el(doc,info,'p','الدورة: '+(cycle==='first-cycle'?'الدورة الأولى':cycle));
  const date=archived?report.snapshotGeneratedAt:report.generatedAt;
  if(date!==missing)el(doc,info,'p','تاريخ بيانات المصدر: '+formatTimestamp(date));
  if(archived&&report.approvedAt!==missing)el(doc,info,'p','تاريخ الاعتماد: '+formatTimestamp(report.approvedAt));
  if(!archived&&report.readAt!==missing)el(doc,info,'p','آخر قراءة من المصدر: '+formatTimestamp(report.readAt));
  const hero=el(doc,parent,'section',null,'v70-exec-hero');
  el(doc,hero,'p','نسبة استكمال الإقرارات','v70-exec-label');
  el(doc,hero,'strong',displayed(metrics.percentage,'%'),'v70-exec-value');
  if(metrics.percentage!==null&&metrics.percentage<=100&&!metrics.issues.length){
    const track=el(doc,hero,'div',null,'v70-exec-track');track.setAttribute('aria-hidden','true');
    const fill=el(doc,track,'div',null,'v70-exec-fill');fill.style.width=metrics.percentage+'%';
  }
  addFacts(doc,parent,metrics.rows.filter(([label])=>label!=='نسبة الاستكمال'),'v70-exec-metrics');
  const forwarded=archived?report.snapshotTeacherForwardedCount:report.teacherForwardedCount;
  if(forwarded!=null)el(doc,parent,'p','المعلمون الذين أرسلوا شاهد الممارسة مباشرة: '+forwarded,'v70-note');
  if(report.ethics)el(doc,parent,'p','تُحتسب الإقرارات المكتملة بعد إرسال الإقرار الذاتي للمعلم.','v70-note');
  if(report.ethics)el(doc,parent,'p','نسبة استكمال الإقرارات لا تمثل نسبة تحقق المؤشر ولا تقييم الخطة التشغيلية.','v70-exec-definition');
  for(const issue of metrics.issues)el(doc,parent,'p',issue,'v70-warning');
  if(followup){el(doc,parent,'h4','الإنجاز في المتابعة الإدارية');addFacts(doc,parent,followup.rows,'v70-exec-metrics');for(const issue of followup.issues)el(doc,parent,'p',issue,'v70-warning');}
  const practice=archived?report.snapshotPractice:report.practiceSample;
  if(report.ethics){
    const practical=el(doc,parent,'section',null,'v70-practical-source');
    el(doc,practical,'h4','المرجع العملي — تمكين معلم');
    el(doc,practical,'p',practicalReferenceSummary(practice,{archived}));
    renderPracticalServiceLink(doc,practical,report,practice,{archived});
  }
  const provenance=el(doc,parent,'footer',null,'v70-exec-source');
  el(doc,provenance,'p',archived?'المصدر: تمكين معلم — بيانات محفوظة وقت الاعتماد':'المصدر: تمكين معلم');
  if(!report.ethics&&!archived&&report.sourceUrl){const a=el(doc,provenance,'a','فتح التقرير الأصلي في تمكين');a.href=report.sourceUrl;a.target='_blank';a.rel='noopener noreferrer';if(report.sourceLinkVerifiedAt)el(doc,provenance,'p','تم التحقق من الرابط: '+formatTimestamp(report.sourceLinkVerifiedAt),'v70-note');}
  const reference=archived?report.snapshotOfficialReference:report.officialReference;
  const annex=practice?renderPracticeAnnex(doc,parent,practice,{archived}):null;
  if(reference)renderOfficialReference(doc,annex||parent,reference,{compact:true});
  return parent;
}
const executiveCss=`
.v70-executive{color:#183d34;font-family:Arial,sans-serif}
.v70-exec-head{background:#f4f7f5;border-top:6px solid #19604f;border-bottom:1px solid #b9cec3;padding:18px 22px 14px;border-radius:0 0 6px 6px}
.v70-exec-head .v70-title{margin:8px 0 4px;font-size:25px;line-height:1.45;border:0;padding:0;overflow-wrap:anywhere}
.v70-exec-school{color:#183d34;font-weight:700;font-size:19px}
.v70-exec-platform{font-size:12px;color:#52665d}
.v70-exec-subtitle{font-size:15px;color:#365f50;font-weight:700}
.v70-exec-status{display:table;border:1px solid #b9cec3;border-radius:4px;padding:3px 9px;color:#185849;background:#fff;font-weight:700;font-size:13px}
.v70-exec-version{font-size:12px;color:#52665d}
.v70-exec-meta{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 12px;margin:10px 0;color:#52665d;font-size:13px;border-bottom:1px solid #dce8e1;padding-bottom:8px}
.v70-exec-meta p{margin:0;min-width:0}
.v70-exec-hero{margin:12px 0;padding:14px 20px;background:#f0f7f3;border:1px solid #b9cec3;border-radius:6px;text-align:center}
.v70-exec-label{font-size:16px;font-weight:700}.v70-exec-value{display:block;font-size:42px;line-height:1.4;color:#185849;direction:ltr}
.v70-exec-track{height:13px;background:#dce8e1;border-radius:10px;overflow:hidden;margin:10px 0 0;direction:rtl}
.v70-exec-fill{height:100%;background:#19604f;border-radius:10px}
.v70-exec-metrics{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.v70-exec-metrics div{text-align:center;padding:12px 8px;border-radius:4px}.v70-exec-metrics dd{font-size:25px;color:#185849;line-height:1.3}
.v70-exec-definition{font-size:12px;color:#52665d;border-inline-start:3px solid #b9cec3;padding-inline-start:8px}
.v70-practical-source{margin:10px 0 6px;padding:7px 10px;background:#eef5f0;border:1px solid #b9cec3;border-radius:4px;break-inside:avoid}.v70-practical-source h4{margin:0 0 3px}.v70-practical-source p{margin:0;font-size:13px}
.v70-practical-source .v70-practical-link{display:inline-block;margin:4px 0;padding:4px 9px;border:1px solid #19604f;border-radius:4px;background:white;font-size:12px;font-weight:700;text-decoration:underline}.v70-practical-source .v70-note{font-size:11px}
.v70-regulatory-additional{background:transparent!important;border-color:#dce8e1!important;margin-top:10px!important;padding:6px 9px!important;font-size:12px;color:#52665d}.v70-regulatory-additional h4{font-size:12px!important;margin:0 0 3px!important}
.v70-official-reference{margin-top:14px;border:1px solid #dce8e1;border-radius:8px;padding:10px;break-inside:avoid}.v70-official-reference h4{margin-top:0}.v70-practice-annex{margin-top:24px;border-top:3px solid #19604f;padding-top:14px}.v70-practice-annex .v70-title{font-size:20px}.v70-practice-facts{grid-template-columns:repeat(2,minmax(0,1fr))}.v70-practice-facts dd{color:#185849;font-size:18px}.v70-exec-metrics dt{font-size:13px}.v70-exec-source{margin-top:20px!important;border-top:1px solid #dce8e1;padding-top:10px;color:#52665d;font-size:12px}
@media screen and (max-width:480px){.v70-exec-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.v70-exec-meta{grid-template-columns:1fr}.v70-exec-head{padding:12px}.v70-exec-head .v70-title{font-size:20px}}
@media print{.v70-executive .v70-practice-annex{break-before:page;border-top:4pt solid #19604f;margin:0;padding-top:12pt}.v70-executive .v70-practice-facts{grid-template-columns:repeat(2,minmax(0,1fr))}.v70-executive .v70-practice-facts dd{font-size:15pt}.v70-executive .v70-exec-head{padding:9pt 12pt 8pt;break-inside:avoid}.v70-executive .v70-title{font-size:17pt;border:0}.v70-executive .v70-exec-school{font-size:14pt}.v70-executive .v70-exec-platform,.v70-exec-status,.v70-exec-version{font-size:9pt}.v70-exec-meta{font-size:9.5pt;break-inside:avoid}.v70-exec-hero{padding:9pt;break-inside:avoid}.v70-exec-value{font-size:31pt}.v70-exec-metrics{grid-template-columns:repeat(3,minmax(0,1fr))}.v70-exec-metrics dt{font-size:10pt}.v70-exec-metrics dd{font-size:18pt}.v70-exec-metrics div{padding:8pt 5pt}.v70-exec-definition,.v70-exec-source{font-size:9pt;break-inside:avoid}.v70-executive{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
`;

export function printLiveEvidenceReport(report,win=window,{mode='full'}={}){
  if(mode==='archived'&&(!report.approved||!report.snapshot))throw Error('لا تتوافر نسخة اعتماد محفوظة.');
  const popup=win.open('','_blank');
  if(!popup)throw Error('تعذر فتح نافذة الطباعة. يرجى السماح بالنوافذ المنبثقة لهذا الموقع.');
  popup.opener=null;
  const doc=popup.document;doc.title=report.title;doc.documentElement.lang='ar';doc.documentElement.dir='rtl';
  el(doc,doc.head,'style',`${css} body{font:15px Arial,sans-serif;margin:18px;color:#183d34}.v70-report{background:white;border:none;padding:0;max-width:794px;margin:0 auto}.v70-report .v70-title{font-size:1.4em;border-bottom:2px solid #185849;padding-bottom:8px}.v70-context{grid-template-columns:repeat(2,minmax(0,1fr))}.v70-context>div:nth-child(-n+2){grid-column:1/-1}.v70-metrics{grid-template-columns:repeat(3,minmax(0,1fr))}@page{size:A4;margin:12mm}@media print{body{margin:0;font-size:10.5pt;line-height:1.45;color:#183d34}.v70-report{max-width:none;margin:0;border:0;border-radius:0}.v70-report .v70-title{font-size:15pt;margin:0 0 5pt;padding-bottom:5pt}.v70-report h4{font-size:11pt;margin:8pt 0 3pt;break-after:avoid}.v70-report p{margin:3pt 0;line-height:1.5;orphans:2;widows:2}.v70-report .v70-note{font-size:9.5pt}.v70-facts{gap:4pt;margin:5pt 0;break-inside:avoid}.v70-facts div{padding:4pt 6pt;border-radius:4pt;break-inside:avoid}.v70-facts dt{font-size:9pt}.v70-facts dd{margin:2pt 0 0;font-size:10.5pt}.v70-metrics dd{font-size:13pt}.v70-warning{padding:4pt 6pt;border:1px solid #dbd0ad;break-inside:avoid}.v70-report a{overflow-wrap:anywhere}button{display:none}.v70-report{print-color-adjust:exact;-webkit-print-color-adjust:exact}}`);
  const reportRoot=el(doc,doc.body,'main',null,'v70-report'+(mode==='full'?'':' v70-executive'));
  if(mode==='full')renderReportBody(doc,reportRoot,report);else{el(doc,doc.head,'style',executiveCss);renderAchievementReport(doc,reportRoot,report,{archived:mode==='archived'});}
  const print=el(doc,doc.body,'button','طباعة / حفظ PDF');print.type='button';print.onclick=()=>popup.print();
  popup.focus();return popup;
}

export function mountLiveEvidenceReport(parent,report,{onError,expanded=false,onToggle}={}){
  const doc=parent.ownerDocument;
  if(!doc.getElementById('v70-report-style')){const style=el(doc,doc.head,'style',css);style.id='v70-report-style';}
  const root=el(doc,parent,'details',null,'v70-report');
  el(doc,root,'summary','عرض التقرير الحي المتكامل');
  root.open=expanded;
  if(onToggle)root.addEventListener('toggle',()=>onToggle(root.open));
  renderReportBody(doc,root,report);
  const printButton=(label,mode)=>{const print=el(doc,root,'button',label);print.type='button';print.onclick=()=>{try{printLiveEvidenceReport(report,window,{mode});}catch(err){if(onError)onError(err);else el(doc,root,'p',err.message,'v70-warning');}};};
  printButton('تقرير الإنجاز / حفظ PDF','live');
  if(report.approved&&report.snapshot)printButton('تقرير الإنجاز وقت الاعتماد','archived');
  printButton('طباعة التفاصيل الداخلية','full');
  return root;
}

/* V70.6: generate private A4 PDF bytes from the already-approved snapshot.
   Native print is retained for selectable text; this direct archive is rasterized for Arabic fidelity.
   The approved JSON remains authoritative; this PDF is a presentation derivative. */
export function buildRasterPdf(pages){
  if(!Array.isArray(pages)||!pages.length||pages.length>6)throw Error('عدد صفحات التقرير غير صالح.');
  const encoder=new TextEncoder(), chunks=[], offsets=[0];let size=0;
  const add=v=>{const b=typeof v==='string'?encoder.encode(v):v;chunks.push(b);size+=b.byteLength;};
  const object=(id,parts)=>{offsets[id]=size;add(id+' 0 obj\n');for(const part of parts)add(part);add('\nendobj\n');};
  add('%PDF-1.4\n');
  object(1,['<< /Type /Catalog /Pages 2 0 R >>']);
  object(2,['<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>']);
  pages.forEach((p,i)=>{
    if(!(p.jpeg instanceof Uint8Array)||p.jpeg[0]!==255||p.jpeg[1]!==216||p.width!==1240||p.height!==1754)throw Error('صورة صفحة التقرير غير صالحة.');
    const page=3+i*3,image=page+1,stream=page+2;
    const paint='q\n595.28 0 0 841.89 0 0 cm\n/Im0 Do\nQ\n';
    const rectString=r=>Array.isArray(r)&&r.length===4&&r.every(Number.isFinite)?r.map(n=>n.toFixed(2)).join(' '):null;
    const refs=[];
    const rect=rectString(p.linkRect);
    if(rect)refs.push('<< /Type /Annot /Subtype /Link /Rect ['+rect+'] /Border [0 0 0] /A << /S /URI /URI ('+charterReference.url+') >> >>');
    const verified=verifiedCharterLink({report_url:p.sourceLink?.url,report_link_verified_at:p.sourceLink?.verifiedAt});
    const sourceRect=rectString(p.sourceLink?.rect);
    if(verified&&sourceRect)refs.push('<< /Type /Annot /Subtype /Link /Rect ['+sourceRect+'] /Border [0 0 0] /A << /S /URI /URI ('+verified.url+') >> >>');
    const annotation=refs.length?' /Annots ['+refs.join(' ')+']':'';
    object(page,['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 '+image+' 0 R >> >> /Contents '+stream+' 0 R'+annotation+' >>']);
    object(image,['<< /Type /XObject /Subtype /Image /Width 1240 /Height 1754 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+p.jpeg.length+' >>\nstream\n',p.jpeg,'\nendstream']);
    object(stream,['<< /Length '+encoder.encode(paint).length+' >>\nstream\n'+paint+'endstream']);
  });
  const start=size;add('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
  for(let i=1;i<offsets.length;i++)add(String(offsets[i]).padStart(10,'0')+' 00000 n \n');
  add('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n');
  return new Blob(chunks,{type:'application/pdf'});
}

export async function generateApprovedEvidencePdf(report,doc=document){
  if(!report?.approved||!report.snapshot)throw Error('يجب اعتماد الشاهد أولًا.');
  const pages=[], W=1240,H=1754,M=84,inner=W-2*M;
  const green='#185849',dark='#183d34',light='#eef5f0',muted='#52665d';
  const make=()=>{const canvas=doc.createElement('canvas');canvas.width=W;canvas.height=H;const ctx=canvas.getContext('2d');if(!ctx)throw Error('تعذر إنشاء صفحة التقرير.');ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);ctx.direction='rtl';ctx.textBaseline='top';return {canvas,ctx,y:M};};
  const text=(p,value,{size=28,bold=false,color=dark,center=false,width=inner,x=W-M}={})=>{
    const str=String(value??'');if(str.length>1500)throw Error('النص طويل جدًا لتنسيق الملف المباشر.');
    const c=p.ctx;c.font=(bold?'700 ':'400 ')+size+'px Arial, sans-serif';c.fillStyle=color;c.textAlign=center?'center':'right';c.direction='rtl';
    let lines=[],line='';
    for(const word of str.split(/\s+/)){if(!word)continue;const next=line?line+' '+word:word;if(c.measureText(next).width>width&&line){lines.push(line);line=word;}else line=next;if(c.measureText(line).width>width)throw Error('يتعذر تنسيق نص التقرير دون اقتطاع.');}if(line)lines.push(line);
    for(const l of lines){if(p.y+size*1.45>H-M)throw Error('لا تتسع بيانات التقرير للقالب المباشر؛ استخدم الطباعة.');c.fillText(l,center?W/2:x,p.y);p.y+=size*1.45;}
    p.y+=7;
  };
  const line=p=>{p.ctx.strokeStyle='#dce8e1';p.ctx.lineWidth=2;p.ctx.beginPath();p.ctx.moveTo(M,p.y);p.ctx.lineTo(W-M,p.y);p.ctx.stroke();p.y+=24;};
  const header=(p,label)=>{p.ctx.fillStyle=green;p.ctx.fillRect(M,p.y,inner,12);p.y+=28;text(p,report.schoolName,{size:31,bold:true,color:green});text(p,label,{size:39,bold:true});line(p);};
  const facts=(p,rows,cols=3)=>{
    const gap=16,cw=(inner-(cols-1)*gap)/cols,rh=126;
    for(let n=0;n<rows.length;n+=cols){
      if(p.y+rh>H-M)throw Error('لا تتسع إحصائيات الصفحة.');
      for(let j=0;j<Math.min(cols,rows.length-n);j++){
        const [label,value]=rows[n+j],x=W-M-(j+1)*cw-j*gap,c=p.ctx;
        c.fillStyle=light;c.fillRect(x,p.y,cw,rh);
        c.direction='rtl';c.textAlign='center';c.font='400 22px Arial,sans-serif';c.fillStyle=muted;if(c.measureText(label).width>cw-16) c.font='400 18px Arial,sans-serif';if(c.measureText(label).width>cw-16)throw Error('عنوان إحصائي طويل.');c.fillText(label,x+cw/2,p.y+19);
        c.font='700 39px Arial,sans-serif';c.fillStyle=green;const v=String(value);if(c.measureText(v).width>cw-16)c.font='700 26px Arial,sans-serif';if(c.measureText(v).width>cw-16)throw Error('قيمة إحصائية طويلة.');c.fillText(v,x+cw/2,p.y+59);
      }
      p.y+=rh+gap;
    }
  };
  const save=async p=>{const blob=await new Promise(resolve=>p.canvas.toBlob(resolve,'image/jpeg',0.94));if(!blob)throw Error('تعذر تجهيز صورة التقرير.');pages.push({jpeg:new Uint8Array(await blob.arrayBuffer()),width:W,height:H,linkRect:p.linkRect,sourceLink:p.sourceLink});};
  const p=make(),m=report.snapshot;
  header(p,report.title);text(p,'تقرير الإنجاز — نسخة الاعتماد',{size:30,bold:true,color:green});
  if(report.snapshotScope!==missing)text(p,'نطاق التقرير: '+report.snapshotScope,{size:24,color:muted});
  if(report.snapshotCycle!==missing)text(p,'الدورة: '+(report.snapshotCycle==='first-cycle'?'الدورة الأولى':report.snapshotCycle),{size:24,color:muted});
  if(report.approvedAt!==missing)text(p,'تاريخ الاعتماد: '+formatTimestamp(report.approvedAt),{size:24,color:muted});
  if(report.snapshotGeneratedAt!==missing)text(p,'وقت بيانات المصدر: '+formatTimestamp(report.snapshotGeneratedAt),{size:24,color:muted});
  text(p,'نسبة استكمال الإقرارات',{size:30,bold:true,center:true});
  text(p,displayed(m.percentage,'%'),{size:68,bold:true,color:green,center:true});
  facts(p,m.rows.filter(([label])=>label!=='نسبة الاستكمال'));
  if(report.snapshotTeacherForwardedCount!=null)text(p,'المعلمون الذين أرسلوا شاهد الممارسة مباشرة: '+report.snapshotTeacherForwardedCount,{size:24,color:muted});
  for(const issue of m.issues)text(p,issue,{size:25,color:'#76511b'});
  if(report.snapshotAdmin){text(p,'الإنجاز في المتابعة الإدارية',{size:30,bold:true});facts(p,report.snapshotAdmin.rows);for(const issue of report.snapshotAdmin.issues)text(p,issue,{size:25,color:'#76511b'});}
  if(report.ethics){text(p,'نسبة استكمال الإقرارات لا تمثل نسبة تحقق المؤشر ولا تقييم الخطة التشغيلية.',{size:23,color:muted});text(p,'المرجع العملي — تمكين معلم',{size:26,bold:true,color:green});text(p,practicalReferenceSummary(report.snapshotPractice,{archived:true}),{size:23,color:muted});}
  const savedSource=report.ethics?verifiedCharterLink({report_url:report.snapshotSourceUrl,report_link_verified_at:report.snapshotSourceLinkVerifiedAt}):null;
  if(savedSource){const top=p.y;text(p,'فتح خدمة السلوك الوظيفي في تمكين — حسب صلاحية الحساب (الخدمة الحية)',{size:23,bold:true,color:green});p.sourceLink={url:savedSource.url,verifiedAt:savedSource.verifiedAt,rect:[M/W*595.28,(H-p.y)/H*841.89,(W-M)/W*595.28,(H-top)/H*841.89]};}
  line(p);text(p,'المصدر: تمكين معلم — بيانات محفوظة وقت الاعتماد',{size:23,color:muted});
  const regulatoryLink=page=>{const top=page.y;text(page,'مرجع تنظيمي إضافي — مدونة وزارة التعليم (PDF) — '+report.snapshotOfficialReference.decisionDate+' · لا يُعد شاهدًا على التنفيذ.',{size:23,color:muted});page.linkRect=[M/W*595.28,(H-page.y)/H*841.89,(W-M)/W*595.28,(H-top)/H*841.89];};
  if(report.snapshotOfficialReference&&!report.snapshotPractice)regulatoryLink(p);
  await save(p);
  if(report.snapshotPractice){const a=make(),v=report.snapshotPractice;header(a,'شاهد الممارسة الفعلية');text(a,'نموذج من سجل إقرار مكتمل محفوظ وقت الاعتماد',{size:30,bold:true,color:green});
    if(v.origin==='teacher_account')text(a,'شاهد مقدم مباشرة من حساب معلم مكتمل مطموس الهوية.',{size:26,color:green});
    facts(a,[['مجالات الاطلاع',v.readDomains+' / 8'],['بنود التقييم الذاتي',v.answeredItems+' / 64'],['الإقرار','تم الإقرار'],['الإرسال','تم الإرسال']],2);
    text(a,'مستخرج مجهّل الهوية؛ لا يعرض اسم المعلم أو درجاته أو ملاحظاته، ولا يمثل توقيعًا إلكترونيًا مستقلًا.',{size:27,color:muted});if(report.snapshotOfficialReference)regulatoryLink(a);await save(a);}
  return buildRasterPdf(pages);
}

export async function archiveApprovedEvidence({db,schoolId,linkId,source,element,schoolName,makePdf=generateApprovedEvidencePdf,makeId=()=>crypto.randomUUID()}){
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 if(!uuid.test(schoolId)||!uuid.test(linkId))throw Error('معرف الشاهد أو المدرسة غير صالح.');
 const args={p_sd_school_id:schoolId,p_link_id:linkId};
 const check=r=>{if(r?.error)throw Error(r.error.message||'تعذر الاتصال بخدمة الأرشفة');return r?.data;};
 const read=()=>db.rpc('sd_tamkeen_pdf_state_v706',args).then(check);
 const state=await read();
 if(!state?.approved_snapshot||!(/^[0-9a-f]{32}$/).test(state.snapshot_ref))throw Error('لا تتوافر نسخة اعتماد صالحة.');
 const prefix=schoolId+'/'+linkId+'/'+state.snapshot_ref+'/';
 const validPath=p=>typeof p==='string'&&p.startsWith(prefix)&&uuid.test(p.slice(prefix.length,-4))&&p.endsWith('.pdf');
 if(state.file_path){if(!validPath(state.file_path))throw Error('مسار الملف المحفوظ غير صالح.');return {filePath:state.file_path,existing:true};}
 const report=buildLiveEvidenceReport({source,element,schoolName,link:{status:'approved',approved_snapshot:state.approved_snapshot,reviewed_at:state.reviewed_at}});
 const pdf=await makePdf(report);
 if(!(pdf instanceof Blob)||pdf.type!=='application/pdf'||pdf.size<1||pdf.size>10485760)throw Error('ملف PDF غير صالح أو يتجاوز الحجم المسموح.');
 const path=prefix+makeId()+'.pdf';if(!validPath(path))throw Error('مسار الأرشفة غير صالح.');
 const bucket=db.storage.from('sd-live-evidence-pdf');
 check(await bucket.upload(path,pdf,{contentType:'application/pdf',upsert:false}));
 let result;
 try{result=check(await db.rpc('sd_tamkeen_pdf_register_v706',{...args,p_snapshot_ref:state.snapshot_ref,p_file_path:path,p_file_size:pdf.size}));}
 catch(err){
   // A response may have been lost after commit: never delete an uncertain registered file.
   try{const retry=await read();if(retry?.snapshot_ref===state.snapshot_ref&&validPath(retry.file_path))result={success:true,file_path:retry.file_path,existing:retry.file_path!==path};}catch{}
   if(!result)throw err;
 }
 if(!result?.success||!validPath(result.file_path))throw Error('لم يتم تأكيد حفظ نسخة PDF.');
 if(result.file_path!==path){try{await bucket.remove([path]);}catch{}}
 return {filePath:result.file_path,existing:result.existing===true};
}


// V71 production adapter: the exact approved preview renderers, with authorized source data.
// This dialog is read-only. Existing review and snapshot mutations stay in the picker.
export function openV71EvidenceReport(doc, report, {canView=()=>false,onError=()=>{}}={}) {
  if(!canView()) throw Error('لم يعد عرض هذا التقرير متاحًا للحساب الحالي.');
  if(!doc.getElementById('sd-v71-view-style')){
    const style=el(doc,doc.head,'style',css+executiveCss+`
     .sd-v71-report-dialog{width:min(96vw,1000px);max-height:92vh;overflow:auto;border:1px solid #bfd5cb;border-radius:14px;padding:14px;color:#173d34;background:white;direction:rtl}
     .sd-v71-report-dialog::backdrop{background:#102d27a6}
     .sd-v71-report-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;position:sticky;top:0;background:white;padding:10px 0;z-index:1}
     .sd-v71-report-bar button{font:inherit;cursor:pointer;border-radius:8px;padding:10px;border:1px solid #b9d4c8;background:#f1f7f4;color:#174e43}
     .sd-v71-report-bar button[aria-pressed=true]{background:#185849;color:white}
     .sd-v71-report-bar button:disabled{opacity:.55;cursor:default}
     .sd-v71-report-sheet{min-width:0}
     .sd-v71-report-dialog .v70-report{background:white;max-width:860px;margin:12px auto}
    `);style.id='sd-v71-view-style';
  }
  const dialog=el(doc,doc.body,'dialog',null,'sd-v71-report-dialog');
  dialog.setAttribute('aria-label','تقرير الشاهد المتكامل V71');
  const bar=el(doc,dialog,'div',null,'sd-v71-report-bar');
  const status=el(doc,dialog,'p');status.setAttribute('role','status');
  const sheet=el(doc,dialog,'div',null,'sd-v71-report-sheet');
  let mode='live';
  const controls={};
  const addButton=(key,label,action)=>{const b=el(doc,bar,'button',label);b.type='button';b.onclick=action;controls[key]=b;return b;};
  function show(next){
    if(!canView()){dialog.close();return;}
    if(next==='archived'&&(!report.approved||!report.snapshot))return;
    mode=next;status.textContent='';
    for(const k of ['live','archived','full'])controls[k].setAttribute('aria-pressed',String(mode===k));
    sheet.replaceChildren();
    const root=el(doc,sheet,'main',null,'v70-report'+(mode==='full'?'':' v70-executive'));
    if(mode==='full')renderReportBody(doc,root,report);else renderAchievementReport(doc,root,report,{archived:mode==='archived'});
  }
  addButton('live','التقرير الحي',()=>show('live'));
  addButton('archived','نسخة وقت الاعتماد',()=>show('archived')).disabled=!(report.approved&&report.snapshot);
  addButton('full','التفاصيل الداخلية',()=>show('full'));
  addButton('print','طباعة / حفظ PDF',()=>{if(!canView()){dialog.close();return;}try{printLiveEvidenceReport(report,doc.defaultView,{mode});}catch(err){status.textContent=err.message;onError(err);}});
  addButton('close','إغلاق التقرير',()=>dialog.close());
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  show('live');dialog.showModal();
  return dialog;
}
