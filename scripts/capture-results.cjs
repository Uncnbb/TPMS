const {chromium}=require('playwright'),fs=require('fs'),path=require('path');
const url=process.argv[2],auth=JSON.parse(process.env.TPMS_CAPTURE_AUTH),out=path.resolve(__dirname,'../docs/presentation/assets');fs.mkdirSync(out,{recursive:true});
(async()=>{const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
try{
 async function page(token,route){const c=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:2,locale:'zh-CN'});await c.addInitScript(t=>sessionStorage.setItem('tpms.token',t),token);const p=await c.newPage();await p.goto(url+route);await p.locator('.tablewrap').first().waitFor();await p.waitForTimeout(500);return p;}
 async function firstRows(p,file,count=1){const table=p.locator('.tablewrap').first();const box=await table.boundingBox();const rows=table.locator('tr');const row=await rows.nth(count).boundingBox();await p.screenshot({path:path.join(out,file),clip:{x:box.x,y:box.y,width:box.width,height:row.y+row.height-box.y+4}});}
 const s=await page(auth.student,'/student/leaves.html');await s.getByRole('cell',{name:'已通过',exact:true}).waitFor();await firstRows(s,'leave-approved.png');
 const l=await page(auth.loser,'/student/enroll.html');await firstRows(l,'last-seat.png');
 const row=l.getByRole('row').filter({hasText:'软件工程'}).first();await row.getByRole('button',{name:'选课',exact:true}).click();await l.locator('dialog[open] #yes-confirm').click();await l.getByText(/名额|已满/).last().waitFor();await l.locator('.toast.err').screenshot({path:path.join(out,'last-seat-rejected.png')});
 const t=await page(auth.teacher,'/teacher/publish.html');await t.getByRole('row').filter({hasText:'课程安排提醒'}).getByRole('button',{name:'回执'}).click();const d=t.getByRole('dialog',{name:'阅读回执'});await d.waitFor();await d.getByRole('row').filter({hasText:'学生甲'}).getByText('已读',{exact:true}).waitFor();const db=await d.boundingBox(),rb=await d.locator('tr').nth(1).boundingBox();await t.screenshot({path:path.join(out,'read-receipt.png'),clip:{x:db.x,y:db.y,width:db.width,height:rb.y+rb.height-db.y+4}});
 const hb=await d.locator('tr').first().boundingBox();await t.screenshot({path:path.join(out,'receipt-summary.png'),clip:{x:db.x+20,y:db.y+82,width:db.width-40,height:40}});await t.screenshot({path:path.join(out,'receipt-row.png'),clip:{x:hb.x,y:hb.y,width:hb.width,height:rb.y+rb.height-hb.y}});
 console.log('PASS: approved leave, last-seat rejection, read receipt screenshots captured');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
