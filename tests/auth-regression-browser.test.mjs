import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const html=await readFile(new URL('../index.html',import.meta.url));
const syntheticClient=String.raw`
window.supabase={createClient(url,key,options){
  const storageKey=options.auth.storageKey;
  const session=()=>localStorage.getItem(storageKey)?{access_token:'fixture-token'}:null;
  const state=window.__fixture={storageKey,loginCalls:0,recoveryCalls:0,updates:0,signOutCalls:0,lastRedirect:null};
  const ok=data=>({data,error:null});
  const fail=message=>({data:null,error:{message}});
  return {
    auth:{
      getSession:async()=>ok({session:session()}),
      getUser:async()=>ok({user:{id:'fixture-user',email:'admin@example.invalid'}}),
      signInWithPassword:async({email,password})=>{
        state.loginCalls++;
        if(!['admin@example.invalid','viewer@example.invalid'].includes(email)||password!=='fixture-only-pass')return fail('Invalid login credentials');
        localStorage.setItem(storageKey,email);
        return ok({session:session()});
      },
      resetPasswordForEmail:async(email,{redirectTo})=>{
        state.recoveryCalls++;state.lastRedirect=redirectTo;
        return email==='fail@example.invalid'?fail('synthetic mail failure'):ok({});
      },
      onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),
      updateUser:async()=>{state.updates++;return ok({})},
      signOut:async()=>{state.signOutCalls++;localStorage.removeItem(storageKey);return ok({})}
    },
    rpc:async(name)=>name==='sd_is_super_admin'?ok(false):fail('unexpected fixture RPC'),
    from(name){
      const data=name==='sd_members'?(localStorage.getItem(storageKey)==='admin@example.invalid'?[{school_id:'fixture-school',role:'school_admin',is_active:true,full_name:'Fixture Admin'}]:[]):[];
      const q={select:()=>q,eq:()=>q,order:()=>q,then:(resolve,reject)=>Promise.resolve(ok(data)).then(resolve,reject)};
      return q;
    }
  }
}};`;

test('authentication UI: rejected credentials, valid login, session reload, recovery request/error, and denied role (offline fixture)',async()=>{
  const server=createServer((req,res)=>{
    if(req.url!=='/'){res.writeHead(404);res.end();return;}
    res.writeHead(200,{'content-type':'text/html; charset=utf-8'});res.end(html);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  let browser;
  try{
    browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
    const context=await browser.newContext({serviceWorkers:'block'});
    const blocked=[];
    await context.route('**/*',async route=>{
      const u=new URL(route.request().url());
      if(u.origin===origin)return route.continue();
      if((u.hostname==='cdn.jsdelivr.net'||u.hostname==='unpkg.com')&&u.pathname.includes('@supabase/supabase-js'))return route.fulfill({status:200,contentType:'application/javascript',body:syntheticClient});
      blocked.push(u.hostname);return route.abort();
    });
    const page=await context.newPage(), errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const waitStatus=text=>page.locator('#status').filter({hasText:text}).waitFor({timeout:5000});
    const submit=async(email,password)=>{
      await page.locator('#email').fill(email);await page.locator('#password').fill(password);await page.locator('#loginForm button').click();
    };
    await page.goto(origin+'/');
    await waitStatus('يرجى تسجيل الدخول');
    assert.equal(await page.locator('#content').isVisible(),false);
    await submit('admin@example.invalid','wrong-fixture-password');
    await waitStatus('Invalid login credentials');
    assert.equal(await page.locator('#login').isVisible(),true);
    assert.equal(await page.locator('#content').isVisible(),false);
    await submit('admin@example.invalid','fixture-only-pass');
    await page.locator('#schoolPicker').waitFor({state:'visible'});
    assert.equal(await page.locator('#login').isVisible(),false);
    assert.equal(await page.locator('#password').inputValue(),'');
    assert.equal(await page.evaluate(()=>window.__fixture.storageKey),'school-documents-auth-v12');
    await page.reload();
    await page.locator('#schoolPicker').waitFor({state:'visible'});
    assert.equal(await page.evaluate(()=>window.__fixture.loginCalls),0);
    assert.equal(await page.locator('#login').isVisible(),false);
    // A distinct synthetic context cannot see the first context's session.
    const other=await browser.newContext({serviceWorkers:'block'});
    await other.route('**/*',async route=>{
      const u=new URL(route.request().url());
      if(u.origin===origin)return route.continue();
      if((u.hostname==='cdn.jsdelivr.net'||u.hostname==='unpkg.com')&&u.pathname.includes('@supabase/supabase-js'))return route.fulfill({status:200,contentType:'application/javascript',body:syntheticClient});
      return route.abort();
    });
    const p2=await other.newPage();await p2.goto(origin+'/');
    await p2.locator('#login').waitFor({state:'visible'});
    await p2.locator('#email').fill('admin@example.invalid');
    await p2.locator('#forgotPassword').click();
    await p2.locator('#status').filter({hasText:'إذا كان البريد مسجلاً'}).waitFor();
    const recovery=await p2.evaluate(()=>({calls:window.__fixture.recoveryCalls,redirect:window.__fixture.lastRedirect}));
    assert.equal(recovery.calls,1);
    // Existing baseline only: this address is NOT evidence that real mail or the URL works.
    assert.ok(['https://ali400483-cpu.github.io/school-documents/','https://documents.tamkeen-schools.com/'].includes(recovery.redirect));
    await p2.locator('#email').fill('fail@example.invalid');await p2.locator('#forgotPassword').click();
    await p2.locator('#status').filter({hasText:'تعذر إرسال رسالة الاستعادة'}).waitFor();
    assert.equal(await p2.locator('#forgotPassword').isEnabled(),true);
    await p2.locator('#email').fill('viewer@example.invalid');await p2.locator('#password').fill('fixture-only-pass');
    await p2.locator('#loginForm button').click();
    await p2.locator('#status').filter({hasText:'غير مخول بإدارة مدرسة'}).waitFor();
    assert.equal(await p2.locator('#content').isVisible(),false);
    assert.equal(await p2.locator('#schoolPicker').isVisible(),false);
    assert.equal(await page.locator('#schoolPicker').isVisible(),true);
    // An expired recovery link must never update credentials.
    await p2.evaluate(()=>localStorage.removeItem('school-documents-auth-v12'));
    await p2.goto(origin+'/#type=recovery');await p2.reload();
    await p2.locator('#recoveryPanel').waitFor({state:'visible'});
    await p2.locator('#newPassword').fill('fixture-new-password');await p2.locator('#confirmPassword').fill('fixture-new-password');
    await p2.locator('#savePassword').click();
    await p2.locator('#recoveryMessage').filter({hasText:'انتهت صلاحية الرابط'}).waitFor();
    assert.equal(await p2.evaluate(()=>window.__fixture.updates),0);
    assert.deepEqual(errors,[]);
    assert.ok(!blocked.some(host=>host.endsWith('.supabase.co')),'fixture must not make requests to production');
  }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
});
