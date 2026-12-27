import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { makeHandler, config } from '../netlify/functions/submit-form.mjs';
import nodemailer from 'nodemailer';

const host='https://akademieprace.cz';
const url=host+'/.netlify/functions/submit-form';
const env={RECRUITMENT_FORM_ENABLED:'true', SMTP_HOST:'smtp.example.test', SMTP_PORT:'587', SMTP_USER:'sender@example.test', SMTP_PASS:'synthetic-only', TO_EMAIL:'recipient@example.test'};
const data={name:'Testovací Uchazeč',phone:'+420 777 888 999',profession:'svarec',message:'Test <b>text</b>\nDruhý řádek',website:''};
const calls=[];
const handler=makeHandler({env,approved:true,mail:async(cfg,body)=>calls.push({cfg,body})});
function post(payload=data, {origin=host,contentType='application/json',target=url,raw=false,headers={}}={}) {
  const hs={ 'Content-Type':contentType,...headers };
  if(origin!==null)hs.Origin=origin;
  return new Request(target,{method:'POST',headers:hs,body:raw?payload:JSON.stringify(payload)});
}
test('production defaults to disabled even if runtime flag is set',async()=>{
  assert.equal((await (await makeHandler({env})(new Request(url))).json()).enabled,false);
});
test('enabled GET leaks no mail configuration',async()=>{
  const r=await handler(new Request(url)); assert.deepEqual(await r.json(),{enabled:true});assert.equal(r.headers.get('cache-control'),'no-store');
});
test('valid text submission uses fixed server recipient',async()=>{
  const before=calls.length; const r=await handler(post());assert.equal(r.status,200);assert.equal((await r.json()).ok,true);
  assert.equal(calls.length,before+1); assert.equal(calls.at(-1).cfg.to,'recipient@example.test'); assert.deepEqual(calls.at(-1).body,{name:data.name,phone:data.phone,profession:data.profession,message:data.message});
});
const cases=[
 ['client recipient rejected', {...data,to_email:'outside@example.test'}, {}, 400],
 ['attachments rejected', {...data,cv:'fake'}, {}, 400],
 ['legacy multipart rejected', 'fake', {raw:true,contentType:'multipart/form-data; boundary=example'},415],
 ['unknown field rejected', {...data,cc:'outside@example.test'}, {},400],
 ['prototype field rejected', '{"name":"Test","phone":"123456789","profession":"svarec","__proto__":{}}',{raw:true},400],
 ['invalid name', {...data,name:'\r\nX'}, {},400],
 ['invalid phone', {...data,phone:'+420 NOT PHONE'}, {},400],
 ['too-short phone', {...data,phone:'1234'}, {},400],
 ['unrecognized profession', {...data,profession:'malformed'}, {},400],
 ['honeypot', {...data,website:'bot'}, {},400],
 ['long message', {...data,message:'a'.repeat(1001)}, {},400],
 ['oversized body', {...data,message:'a'.repeat(10000)}, {},413],
 ['false content length', data,{headers:{'Content-Length':'9999999'}},413],
 ['malformed JSON','{"name":',{raw:true},400],
 ['array data', [data],{},400],
 ['wrong origin',data,{origin:'https://example.test'},403],
 ['missing origin',data,{origin:null},403],
 ['wrong hostname',data,{origin:'https://example.test',target:'https://example.test/.netlify/functions/submit-form'},403],
];
for (const [label,payload,options,status] of cases) test(label,async()=>{
  const before=calls.length; const r=await handler(post(payload,options));assert.equal(r.status,status);assert.equal(calls.length,before);
});
test('unsupported method rejected',async()=>{
  assert.equal((await handler(new Request(url,{method:'PUT'}))).status,405);
});
test('disabled form never sends',async()=>{
  const before=calls.length;const r=await makeHandler({env,approved:false,mail:async()=>calls.push('bad')})(post());assert.equal(r.status,503);assert.equal(calls.length,before);
});
test('missing server recipient or multiple addresses disables form',async()=>{
  for(const TO_EMAIL of ['', 'a@example.test,b@example.test']) {
    const r=await makeHandler({env:{...env,TO_EMAIL},approved:true})(new Request(url)); assert.equal((await r.json()).enabled,false);
  }
});
test('SMTP failure does not expose errors and does not report success',async()=>{
  const r=await makeHandler({env,approved:true,mail:async()=>{throw new Error('test-private-secret');}})(post());
  assert.equal(r.status,502);assert.ok(!(await r.text()).includes('test-private-secret'));
});
test('rate limit declared on exact endpoint',()=>assert.deepEqual(config,{path:'/.netlify/functions/submit-form', rateLimit:{windowLimit:5,windowSize:60,aggregateBy:['ip','domain']}}));
test('actual Nodemailer version builds text MIME in memory without sending',async()=>{
  const transport=nodemailer.createTransport({streamTransport:true,buffer:true,disableFileAccess:true,disableUrlAccess:true});
  const m=await transport.sendMail({from:env.SMTP_USER,to:env.TO_EMAIL,subject:'Test',text:data.message});
  assert.deepEqual(m.envelope.to,[env.TO_EMAIL]); assert.ok(m.message.toString().includes('Test'));
});
test('static HTML no unsafe recipient/file, correct click-to-call, disabled initially',async()=>{
  const html=await fs.readFile(new URL('../naborovy-web.html',import.meta.url),'utf8');
  assert.match(html,/href="tel:\+420722466877"/);
  assert.ok(!html.includes('tel:+420123456789'));assert.ok(!html.includes('name="to_email"'));assert.ok(!html.includes('type="file"'));assert.match(html,/id="form-fields" disabled hidden/);
  assert.ok(!html.includes('akademie-prace.cz'));
});
test('public build contains just expected three files',async()=>{
  const files=(await fs.readdir(new URL('../dist/',import.meta.url))).sort();
  assert.deepEqual(files,['index.html','naborovy-web.html','ochrana-osobnich-udaju.html']);
});
