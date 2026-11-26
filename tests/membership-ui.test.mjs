import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {build} from 'esbuild';import {JSDOM} from 'jsdom';import {harness} from './harness.mjs';
const until=async fn=>{for(let i=0;i<250;i++){if(fn())return;await new Promise(r=>setTimeout(r,10));}throw Error('UI timed out');};
const bundle=async file=>(await build({entryPoints:[new URL('../assets/'+file,import.meta.url).pathname],bundle:true,write:false,format:'iife',globalName:'MembershipUI'})).outputFiles[0].text;
test('member booking form and admin approval work with actual SQL and API',async()=>{
 const h=await harness(),ok=async(a,p={},s)=>{const r=await h.call(a,p,s);assert.equal(r.status,200,JSON.stringify(r.data));return r.data;},password='Preview!Safe2026';
 await ok('register',{linkToken:await h.bootstrap(),username:'slowsix',password,name:'관리자'});const admin=(await ok('login',{username:'slowsix',password})).sessionToken;
 const link=await ok('member_invite',{tier:'friends'},admin);await ok('register',{linkToken:link.url.split('=')[1],username:'friend',password,name:'친구',gender:'여성',age_group:'30대',phone:'01000000000',purposes:['보드게임']});const pending=(await ok('member_people',{},admin)).items.find(x=>x.username==='friend');await ok('member_person_save',{id:pending.id,version:pending.version,tier:'friends',status:'active'},admin);const member=(await ok('login',{username:'friend',password})).sessionToken;
 const dom=new JSDOM(await readFile(new URL('../membership.html',import.meta.url),'utf8'),{url:'https://slowsixon.com/membership.html',runScripts:'outside-only'}),w=dom.window,$=id=>w.document.getElementById(id);w.crypto.randomUUID=()=>crypto.randomUUID();w.AbortController=AbortController;w.localStorage.setItem('ss-member-session',member);w.confirm=()=>true;
 w.fetch=async(url,opts)=>{const b=JSON.parse(opts.body),r=await h.call(b.action,b,b.sessionToken);return new Response(JSON.stringify(r.data),{status:r.status});};
 let ad;
 try{
  w.eval(await bundle('membership.js'));await until(()=>$('booking-calendar').children.length>7);assert.equal($('member-tier').textContent,'슬로우식스 프렌즈');assert.match($('coupon-balance').textContent,/1\/1/);assert.equal($('booking-end-hour').value,'21');assert.deepEqual(Array.from($('calendar-space').options,x=>x.value),['on','p','d']);assert.equal($('calendar-space').value,'on');$('calendar-space').value='p';$('calendar-space').dispatchEvent(new w.Event('change'));assert.equal($('booking-space').value,'p');assert.deepEqual(Array.from($('booking-guests').options,x=>x.value),['8','9']);$('booking-space').value='d';$('booking-space').dispatchEvent(new w.Event('change'));assert.equal($('calendar-space').value,'d');assert.equal($('booking-guests').options.length,7);assert.equal($('booking-guests').options[6].value,'12');$('calendar-space').value='on';$('calendar-space').dispatchEvent(new w.Event('change'));$('booking-guests').value='6';$('booking-hour').value='23';$('booking-end-hour').value='1';$('booking-form').dispatchEvent(new w.Event('input'));assert.match($('booking-end').textContent,/다음 날.*01:00.*총 2시간/);$('booking-hour').value='18';$('booking-end-hour').value='21';$('booking-form').dispatchEvent(new w.Event('input'));assert.match($('booking-end').textContent,/총 3시간/);
  const date=new Date(Date.now()+3*86400000+9*3600000).toISOString().slice(0,10);$('booking-date').value=date;await until(()=>$('coupon-wallet').querySelector('button'));assert.equal($('booking-coupon'),null);assert.equal($('booking-special'),null);const choose=()=>$('coupon-wallet').querySelector('button').click();choose();assert.match($('booking-breakdown').textContent,/쿠폰 3,000원/);choose();assert.doesNotMatch($('booking-breakdown').textContent,/쿠폰/);choose();$('booking-form').dispatchEvent(new w.Event('input'));assert.match($('booking-breakdown').textContent,/12%/);assert.match($('booking-breakdown').textContent,/쿠폰 3,000원/);
  $('booking-form').dispatchEvent(new w.Event('submit',{cancelable:true}));await until(()=>$('my-bookings').textContent.includes('관리자 승인대기 중'));assert.match($('coupon-balance').textContent,/0\/1/);await until(()=>$('coupon-wallet').textContent.includes('예약에 사용 중'));assert.equal($('coupon-wallet').querySelector('button'),null);assert.doesNotMatch($('booking-breakdown').textContent,/쿠폰/);
  const approvalLink=await ok('member_invite',{tier:'friends'},admin);await ok('register',{linkToken:approvalLink.url.split('=')[1],username:'newfriend',password,name:'새 친구',gender:'남성',age_group:'20대',phone:'01000000000',purposes:['보드게임']});
  ad=new JSDOM('<div id="root"></div>',{url:'https://slowsixon.com/admin.html',runScripts:'outside-only'});ad.window.confirm=()=>true;ad.window.eval(await bundle('membership-admin.js'));let notice='';const adminCalls=[];const panel=ad.window.MembershipUI.mountMembershipAdmin(ad.window.document.getElementById('root'),(a,p)=>{adminCalls.push(a);return ok(a,p,admin);},m=>notice=m);await h.db.query("update ss_admin.members set phone='' where person_id=$1",[pending.id]);
  await panel.load();
  const people=Array.from(ad.window.document.querySelectorAll('#ma-people .member-person'));
  assert.match(people.find(row=>row.querySelector('h3').textContent==='새 친구 · newfriend').textContent,/연락처 010-0000-0000/);
  assert.match(people.find(row=>row.querySelector('h3').textContent==='친구 · friend').textContent,/연락처 미등록/);
  await ok('member_phone_save',{phone:'01012345678',version:1},member);
  await panel.load();
  assert.match(ad.window.document.getElementById('ma-people').textContent,/연락처 010-1234-5678/);
  assert.equal(ad.window.document.getElementById('ma-coupon-form'),null);const approve=Array.from(ad.window.document.querySelectorAll('#ma-people button')).find(b=>b.textContent==='가입 승인');assert.ok(approve);approve.click();await until(()=>notice.includes('가입을 승인했습니다'));assert.equal((await ok('login',{username:'newfriend',password})).user.status,'active');
  const inbox=ad.window.document.getElementById('ma-inbox');
  assert.equal(ad.window.document.getElementById('ma-alimtalk-jobs'),null);
  assert.equal(ad.window.document.getElementById('ma-sc-status'),null);
  assert.equal(adminCalls.some(action=>action.startsWith('member_sc_')||action.startsWith('member_alimtalk')),false);
  assert.equal(Array.from(ad.window.document.querySelectorAll('button')).some(button=>button.textContent==='스클 일정 연동'),false);
  const requestRow=inbox.querySelector('details');
  assert.equal(requestRow.open,false);
  assert.match(requestRow.querySelector('summary').textContent,/관리자 승인대기 중.*친구.*슬로우식스ON/);
  requestRow.querySelector('summary').click();
  assert.equal(requestRow.open,true);
  assert.match(inbox.textContent,/친구/);inbox.querySelector('textarea').value='테스트은행 12345 · 예금주 슬로우식스';Array.from(inbox.querySelectorAll('button')).find(b=>b.textContent==='승인·입금 안내').click();await until(()=>notice==='예약 상태를 변경했습니다.'&&inbox.textContent.includes('입금 확인·예약 확정'));
  const paymentRow=inbox.querySelector('details');
  assert.equal(paymentRow.open,false);
  assert.match(paymentRow.querySelector('summary').textContent,/입금 대기/);
  paymentRow.querySelector('summary').click();
  assert.equal(paymentRow.open,true);
  $('booking-refresh').click();await until(()=>$('my-bookings').textContent.includes('테스트은행 12345'));assert.match($('my-bookings').textContent,/입금 대기/);
  Array.from(inbox.querySelectorAll('button')).find(b=>b.textContent==='입금 확인·예약 확정').click();await until(()=>inbox.textContent.includes('처리할 예약이 없습니다'));
  $('booking-refresh').click();await until(()=>$('my-bookings').textContent.includes('예약 확정'));assert.equal($('my-bookings').querySelectorAll('button').length,0);
  assert.match($('member-notifications').textContent,/예약이 확정/);await until(()=>!$('booking-refresh').disabled);
 }finally{dom.window.close();ad?.window.close();await h.db.close();}
});
test('invitation form requires gender, age and at least one purpose',async()=>{
 const dom=new JSDOM(await readFile(new URL('../membership.html',import.meta.url),'utf8'),{url:'https://slowsixon.com/membership.html#invite='+'a'.repeat(64),runScripts:'outside-only'}),w=dom.window,$=id=>w.document.getElementById(id);
 w.crypto.randomUUID=()=>crypto.randomUUID();w.AbortController=AbortController;const actions=[];w.fetch=async(url,opts)=>{const b=JSON.parse(opts.body);actions.push(b.action);return new Response(JSON.stringify(b.action==='register'?{status:'pending'}:{kind:'member',tier:'friends'}),{status:200});};
 try{w.eval(await bundle('membership.js'));await until(()=>$('member-gender').required);$('member-username').value='example';$('member-password').value='Example!2026';$('member-confirm').value='Example!2026';$('member-nickname').value='친구';$('join-phone').value='01000000000';assert.equal($('member-auth-form').checkValidity(),false);$('member-gender').value='여성';$('member-age').value='30대';assert.equal($('member-auth-form').checkValidity(),false);const purpose=$('member-purposes').querySelector('input');purpose.checked=true;purpose.dispatchEvent(new w.Event('change',{bubbles:true}));assert.equal($('member-auth-form').checkValidity(),true);purpose.checked=false;purpose.dispatchEvent(new w.Event('change',{bubbles:true}));assert.equal($('member-auth-form').checkValidity(),false);purpose.checked=true;purpose.dispatchEvent(new w.Event('change',{bubbles:true}));$('member-auth-form').dispatchEvent(new w.Event('submit',{cancelable:true}));await until(()=>$('notice').textContent.includes('관리자 승인 후'));assert.equal(actions.includes('register'),true);assert.equal(actions.includes('login'),false);assert.equal(w.localStorage.getItem('ss-member-session'),null);}finally{w.close();}
});
test('direct end-time selection handles same-day, overnight and 24-hour bookings',async()=>{
 const {timeRange,pricePreview}=await import('../assets/membership-shared.js');
 const day=timeRange('2026-09-18',18,21);assert.equal(day.duration,3);assert.equal(day.ends_at,'2026-09-18T12:00:00.000Z');
 const night=timeRange('2026-09-18',23,1);assert.equal(night.duration,2);assert.equal(night.ends_at,'2026-09-18T16:00:00.000Z');assert.equal(pricePreview(night.starts_at,night.ends_at,6,'friends',false).base_amount,27000);
 const full=timeRange('2026-09-18',18,18);assert.equal(full.duration,24);assert.equal(full.ends_at,'2026-09-19T09:00:00.000Z');
});

test('normal membership entry ignores stale invitation data while invitation reload retains it',async()=>{
 for(const invitationReload of [false,true]){const dom=new JSDOM(await readFile(new URL('../membership.html',import.meta.url),'utf8'),{url:'https://slowsixon.com/membership.html',runScripts:'outside-only'}),w=dom.window;w.crypto.randomUUID=()=>crypto.randomUUID();w.AbortController=AbortController;w.sessionStorage.setItem('ss-member-invite','a'.repeat(64));if(invitationReload)w.history.replaceState({membershipInvite:true},'');const actions=[];w.fetch=async(url,opts)=>{actions.push(JSON.parse(opts.body).action);return new Response(JSON.stringify({kind:'member',tier:'friends'}));};try{w.eval(await bundle('membership.js'));if(invitationReload){await until(()=>!w.document.getElementById('join-fields').hidden);assert.equal(actions[0],'link_info');}else{assert.equal(w.document.getElementById('join-fields').hidden,true);assert.equal(w.document.getElementById('login-title').textContent,'멤버십 로그인');assert.equal(actions.length,0);assert.equal(w.sessionStorage.getItem('ss-member-invite'),null);}}finally{w.close();}}
});
