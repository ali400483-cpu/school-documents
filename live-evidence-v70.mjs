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
export function verifiedPracticeSample(raw={}){
  const p=raw?.practice_sample;
  if(raw?.scope!=='admin'||number(raw.completed)===null||number(raw.completed)<1||!p||p.schema_version!==1||
     p.kind!=='redacted_completed_acknowledgement'||typeof raw.cycle!=='string'||!raw.cycle.trim()||p.cycle!==raw.cycle||
     p.read_domains!==8||p.answered_items!==64||p.acknowledgement_recorded!==true||p.submission_recorded!==true)return null;
  // Explicit allowlist; do not retain unrecognized identity, grade, note or timestamp fields.
  return {readDomains:p.read_domains,answeredItems:p.answered_items,acknowledgementRecorded:true,submissionRecorded:true};
}

export function buildLiveEvidenceReport({source={}, match={}, element={}, schoolName, link, readAt}={}) {
  const raw = source.report && typeof source.report === 'object' ? source.report : {};
  const metrics = evidenceMetrics(raw);
  const status = link ? (statusLabels[link.status] || 'حالة غير معروفة — تحتاج مراجعة') : 'لم يُرشّح بعد';
  const snapshot = link?.approved_snapshot && typeof link.approved_snapshot === 'object' ? evidenceMetrics(link.approved_snapshot) : null;
  const ethics=source.source_type==='ethics_report';
  const verifiedLink=ethics?verifiedCharterLink(source):null;
  const sourceUrl=ethics?(verifiedLink?.url||null):originalEvidenceUrl(source.report_url || source.source_url || raw.report_url || raw.source_url || source.url || raw.url);
  const approvedAt = clean(link?.approved_at || (link?.status==='approved'?link?.reviewed_at:null) || link?.approved_snapshot?.approved_at);
  return { title:clean(source.title), schoolName:clean(schoolName), element:clean(element.title),
    scope:scopeLabels[raw.scope] || missing, cycle:clean(raw.cycle), readAt:clean(readAt), generatedAt:clean(raw.generated_at), sourceUrl,
    description:clean(source.description), matchReason:clean(match.match_reason), missingRequirements:clean(match.missing_requirements),
    metrics, adminFollowup:adminFollowup(raw), status, reviewNotes:clean(link?.review_notes), snapshot, approvedAt, sourceLinkVerifiedAt:verifiedLink?.verifiedAt||null,
    snapshotAdmin:link?.approved_snapshot ? adminFollowup(link.approved_snapshot) : null,
    approved:link?.status==='approved', snapshotScope:scopeLabels[link?.approved_snapshot?.scope]||missing, snapshotCycle:clean(link?.approved_snapshot?.cycle), snapshotGeneratedAt:clean(link?.approved_snapshot?.generated_at),
    officialReference:ethics?{...charterReference}:null,
    snapshotOfficialReference:ethics?archivedCharterReference(link?.approved_snapshot||{}):null,
    practiceSample:ethics?verifiedPracticeSample(raw):null,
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


function renderOfficialReference(doc,parent,reference){
  const area=el(doc,parent,'section',null,'v70-official-reference');
  el(doc,area,'h4','المرجع الرسمي — وزارة التعليم');
  const a=el(doc,area,'a',reference.title);a.href=reference.url;a.target='_blank';a.rel='noopener noreferrer';
  el(doc,area,'p','تاريخ القرار: '+reference.decisionDate+' · رابط الوثيقة المنشورة (PDF)','v70-note');
}
function renderPracticeAnnex(doc,parent,sample,{archived=false}={}){
  const annex=el(doc,parent,'section',null,'v70-practice-annex');
  el(doc,annex,'p','تمكين معلم | إثبات الممارسة','v70-exec-school');
  el(doc,annex,'h3','إقرار الاطلاع والتقييم الذاتي — نموذج مكتمل','v70-title');
  el(doc,annex,'p',archived?'مستخرج من سجل مكتمل محفوظ ضمن بيانات الاعتماد.':'مستخرج من سجل مكتمل فعلي في مصدر التقرير.','v70-exec-subtitle');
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
  el(doc,head,'p','تمكين معلم | '+report.schoolName,'v70-exec-school');
  el(doc,head,'h3',report.title,'v70-title');
  el(doc,head,'p',archived?'تقرير الإنجاز — نسخة البيانات عند الاعتماد':'تقرير الإنجاز — البيانات الحية','v70-exec-subtitle');
  const info=el(doc,parent,'div',null,'v70-exec-meta');
  const scope=archived?report.snapshotScope:report.scope;
  if(scope!==missing)el(doc,info,'p','نطاق التقرير: '+scope);
  const cycle=archived?report.snapshotCycle:report.cycle;
  if(cycle!==missing)el(doc,info,'p','الدورة: '+(cycle==='first-cycle'?'الدورة الأولى':cycle));
  const date=archived?report.snapshotGeneratedAt:report.generatedAt;
  if(date!==missing)el(doc,info,'p','تاريخ بيانات المصدر: '+formatTimestamp(date));
  if(archived&&report.approvedAt!==missing)el(doc,info,'p','تاريخ الاعتماد: '+formatTimestamp(report.approvedAt));
  if(!archived&&report.status!=='معتمد ومرتبط')el(doc,info,'p','حالة التقرير: '+report.status);
  const hero=el(doc,parent,'section',null,'v70-exec-hero');
  el(doc,hero,'p','نسبة استكمال الإقرارات','v70-exec-label');
  el(doc,hero,'strong',displayed(metrics.percentage,'%'),'v70-exec-value');
  if(metrics.percentage!==null&&metrics.percentage<=100&&!metrics.issues.length){
    const track=el(doc,hero,'div',null,'v70-exec-track');track.setAttribute('aria-hidden','true');
    const fill=el(doc,track,'div',null,'v70-exec-fill');fill.style.width=metrics.percentage+'%';
  }
  addFacts(doc,parent,metrics.rows.filter(([label])=>label!=='نسبة الاستكمال'),'v70-exec-metrics');
  if(report.ethics)el(doc,parent,'p','تُحتسب الإقرارات المكتملة بعد إرسال الإقرار الذاتي للمعلم.','v70-note');
  for(const issue of metrics.issues)el(doc,parent,'p',issue,'v70-warning');
  if(followup){el(doc,parent,'h4','الإنجاز في المتابعة الإدارية');addFacts(doc,parent,followup.rows,'v70-exec-metrics');for(const issue of followup.issues)el(doc,parent,'p',issue,'v70-warning');}
  if(!archived&&report.sourceUrl){const a=el(doc,parent,'a','المصدر: التقرير الأصلي في تمكين');a.href=report.sourceUrl;a.target='_blank';a.rel='noopener noreferrer';}
  else el(doc,parent,'p','المصدر: تمكين معلم','v70-exec-source');
  const reference=archived?report.snapshotOfficialReference:report.officialReference;
  if(reference)renderOfficialReference(doc,parent,reference);
  const practice=archived?report.snapshotPractice:report.practiceSample;
  if(practice)renderPracticeAnnex(doc,parent,practice,{archived});
  return parent;
}
const executiveCss=`
.v70-executive{color:#183d34;font-family:Arial,sans-serif}
.v70-exec-head{background:#eef5f0;border-top:6px solid #19604f;padding:20px 22px 14px;border-radius:0 0 8px 8px}
.v70-exec-head .v70-title{margin:7px 0;font-size:23px;line-height:1.45;border:0;padding:0}
.v70-exec-school{color:#44645a;font-weight:700;font-size:14px}
.v70-exec-subtitle{font-size:16px;color:#365f50}
.v70-exec-meta{margin:12px 0;color:#52665d;font-size:13px;border-bottom:1px solid #dce8e1;padding-bottom:10px}
.v70-exec-hero{margin:16px 0 12px;padding:20px;background:#f0f7f3;border:1px solid #d1e1d7;border-radius:10px;text-align:center}
.v70-exec-label{font-size:16px;font-weight:700}.v70-exec-value{display:block;font-size:42px;line-height:1.4;color:#185849;direction:ltr}
.v70-exec-track{height:13px;background:#dce8e1;border-radius:10px;overflow:hidden;margin:10px 0 0;direction:rtl}
.v70-exec-fill{height:100%;background:#19604f;border-radius:10px}
.v70-exec-metrics{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.v70-exec-metrics div{text-align:center;padding:14px 8px}.v70-exec-metrics dd{font-size:24px;color:#185849;line-height:1.3}
.v70-official-reference{margin-top:14px;border:1px solid #dce8e1;border-radius:8px;padding:10px;break-inside:avoid}.v70-official-reference h4{margin-top:0}.v70-practice-annex{margin-top:24px;border-top:3px solid #19604f;padding-top:14px}.v70-practice-annex .v70-title{font-size:20px}.v70-practice-facts{grid-template-columns:repeat(2,minmax(0,1fr))}.v70-practice-facts dd{color:#185849;font-size:18px}.v70-exec-metrics dt{font-size:13px}.v70-exec-source{margin-top:20px!important;border-top:1px solid #dce8e1;padding-top:10px;color:#52665d;font-size:12px}
@media screen and (max-width:480px){.v70-exec-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.v70-exec-head{padding:12px}.v70-exec-head .v70-title{font-size:20px}}
@media print{.v70-executive .v70-practice-annex{break-before:page;border-top:4pt solid #19604f;margin:0;padding-top:12pt}.v70-executive .v70-practice-facts{grid-template-columns:repeat(2,minmax(0,1fr))}.v70-executive .v70-practice-facts dd{font-size:15pt}.v70-executive .v70-exec-head{padding:12pt 15pt 10pt;break-inside:avoid}.v70-executive .v70-title{font-size:18pt;border:0}.v70-exec-meta{font-size:10pt}.v70-exec-hero{padding:15pt;break-inside:avoid}.v70-exec-value{font-size:34pt}.v70-exec-metrics{grid-template-columns:repeat(3,minmax(0,1fr))}.v70-exec-metrics dt{font-size:10pt}.v70-exec-metrics dd{font-size:19pt}.v70-exec-metrics div{padding:10pt 5pt}.v70-exec-source{font-size:10pt}.v70-executive{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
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
