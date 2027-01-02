import {createClient} from "npm:@supabase/supabase-js@2.49.8";
function sdEvidenceNorm(v){return String(v||'').normalize('NFKC').replace(/[\u064B-\u065F\u0670\u0640]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');}
const sdEvidenceTopics=[
 ['license','الرخصة المهنية للمعلمين',/رخص(?:ه|ات)?\s+(?:ال)?مهني|رخص\s+المهني|اختبار.{0,16}الرخص|رتب.{0,14}(?:متقدم|خبير)|استيفاء.{0,12}الرخص/],
 ['nafees','اختبارات نافس للطلاب',/نافس|اختبارات? (?:ال)?وطنيه/],
 ['aptitude','القدرات والتحصيلي',/اختبار.{0,14}(?:قدرات|تحصيلي)|قدرات.{0,12}تحصيلي/],
 ['gifted','الموهوبون والموهبة',/موهوب|مقياس موهبه|موهبه|روبوت/],
 ['professional_ethics','ميثاق أخلاقيات المهنة',/اخلاقيات.{0,14}(?:مهن|تعليم)|ميثاق.{0,14}(?:اخلاق|مهن)|سلوك.{0,12}وظيفي/],
 ['behavior','السلوك والانضباط المدرسي',/انضباط|سلوك.{0,14}(?:ايجابي|طلابي|مدرسي)|قواعد.{0,12}سلوك/],
 ['bullying','مكافحة التنمر',/تنمر|عنف.{0,12}مدرسي/],
 ['volunteer','التطوع وخدمة المجتمع',/تطوع|خدمه.{0,12}المجتمع/],
 ['partnership','الشراكة المجتمعية',/شراك.{0,10}(?:مجتمعي|مجتمع)|شراكات|مشاركه.{0,12}اوليا/],
 ['parent','أولياء الأمور والأسرة',/اوليا.{0,8}(?:امور|الامور)|ولي الامر|الاسر(?:ه|ي)|اسر.{0,10}الطلاب/],
 ['safety','الأمن والسلامة والإخلاء',/سلامه|اخلاء|حريق|طوارئ|امن.{0,9}مدرسي|طفاي/],
 ['maintenance','صيانة المرافق',/صيان|مرافق.{0,15}المبني|اعطال|اصلاح/],
 ['hygiene','النظافة والصحة',/نظاف|صحه.{0,12}مدرسي|تعقيم|نظافه شخصيه/],
 ['nutrition','التغذية المدرسية',/غذائ|تغذي|مقصف/],
 ['attendance','الحضور والغياب والاستئذان',/غياب|حضور.{0,10}(?:وانصراف|الطلاب|المعلمين)|استئذان|تاخر.{0,12}(?:صباحي|دراسي)/],
 ['self_eval','التقويم الذاتي المدرسي',/تقويم.{0,12}(?:مدرسي|ذاتي)|تقييم.{0,12}(?:مدرسي|ذاتي)|توصيات.{0,12}الهيئه/],
 ['plan','الخطة التشغيلية',/خط(?:ه|تها|ط).{0,12}تشغيلي/],
 ['improvement','خطة التحسين',/خط(?:ه|ط).{0,12}تحسين|جوانب.{0,12}(?:قوه|ضعف)|اوجه.{0,12}قصور/],
 ['class_visit','الزيارة الصفية وتقويم التدريس',/زيار(?:ه|ات).{0,12}صفي|تقويم.{0,12}(?:اقران|الاقران|الاداره)|ملاحظه.{0,12}صفي/],
 ['teacher_dev','النمو والتطوير المهني للمعلمين',/نمو.{0,10}مهني|تطوير.{0,12}مهني|تنميه.{0,12}مهني|تدريب.{0,14}(?:المعلم|منسوب)|مجتمع.{0,12}تعلم.{0,8}مهني|ورش.{0,12}المعلم/],
 ['assessment','تقويم أداء المتعلمين',/تقويم.{0,18}(?:المتعلم|الطلاب|نواتج|تحصيل)|تحليل.{0,16}(?:نتائج|درجات)|رصد.{0,12}درجات|ادوات.{0,12}تقويم|تقويم.{0,8}(?:تشخيصي|بنائي|ختامي)/],
 ['remediation','البرامج العلاجية والإثرائية',/علاجي|اثراي|اثرائي|فجوات.{0,12}تعلم|دعم.{0,12}متعثر/],
 ['learning_outcomes','نواتج التعلم والتحصيل',/نواتج.{0,10}تعلم|تحصيل.{0,10}دراسي|مستوي.{0,12}اتقان/],
 ['inclusion','ذوو الإعاقة والاحتياجات الخاصة',/اعاقه|اعاقات|احتياج.{0,12}خاص|ذو[وي].{0,12}احتياج|تربيه خاصه/],
 ['guidance','التوجيه الطلابي',/توجيه.{0,10}طلابي|ارشاد.{0,12}(?:طلابي|نفسي)|توجيه.{0,10}مهني/],
 ['career','التوجيه الأكاديمي والمهني للطلاب',/مستقبل.{0,12}(?:اكاديمي|مهني)|توجيه.{0,12}مهني|ميول.{0,12}مهني/],
 ['digital','التقنية والتعلم الرقمي',/تقني|رقمي|تكنولوج|منصات|تعلم.{0,12}الكتروني/],
 ['curriculum','المناهج والتوزيع والتحضير',/منهج|مناهج|توزيع.{0,14}(?:مقرر|منهج)|تحضير.{0,12}(?:درس|دروس)|خطه.{0,12}اسبوعي/],
 ['activity','النشاط الطلابي والإثراء',/نشاط.{0,12}طلابي|انشطه.{0,12}طلابي|مسابق.{0,12}(?:طلاب|ثقاف|علمي)|برامج.{0,12}اثرا/],
 ['resources','مصادر التعلم والمكتبة',/مصادر.{0,12}تعلم|مكتب(?:ه|ات)|مختبر|معمل/],
 ['governance','الصلاحيات والتكليفات',/صلاحيات|تكليف|وصف.{0,12}وظيفي|هيكل.{0,12}تنظيمي|توزيع.{0,12}مهام/],
 ['records','السجلات والبيانات الموثقة',/سجلي|سجلات|ارشيف|توثيق.{0,12}بيانات|بيانات.{0,12}دقيقه/],
 ['student_voice','استطلاع الرأي والرضا',/استطلاع|استبيان|استبانه|رضا|تغذيه.{0,12}راجعه/],
 ['innovation','الابتكار والبحث',/ابتكار|بحث.{0,12}علمي|مشاريع.{0,12}بحث/]
];
const sdEvidenceSpecific=new Set(['license','nafees','aptitude','gifted','professional_ethics','behavior','bullying','volunteer','partnership','parent','safety','maintenance','hygiene','nutrition','attendance','self_eval','plan','improvement','class_visit','teacher_dev','inclusion','guidance','career','curriculum','resources','governance','records','student_voice','innovation']);
const sdEvidenceStop=new Set(('مدرسه المدارس المدرسه مدرس تعمل تقوم تنفذ تقوم تنظم تنظيم تنفيذ تفعيل توفير توفر توفيرها تنظم تدريب تدريبيه برامج برنامج دورات دوره تحضيريه مراجع مواد مصادر داعمه دعم تحقق تحقيق تقوم تتضمن ضمن نحو وفق الامكانات المتاحه الوقت رسمي العمل جدول جميع كل على الى من في عن لل مع خلال بما التي الذي هذا هذه تلك وغيرها وغير ذلك اجراء اجراءات اساليب متنوعه متابعه تتابع تطوير تحسين تعزيز تشجع تحفز مؤشر مؤشرات قياس الاداء اداء اهداف هدف الهدف نسبه نسب نتائج نتيجه تقرير تقارير شواهد شاهد ملف رابط وثيقه تعليم تعليمي تربوي مهني اختبارات اختبار للاختبارات الاختبار المعلمين معلمين المعلم معلم معلمات المعلمات المنسوبين منسوبيها منسوبي منسوبين الموظفين الطلاب طلاب طالبات الطالبات المتعلمون المتعلمين المتعلم المتعلمات تعلم تعليم وسيله وسائل التحقق فعلي فعليه اقرب مناسبه محدده مختلفه استعمال استخدام استكمال فتره العام الدراسي مرحله مراحل').split(' '));
function sdEvidenceWords(v){const set=new Set();for(let w of sdEvidenceNorm(v).split(' ')){w=w.replace(/^(?:وال|بال|كال|فال|لل)/,'').replace(/^ال/,'');if(w.length>=3&&!sdEvidenceStop.has(w)&&!/^\d+$/.test(w))set.add(w)}return [...set];}
function sdEvidenceTopicKeys(v){const n=sdEvidenceNorm(v);return sdEvidenceTopics.filter(x=>x[2].test(n)).map(x=>x[0]);}
function sdEvidenceTopicLabels(keys){return keys.map(k=>sdEvidenceTopics.find(x=>x[0]===k)?.[1]).filter(Boolean);}
function sdEvidenceAudience(v){const n=sdEvidenceNorm(v),a=[];if(/معلم|معلمات|منسوب|موظف|الهيئه التعليميه/.test(n))a.push('teachers');if(/طلاب|طالبات|متعلمين|متعلمون|متعلمات|طالب|الصف .{0,8}(?:ابتدائي|متوسط|ثانوي)|نافس/.test(n))a.push('students');if(/اوليا|ولي الامر|الاسر/.test(n))a.push('families');return a;}
function sdEvidenceGate(element,source,kind='plan'){
 const detail=String(element.details||element.template_details||''),criterion=String(element.title||'')+' '+detail;
 const title=String(source.title||''),program=String(source.program_title||''),primary=[title,program,source.description,source.subject,source.evidence_title].filter(Boolean).join(' '),context=[source.goal,source.indicator,source.standard,source.execution_methods,source.achievement_indicator].filter(Boolean).join(' ');
 const target=sdEvidenceTopicKeys(criterion),primaryTopics=sdEvidenceTopicKeys(primary),titleTopics=sdEvidenceTopicKeys(title),contextTopics=sdEvidenceTopicKeys(context);
 const specific=target.filter(x=>sdEvidenceSpecific.has(x)),shared=target.filter(x=>primaryTopics.includes(x));
 const required=sdEvidenceWords(detail||criterion),core=new Set(sdEvidenceWords(primary)),ctx=new Set(sdEvidenceWords(context));
 const coreHits=required.filter(x=>core.has(x)),contextHits=required.filter(x=>ctx.has(x)),aud=sdEvidenceAudience(criterion),srcAud=sdEvidenceAudience(primary);
 const deny=reason=>({allowed:false,reason,target,shared,primaryTopics,contextTopics,coreHits,contextHits,aud,srcAud});
 if(!detail.trim())return deny('لا توجد أمثلة وتفاصيل كافية.');
 if(target.includes('license')&&!primaryTopics.includes('license'))return deny('المطلوب الرخصة المهنية للمعلمين وليس اختبارات الطلاب أو التدريب العام.');
 if(target.includes('license')&&titleTopics.includes('nafees')&&!titleTopics.includes('license'))return deny('شاهد نافس يخص الطلاب ولا يثبت دعم الرخصة المهنية.');
 if(target.includes('professional_ethics')&&!primaryTopics.includes('professional_ethics'))return deny('لا يوجد ارتباط صريح بميثاق أخلاقيات المهنة.');
 if(aud.length===1&&srcAud.length===1&&aud[0]!==srcAud[0])return deny('الفئة المستهدفة مختلفة عن المؤشر.');
 if(specific.length&&!specific.some(x=>primaryTopics.includes(x)))return deny('لا يظهر الموضوع المحدد في اسم أو وصف الشاهد/البرنامج؛ لا يكفي الهدف العام.');
 const specificTitle=titleTopics.filter(x=>sdEvidenceSpecific.has(x));if(specific.length&&specificTitle.length&&!specificTitle.some(x=>target.includes(x))&&!coreHits.some(w=>sdEvidenceWords(title).includes(w)))return deny('عنوان الوثيقة يشير إلى موضوع مختلف.');
 if(kind==='tamkeen'&&source.source_type==='ee_evaluation'&&(target.includes('license')||target.includes('self_eval')||target.includes('plan')||target.includes('professional_ethics')))return deny('تقويم التدريس لا يثبت هذا المتطلب المؤسسي المحدد.');
 if(source.kind==='plan_reference'&&!target.includes('plan'))return deny('رابط الخطة العام ليس شاهدًا محددًا لهذا المؤشر.');
 if(!shared.length&&coreHits.length<2)return deny('لا يوجد تطابق موضوعي كافٍ في الشاهد نفسه.');
 return {allowed:true,reason:'توجد صلة موضوعية تحتاج تحققًا من المحتوى.',target,shared,primaryTopics,contextTopics,coreHits,contextHits,aud,srcAud};
}

const sdActionLabels=[
 ['دورة أو ورشة تدريبية',/دور(?:ه|ات)|ورش|تدريب|لقاء تدريبي/],['مواد أو نماذج أو مراجع تدريبية',/مواد.{0,14}تدريبي|مراجع|نماذج|مذكرات|اسئله|حقائب/],['تخصيص وقت أو جدول',/جدول|تخصيص.{0,14}وقت|ساعات|وقت رسمي/],['تقرير أو سجل موثق',/تقرير|سجل|محضر|توثيق|وثيقه/],['نتائج وتحليل وفجوات',/تحليل|نتائج|فجوات|نسب|مستويات/],['متابعة أو تقييم',/متابع|تقييم|تقويم|قياس|رصد/],['تنفيذ وإجراءات',/تنفيذ|اجراء|تطبيق|فعالي/],['اجتماع أو تعاون',/اجتماع|مجموعات|تعاون|مجتمع تعلم/],['توعية ونشر',/توعي|نشر|تثقيف|اعلان/],['شهادات أو إقرارات',/شهادات|اقرار|توقيع|اعتماد/],['خطط وأهداف',/خطه|خطط|هدف|اهداف/],['استطلاع أو استبانة',/استطلاع|استبان|استبيان/],['صور ومرفقات',/صور|مرفق|ملف/],['تكريم وتحفيز',/تكريم|تحفيز|مكافا/]
];
function sdEvidenceActionLabels(v){const n=sdEvidenceNorm(v);return sdActionLabels.filter(x=>x[1].test(n)).map(x=>x[0]);}
function sdSafeCriterion(v){return String(v||'').replace(/https?:\/\/\S+|www\.\S+|\S+@\S+\.\S+|(?:\+?\d[\d\s-]{7,}\d)/g,'[محجوب]').slice(0,2200);}

const VERSION="V68.16-content-features-3";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,x-client-info,apikey,content-type","Access-Control-Allow-Methods":"POST,OPTIONS"};
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store"}});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sha=async text=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text))),x=>x.toString(16).padStart(2,"0")).join("");
const norm=sdEvidenceNorm;
const dimensions={indicator:30,details:30,examples:20,practice:10,validity:10};
function safeLabel(label){const s=String(label||"");return /^(صفحة \d+|مقطع Word \d+|شريحة \d+|ورقة \d+، مجموعة \d+|الصورة \(نص OCR\)|النص)$/.test(s)?s:"موضع في الملف";}
function profile(e,file,n){
 const valid=(Array.isArray(file.pages)?file.pages:[]).filter(p=>p&&typeof p.text==="string"&&p.text.trim()).slice(0,100);
 if(!valid.length||file.index_state==="unreadable")return null;
 // Gate uses content solely, not the filename or folder description.
 const content=valid.map(p=>p.text).join("\n").slice(0,160000);
 const gate=sdEvidenceGate(e,{title:"",description:content},"external");
 if(!gate.allowed)return {rejected:gate.reason};
 const detail=sdEvidenceWords(e.details),criterion=sdEvidenceWords(e.title),topic=sdEvidenceTopicKeys(e.title+" "+e.details);
 // Only terms from the public criterion may leave the local analysis. Keep each
 // illustrative example separate to distinguish actual semantic relevance from a generic topic hit.
 const requiredActions=sdEvidenceActionLabels(e.details);
 const examples=String(e.details||"").split(/[،؛;\n]+/).map((v,i)=>({id:i+1,words:sdEvidenceWords(v)})).filter(v=>v.words.length>=3).slice(0,16);
 const pages=valid.map((p,i)=>{
  const words=new Set(sdEvidenceWords(p.text)), matched=detail.filter(w=>words.has(w)), core=criterion.filter(w=>words.has(w));
  const shared=sdEvidenceTopicKeys(p.text).filter(x=>topic.includes(x)),text=norm(p.text),actions=sdEvidenceActionLabels(p.text);
  // The existence of a report/template or a future action is not evidence of execution.
  const template=/(?:^| )(?:(?:نموذج|استماره) فارغ(?:ه)?|مسوده|خطه مقترحه|غير منفذ(?:ه)?|لم (?:يتم|ينفذ))(?: |$)/.test(text);
  const future=/(?:^| )(?:سيتم|سوف|مقترح(?:ه)?)(?: |$)/.test(text);
  const completed=/(?:^| )(?:تم|تمت|جري) (?:تنفيذ|تطبيق|عقد|اقامه|تفعيل|رصد|متابعه|مشاركه|تدريب|زياره)(?: |$)/.test(text);
  const measured=/(?:^| )(?:عدد (?:المشاركين|الحضور|المستفيدين)|نسبه (?:الانجاز|التنفيذ|الحضور)) [٠-٩0-9]+(?: |$)/.test(text);
  const planOnly=template||(future&&!completed);
  const practice=!planOnly&&(completed||measured);
  const exampleActions=actions.filter(a=>requiredActions.includes(a));
  const reference_matches=examples.map(x=>({example_id:x.id,matched_words:x.words.filter(w=>words.has(w)),reference_word_count:x.words.length})).filter(x=>x.matched_words.length>=3&&x.matched_words.length/x.reference_word_count>=0.5);
  const audience=sdEvidenceAudience(p.text);
  const dated=/\b(?:19|20|14)\d{2}\b|[٠-٩]{4}|(?:\d{1,2}[/.-]){2}\d{2,4}/.test(p.text);
  return {ordinal:i+1,label:safeLabel(p.label),topic_labels:sdEvidenceTopicLabels(shared),audience,reference_matches,matched_detail_words:matched.slice(0,20),matched_indicator_words:core.slice(0,12),actions,matched_example_actions:exampleActions,practice_signal:practice,plan_only_signal:planOnly,date_signal:dated,rank:shared.length*8+matched.length*2+core.length*3+reference_matches.length*5+(practice?2:0)};
 }).filter(p=>p.topic_labels.length>0||p.matched_indicator_words.length>0||p.matched_detail_words.length>=2).sort((a,b)=>b.rank-a.rank).slice(0,12);
 if(!pages.length)return {rejected:"لا توجد مواضع واضحة تربط المحتوى بالمؤشر."};
 const matches=[...new Set(pages.flatMap(p=>p.matched_detail_words))];
 const evidence={candidate_id:n,read_state:file.index_state,matched_topics:sdEvidenceTopicLabels(gate.shared),public_criterion_words:gate.coreHits.slice(0,24),reference_examples:examples,detail_coverage:detail.length?Math.round(100*matches.length/detail.length):0,page_features:pages.map(({label,rank,...p})=>p)};
 return {evidence,pages,practice:pages.some(x=>x.practice_signal&&!x.plan_only_signal),partial:file.index_state!=="read",referenceSupport:pages.some(p=>p.reference_matches.length>0&&p.topic_labels.length>0)};
}
function reject(file,reason){return {file_id:file.id,recommended:false,supporting:false,score:null,reason,locations:[],missing:[],analysis_basis:"content_gate",engine_version:VERSION};}
function scoreResult(file,prof,m){
 if(!m||!m.dimensions||typeof m.reason!=="string"||!m.reason.trim())return reject(file,"لم يثبت التحليل ملاءمة المحتوى بما يكفي.");
 const values={};for(const [key,max] of Object.entries(dimensions)){const v=m.dimensions[key];if(!Number.isInteger(v)||v<0||v>max)return reject(file,"نتيجة تقييم غير صالحة؛ أعد التحليل.");values[key]=v;}
 const ords=new Set((Array.isArray(m.locations)?m.locations:[]).filter(Number.isInteger));
 const cited=prof.pages.filter(p=>ords.has(p.ordinal));
 if(!cited.length)return reject(file,"لم يحدد التحليل موضعًا حقيقيًا للصلة في الملف.");
 const citedPractice=cited.some(p=>p.practice_signal&&!p.plan_only_signal);
 const citedExamples=cited.some(p=>p.matched_example_actions.length>0||p.reference_matches.length>0);
 if(!citedPractice)values.practice=0;
 // The official field combines examples/details. Score examples only against
 // concrete action types from that field, and never invent separate examples.
 if(!citedExamples)values.examples=0;
 // Unread portions and uncertain validity cannot be scored as confirmed.
 values.validity=Math.min(values.validity,prof.partial?2:5);
 if(prof.partial){values.details=Math.min(values.details,20);values.examples=Math.min(values.examples,12);}
 const locations=cited.map(p=>p.label);
 const score=Object.values(values).reduce((a,b)=>a+b,0);
 const recommended=m.kind==="direct"&&score>=60&&values.indicator>=20&&values.details>=12&&locations.length>0;
 // Supporting evidence is an independent outcome, not a relaxed direct recommendation.
 // Require actual same-page coverage of a reference example and explicit model classification.
 const supporting=!recommended&&m.kind==="supporting"&&score>=45&&values.indicator>=15&&values.details>=15&&values.examples>=6&&locations.length>0&&prof.referenceSupport&&prof.pages.some(p=>ords.has(p.ordinal)&&p.reference_matches.length>0&&p.topic_labels.length>0);
 return {file_id:file.id,recommended,supporting,score,reason:sdSafeCriterion(m.reason).slice(0,800),dimensions:values,locations:[...new Set(locations)],missing:[...(Array.isArray(m.missing)?m.missing.filter(x=>typeof x==="string").slice(0,5).map(x=>sdSafeCriterion(x).slice(0,200)):[]),...(prof.partial?["القراءة جزئية؛ راجع المواضع غير المقروءة."]:[]),...(!citedPractice?["إثبات الممارسة الفعلية يحتاج تحققًا من المواضع المشار إليها."]:[]),...(!citedExamples?["لم تثبت مواضع صريحة لأمثلة/إجراءات المرجع؛ راجعها يدويًا."]:[]),"تحقق من تاريخ الوثيقة وصلاحيتها وأصالتها يدويًا."],analysis_basis:"read_content_features",engine_version:VERSION};
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 try{
  const auth=req.headers.get("Authorization");if(!auth?.startsWith("Bearer "))return reply({error:"Unauthorized"},401);
  const db=createClient(Deno.env.get("SUPABASE_URL"),Deno.env.get("SUPABASE_ANON_KEY"),{global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}});
  const user=await db.auth.getUser();if(user.error||!user.data?.user||user.data.user.is_anonymous===true)return reply({error:"Unauthorized"},401);
  const {school_id:sid,element_id:eid,file_ids:ids}=await req.json();if(!uuid.test(sid||"")||!uuid.test(eid||"")||!Array.isArray(ids)||ids.length<1||ids.length>15||ids.some(x=>typeof x!=="string"||!uuid.test(x)))return reply({error:"Invalid request"},400);
  const allowed=await db.rpc("sd_can_manage_school",{p_school_id:sid});if(allowed.error||allowed.data!==true)return reply({error:"لا توجد صلاحية"},403);
  const {data:e,error:ee}=await db.from("sd_elements").select("id,title,details").eq("school_id",sid).eq("id",eid).eq("is_active",true).maybeSingle();if(ee||!e)return reply({error:"العنصر غير متاح"},403);
  if(!String(e.details||"").trim())return reply({error:"لا توجد أمثلة وتفاصيل معتمدة"},422);
  const criterionHash=await sha(e.title+"\n"+e.details);
  const [fr,cr]=await Promise.all([db.from("sd_external_files").select("id,content_sha256,index_state,pages,indexed_at,sd_external_folders!inner(archived)").eq("school_id",sid).in("id",[...new Set(ids)]).eq("present",true).eq("sd_external_folders.archived",false),db.from("sd_external_assessments").select("file_id,content_sha256,result").eq("school_id",sid).eq("element_id",eid).eq("criterion_hash",criterionHash).eq("engine_version",VERSION).in("file_id",ids)]);
  if(fr.error||cr.error)return reply({error:"تعذر قراءة الفهرس الخاص بالمدرسة"},502);if(fr.data.length!==new Set(ids).size)return reply({error:"ملفات غير متاحة للمدرسة"},403);
  const cache=new Map(cr.data.map(x=>[x.file_id,x])),results=[],pending=[],fresh=[];
  for(const f of fr.data){const saved=cache.get(f.id);if(saved?.content_sha256===f.content_sha256&&saved.result?.indexed_at===f.indexed_at){results.push(saved.result);continue;}
   const p=profile(e,f,pending.length+1);if(!p||p.rejected){fresh.push({f,r:reject(f,p?.rejected||"لم يُقرأ محتوى قابل للتحليل.")});continue;}pending.push({f,p});
  }
  if(pending.length){
   const key=Deno.env.get("OPENAI_API_KEY");if(!key)return reply({error:"خدمة الذكاء غير مهيأة"},503);
   const prompt="أنت خبير تقويم مدرسي. حلل المؤشر وأمثلته وتفاصيله مع خصائص مأخوذة من محتوى الملفات المقروءة، لا أسماء الملفات. الخصائص ليست نص الوثيقة الكامل ولا تثبت أصالتها. لا تخترع وقائع أو تواريخ أو ممارسات. فرق بين شاهد مباشر، مساند، ونموذج/خطة غير منفذة. قيّم ملاءمة موضوع المؤشر (indicator) بذاتها استنادًا إلى الموضوع والفئة المستهدفة وعبارات المؤشر والمرجع المتطابقة في الصفحة؛ عدم وجود دليل تنفيذ ليس انعدام صلة موضوعية، ويخص بند الممارسة لا بند الموضوع. لا تمنح درجة ملاءمة عالية لمجرد كلمات عامة أو تطابق موضوع واسع. reference_matches تتضمن كلمات من المثال المرجعي العام متطابقة في الصفحة نفسها، لا نص الملف أو إثبات التنفيذ. أدلة إرشادية أو مواد توعوية متصلة فعلا بالمؤشر قد تكون مساندة لا تثبت حدوث النشاط. صنّف kind=direct أو supporting أو unsuitable بحسب قوة الصلة ونوع الإثبات. استبعد اختلاف الموضوع والفئة. لا تخلط نافس والرخصة المهنية. أعط لكل مرشح نتيجة JSON فقط بصيغة {results:[{candidate_id:1,kind:'supporting',dimensions:{indicator:0,details:0,examples:0,practice:0,validity:0},reason:'سبب محدد مرتبط بالمؤشر دون دعوى تحقق',locations:[1],missing:['متطلب غير مثبت']}]}؛ النقاط أعداد صحيحة من 0 حتى: indicator 30,details 30,examples 20,practice 10,validity 10. لا تمنح الممارسة إذا لم يوجد practice_signal في الموضع المستشهد به، ولا تمنح الأمثلة بلا reference_matches أو matched_example_actions في الموضع المشار إليه. حقل examples_and_details هو المرجع الموحّد؛ لا تخترع تقسيمًا رسميًا له. لا تعتبر نموذجًا فارغًا ممارسة. ولا الصلاحية المؤكدة من date_signal وحدها. لا تختلق اقتباسات؛ استخدم فقط أرقام ordinal الفعلية من page_features. إذا كانت الصلة ضعيفة أعط درجة منخفضة ولا ترشحه. اكتب السبب والنواقص بالعربية الواضحة بلا مصطلحات تقنية إنجليزية مثل date_signal. النتائج تقدير داخلي يتطلب مراجعة بشرية.";
   const response=await fetch("https://api.openai.com/v1/chat/completions",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({model:Deno.env.get("OPENAI_MODEL")||"gpt-4.1-mini",temperature:0.1,max_completion_tokens:6500,response_format:{type:"json_object"},messages:[{role:"system",content:prompt},{role:"user",content:JSON.stringify({criterion:{title:sdSafeCriterion(e.title),examples_and_details:sdSafeCriterion(e.details)},candidates:pending.map(x=>x.p.evidence)})}]}),signal:AbortSignal.timeout(85000)});
   if(!response.ok)return reply({error:"تعذر التحليل الذكي؛ لم تُمنح درجات تقديرية"},502);
   const raw=await response.json(),out=JSON.parse(raw.choices?.[0]?.message?.content||"{}");if(!Array.isArray(out.results))return reply({error:"استجابة التحليل غير صالحة"},502);
   const map=new Map();for(const m of out.results){if(Number.isInteger(m?.candidate_id)&&m.candidate_id>=1&&m.candidate_id<=pending.length&&!map.has(m.candidate_id))map.set(m.candidate_id,m);}
   for(let i=0;i<pending.length;i++){const {f,p}=pending[i];fresh.push({f,r:scoreResult(f,p,map.get(i+1))});}
  }
  if(fresh.length){
   const save=await db.from("sd_external_assessments").upsert(fresh.map(({f,r})=>({school_id:sid,element_id:eid,file_id:f.id,content_sha256:f.content_sha256,criterion_hash:criterionHash,engine_version:VERSION,result:{...r,indexed_at:f.indexed_at},assessed_at:new Date().toISOString()})),{onConflict:"school_id,element_id,file_id"});
   if(save.error)return reply({error:"تعذر حفظ نتيجة التحليل"},502);
   results.push(...fresh.map(({f,r})=>({...r,indexed_at:f.indexed_at})));
  }
  return reply({success:true,version:VERSION,results,review_required:true});
 }catch{return reply({error:"تعذر تحليل محتوى الشواهد"},500);}
});
