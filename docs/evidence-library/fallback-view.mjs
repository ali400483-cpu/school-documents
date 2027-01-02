import {buildFallbackDecision} from './fallback-adapter.mjs';
const labels={existing_evidence:'الشواهد القائمة',plan:'الخطة التشغيلية',tamkeen:'تمكين',external:'المجلدات الخارجية',manual_reference:'دليل المعايير والروابط اليدوية'};
const states={complete:'فحص مكتمل',incomplete:'فحص غير مكتمل',unavailable:'تعذر الوصول',not_linked:'غير مربوط',metadata_only:'العنوان أو البيانات الوصفية فقط',available_content_reviewed:'فُحص المحتوى المتاح ولم تثبت تغطية جميع الملفات'};
function el(doc,parent,tag,text){const n=doc.createElement(tag);if(text)n.textContent=text;parent.append(n);return n;}
// Only a draft/staging panel. There is deliberately no approve or save button.
export function mountFallbackPanel(doc,parent,{index,context,response,sourceCatalog,stagingEnabled=false}={}){
 if(stagingEnabled!==true)return null;
 const result=buildFallbackDecision(index,context,response);
 const section=el(doc,parent,'section');section.dataset.libraryFallback='draft';section.setAttribute('role','status');
 el(doc,section,'h3','مكتبة الشواهد — مراجعة مقترح');
 el(doc,section,'p',result.message||'تعذر التحقق من المدرسة أو المرجع أو نتائج البحث. لم يتم إنشاء مقترح.');
 if(result.gaps?.length){const ul=el(doc,section,'ul');for(const s of result.gaps)el(doc,ul,'li',(labels[s.id]||s.id)+' — '+states[s.state]+(s.unreviewedMetadata?'؛ توجد روابط أو عناوين تحتاج فحصًا':''));}
 if(result.proposal){el(doc,section,'h4',result.state==='complete_supporting_first'?'متطلبات استكمال الشاهد المساند':'الشاهد المقترح المطلوب');el(doc,section,'p',result.proposal.requirements);
  el(doc,section,'p','مصادر مقترحة للتحقق وليست اتصالًا مثبتًا: '+result.proposal.sourceCandidates.map(k=>sourceCatalog?.[k]||k).join('، '));el(doc,section,'p','المقترح مسودة للمراجعة؛ لا يُحتسب شاهدًا ولا يُضاف إلى الخطة تلقائيًا.');}
 return {section,result};
}
