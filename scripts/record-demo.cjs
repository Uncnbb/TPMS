// Capture actual browser frames, never replace UI results with simulated screens.
const {chromium}=require('playwright');
const fs=require('fs'),path=require('path'),{spawn}=require('child_process');
const assert=require('assert/strict');
const url=process.argv[2],out=path.resolve(__dirname,'../docs/demo');
fs.mkdirSync(out,{recursive:true});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const date=n=>{const d=new Date(process.env.TPMS_TEST_TODAY+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
let active,recording=false,frames=0,loop,encoder;const evidence=[];
async function capture(name,fn){
 frames=0;recording=true;
 encoder=spawn(process.env.TPMS_FFMPEG,['-y','-loglevel','error','-f','image2pipe','-vcodec','mjpeg','-r','4','-i','pipe:0','-an','-r','24','-c:v','libx264','-preset','veryfast','-crf','23','-pix_fmt','yuv420p','-movflags','+faststart',path.join(out,name+'.mp4')],{windowsHide:true});
 let err='';encoder.stderr.on('data',d=>err+=d);const finished=new Promise((r,j)=>encoder.on('close',c=>c?j(Error(err)):r()));
 loop=(async()=>{while(recording){const start=Date.now();const data=await active.screenshot({type:'jpeg',quality:85});if(!encoder.stdin.write(data))await new Promise(r=>encoder.stdin.once('drain',r));frames++;await delay(Math.max(0,125-(Date.now()-start)));}})();
 try{await fn();await delay(1600);await active.screenshot({path:path.join(out,name+'.png')});}
 finally{recording=false;await loop;encoder.stdin.end();await finished;}
 evidence.push({file:name+'.mp4',frames,fps:4,outputFps:24,duration:frames/4,status:'passed'});
 fs.writeFileSync(path.join(out,'recording-manifest.json'),JSON.stringify(evidence,null,2));console.log('RECORDED',name,frames/4);
}
async function go(p,id){active=p;await p.locator('nav a[href$="/'+id+'"]').click();await p.reload();await p.locator('#main h1').waitFor();await delay(900);}
async function form(p,name){const d=p.getByRole('dialog',{name,exact:true});await d.waitFor();return d;}
async function put(p,k,v){await p.locator('[name="'+k+'"]').fill(v);}
async function save(p,d){await delay(700);await d.locator('#submit-form').click();await d.waitFor({state:'detached'});await delay(1000);}
async function yes(p){await p.locator('dialog[open] #yes-confirm').click();await delay(900);}
async function approve(a,name){await go(a,'approvals');const row=a.getByRole('row').filter({hasText:name}).first();await row.getByRole('button',{name:'通过',exact:true}).click();const d=await form(a,'通过申请');await put(d,'comment','同意申请');await d.locator('#submit-form').click();await yes(a);await d.waitFor({state:'detached'});}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.TPMS_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',slowMo:110});
 const errors=[];
 async function login(role,label){const ctx=await browser.newContext({viewport:{width:1440,height:900},locale:'zh-CN',acceptDownloads:true});const p=await ctx.newPage();p.setDefaultTimeout(10000);p.on('pageerror',e=>errors.push(e.message));await p.goto(url);await p.getByRole('button',{name:label,exact:true}).click();await put(p,'password','123456');await p.getByRole('button',{name:'登录工作台'}).click();await put(p,'oldPassword','123456');await put(p,'newPassword','Demo-Video-2026');await put(p,'repeat','Demo-Video-2026');await p.getByRole('button',{name:'保存并进入工作台'}).click();await p.locator('#main .stats').waitFor();return p;}
 try{
 const s=await login('student','学生'),t=await login('teacher','教师'),a=await login('admin','教务管理员');active=s;
 await capture('demo-A-workflow',async()=>{
  await go(s,'enroll');let row=s.getByRole('row').filter({hasText:'软件工程'}).first();await row.getByRole('button',{name:'选课',exact:true}).click();await yes(s);await row.getByRole('button',{name:'退课'}).waitFor();await delay(1300);
  await go(s,'leaves');await s.getByRole('button',{name:'申请请假'}).click();let d=await form(s,'提交请假申请');await put(d,'startTime',date(3)+'T08:00');await put(d,'endTime',date(3)+'T12:00');await d.locator('[name=scheduleIds][value="2"]').check();await put(d,'reason','参加校内活动');await save(s,d);
  await go(t,'teacher-leaves');row=t.getByRole('row').filter({hasText:'学生甲'}).first();await row.getByRole('button',{name:'标记已阅'}).click();await row.getByText('已阅',{exact:true}).waitFor();await delay(1200);
  await approve(a,'学生甲');await go(s,'leaves');await s.getByRole('row').filter({hasText:'同意申请'}).getByText('已通过').waitFor();await delay(1800);await go(s,'notices');
 });
 await capture('demo-B-resources',async()=>{
  await go(s,'reservations');await s.getByRole('tab',{name:'可用教室'}).click();await s.getByRole('row').filter({hasText:'C301'}).getByRole('button',{name:'申请借用'}).click();let d=await form(s,'申请借用教室');await put(d,'useDate',date(5));await put(d,'purpose','小组讨论');await save(s,d);await s.getByRole('tab',{name:'我的借用'}).click();await delay(900);await s.getByRole('row').filter({hasText:'C301'}).getByRole('button',{name:'取消'}).click();await yes(s);await s.getByRole('cell',{name:'已取消',exact:true}).waitFor();await delay(1200);
  await go(t,'changes');await t.getByRole('button',{name:'申请调课'}).click();d=await form(t,'提交调课申请');await d.locator('[name=scheduleId]').selectOption('1');await d.locator('[name=changeType]').selectOption('time');await d.locator('[name=newWeekday]').selectOption('7');await put(d,'reason','教学安排调整');await save(t,d);await approve(a,'教师甲');await go(t,'changes');await t.getByRole('cell',{name:'已通过',exact:true}).waitFor();await delay(1600);
 });
 await capture('demo-C-notice-admin',async()=>{
  await go(t,'publish');await t.getByRole('button',{name:'发布通知',exact:true}).click();let d=await form(t,'发布通知');await put(d,'title','课程安排提醒');await put(d,'content','请查看本周课程安排。');await d.locator('[name=scopeType]').selectOption('course');await d.locator('[name=scopeValue]').selectOption('2');await save(t,d);
  await go(s,'notices');await s.getByRole('row').filter({hasText:'课程安排提醒'}).getByRole('button',{name:'查看'}).click();d=await form(s,'课程安排提醒');await delay(1600);await d.getByRole('button',{name:'关闭'}).click();active=t;await t.getByRole('row').filter({hasText:'课程安排提醒'}).getByRole('button',{name:'回执'}).click();d=await form(t,'阅读回执');await d.getByRole('row').filter({hasText:'学生甲'}).getByText('已读',{exact:true}).waitFor();await delay(1800);await d.getByRole('button',{name:'关闭'}).click();
  await go(a,'users');await delay(800);await go(a,'logs');await delay(1200);await go(a,'settings');await a.getByRole('button',{name:'创建备份'}).click();await a.getByRole('row').filter({hasText:'手动备份'}).waitFor();await delay(1400);
 });
 assert.deepEqual(errors,[]);console.log('3 real browser recordings passed; no page errors');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
