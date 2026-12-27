import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
const html=await fs.readFile(new URL('../naborovy-web.html',import.meta.url),'utf8');
const script=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
const payload={name:'Testovací Uchazeč',phone:'+420 777 888 999',profession:'svarec',message:'Test',website:''};
const flush=()=>new Promise(resolve=>setImmediate(resolve));
async function start({enabled,submitResponse,networkError=false}={}){
  const formFields={disabled:true,hidden:true},status={textContent:'Online formulář je dočasně nedostupný.'};
  const submit={disabled:false}, calls=[],handlers={};let reset=0,prevented=0;
  const form={addEventListener:(k,fn)=>handlers[k]=fn,reportValidity:()=>true,querySelector:()=>submit,reset:()=>reset++};
  const document={getElementById:key=>({'recruitment-form':form,'form-fields':formFields,'form-status':status}[key]??null),querySelectorAll:()=>[],querySelector:()=>null};
  vm.runInNewContext(script,{document,IntersectionObserver:class{},FormData:class{entries(){return Object.entries(payload).values()}[Symbol.iterator](){return this.entries()}},fetch:async(url,opts)=>{
    calls.push({url,opts});if(opts.method==='POST'){
      if(networkError)throw Error('offline');return {ok:submitResponse?.ok??true,status:submitResponse?.status??200,json:async()=>submitResponse?.body??{ok:true}};
    }
    return {ok:true,status:200,json:async()=>({enabled})};
  },console,setTimeout});
  await flush();
  return {fields:formFields,status,submit,calls,get reset(){return reset},get prevented(){return prevented},send:()=>handlers.submit({preventDefault:()=>prevented++})};
}
test('front end remains disabled when GET status is false',async()=>{
  const ui=await start({enabled:false});assert.equal(ui.fields.disabled,true);assert.equal(ui.fields.hidden,true);await ui.send();assert.equal(ui.calls.length,1);
});
test('enabled form posts strict JSON, prevents native submit, resets only after acknowledgment',async()=>{
  const ui=await start({enabled:true});assert.equal(ui.fields.disabled,false);await ui.send();
  assert.equal(ui.prevented,1);assert.deepEqual(JSON.parse(ui.calls[1].opts.body),payload);assert.equal(ui.calls[1].url,'/.netlify/functions/submit-form');assert.equal(ui.reset,1);assert.match(ui.status.textContent,/odeslána/);
});
test('failed response preserves all user entered fields and re-enables button',async()=>{
  const ui=await start({enabled:true,submitResponse:{ok:false,status:502,body:{ok:false}}});await ui.send();assert.equal(ui.reset,0);assert.equal(ui.submit.disabled,false);assert.match(ui.status.textContent,/nepotvrzeno/);
});
test('network error and false positive 200 never report successful submission',async()=>{
  for(const opts of [{networkError:true},{submitResponse:{ok:true,status:200,body:{ok:false}}}]){
    const ui=await start({enabled:true,...opts});await ui.send();assert.equal(ui.reset,0);assert.match(ui.status.textContent,/nepotvrzeno/);
  }
});
