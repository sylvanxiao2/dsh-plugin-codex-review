// 临时验证脚本：确认合并原型在 ?proto= 测试模式下能完整注入并执行脚本。
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const docs = path.dirname(fileURLToPath(import.meta.url));
const url = pathToFileURL(path.join(docs, '原型.html')).href;
const chrome = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].find(existsSync);
if (!chrome) { console.log('SKIP: no chrome'); process.exit(0); }
const profile = mkdtempSync(path.join(tmpdir(), 'unified-verify-'));
const child = spawn(chrome, ['--headless=new','--disable-gpu','--no-first-run','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'], { cwd: profile, stdio:['ignore','ignore','pipe'], windowsHide:true });
const cleanup = () => { if (child.pid && process.platform==='win32') { try{spawnSync('taskkill',['/PID',String(child.pid),'/T','/F'],{stdio:'ignore'});}catch{} } else { try{child.kill('SIGKILL');}catch{} } try{rmSync(profile,{recursive:true,force:true});}catch{} };
process.on('exit', cleanup);
const sleep = (ms)=>new Promise(r=>setTimeout(r,ms));
const port = await new Promise((resolve,reject)=>{ let b=''; const t=setTimeout(()=>reject(new Error('no devtools port')),15000); child.stderr.on('data',c=>{b+=c.toString();const m=b.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);if(m){clearTimeout(t);resolve(Number(m[1]));}}); });
let page;
for (let i=0;i<50;i++){
  try {
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    page = targets.find(t=>t.type==='page');
    if (page && page.webSocketDebuggerUrl) break;
  } catch {}
  await sleep(100);
}
if (!page || !page.webSocketDebuggerUrl) { console.log('SKIP: no page target'); process.exit(0); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true});});
let id=1; const pending=new Map(); const errs=[];
ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const w=pending.get(m.id);pending.delete(m.id);m.error?w.reject(new Error(m.error.message)):w.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown'){errs.push(m.params.exceptionDetails?.exception?.description||'exception');}});
const send=(method,params={})=>new Promise((res,rej)=>{const i=id++;pending.set(i,{resolve:res,reject:rej});ws.send(JSON.stringify({id:i,method,params}));});
const ev=async(expr)=>{const r=await send('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||'eval error');return r.result.value;};
await send('Page.enable'); await send('Runtime.enable');
let anyFailed = false;
for (const [proto, probe] of [
  ['ci', `typeof CI !== 'undefined' && !!document.querySelector('#ciCard')`],
  ['main', `!!document.querySelector('#scenario-select') && !!document.querySelector('[data-action="pr-start"]')`],
  ['rounds', `typeof DATA !== 'undefined' && !!document.querySelector('#scenarioBar')`],
]) {
  errs.length = 0;
  await send('Page.navigate', { url: `${url}?proto=${proto}` });
  let ok = false;
  for (let i=0;i<120;i++){ try{ if(await ev(`document.readyState==='complete'`)){ ok=await ev(probe); if(ok)break; } }catch{} await sleep(80); }
  if (!ok) anyFailed = true;
  console.log(proto, ok ? 'OK' : 'FAIL', 'errors=' + errs.length, errs.slice(0,1).join('').slice(0,160));
}
ws.close();
cleanup();
process.exit(anyFailed ? 1 : 0);
