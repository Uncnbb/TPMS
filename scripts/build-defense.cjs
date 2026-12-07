// Editable monochrome PowerPoint with embedded MP4 demonstrations.
const pptxgen=require('pptxgenjs'),fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'..'),out=path.join(root,'docs/presentation');fs.mkdirSync(out,{recursive:true});
const p=new pptxgen();p.layout='LAYOUT_WIDE';p.author='Uncnbb';p.subject='TPMS course project demonstration';p.title='TPMS 五分钟答辩';p.company='TPMS';p.lang='zh-CN';
const F={cover:36,title:28,body:19,small:16,table:17,caption:13,note:14,stat:36};
const font='Microsoft YaHei';p.theme={headFontFace:font,bodyFontFace:font,lang:'zh-CN'};
p.defineSlideMaster({title:'BODY',background:{color:'FFFFFF'},objects:[{text:{text:'TPMS  /  软件工程课程项目',options:{x:.55,y:7.04,w:10,h:.2,fontSize:10,fontFace:font,color:'666666',margin:0}}}],slideNumber:{x:12.25,y:7.01,w:.5,h:.25,fontSize:10,color:'666666'}});
const notes=[];
function txt(s,t,x,y,w,h,size=F.body,more={}){s.addText(t,{x,y,w,h,fontFace:font,fontSize:size,color:'111111',margin:0,breakLine:false,valign:'middle',...more});}
function base(title,spoken,seconds){let s=p.addSlide('BODY');txt(s,title,.55,.4,12.2,.6,F.title,{bold:true,objectName:'Title'});s.addNotes(`讲解（建议 ${seconds} 秒）\n${spoken}\n\n资料\nTPMS 源码与 docs/verification 的 Windows 实测记录，2026-12-07。`);notes.push({title,spoken,seconds});return s;}
function table(s,rows,widths,y=1.45,rowH=.64){s.addTable(rows.map((r,i)=>r.map(t=>({text:t,options:i===0?{bold:true,color:'FFFFFF',fill:'111111'}:{color:'111111',fill:i%2?'F5F5F5':'FFFFFF'}}))),{x:.55,y,w:12.23,colW:widths,rowH,border:{type:'solid',pt:.5,color:'BBBBBB'},fontFace:font,fontSize:F.table,margin:.12,autoPage:false,valign:'middle',color:'111111'});}
function line(s,a,b,c,d){s.addShape(p.ShapeType.line,{x:a,y:b,w:c-a,h:d-b,line:{color:'333333',width:1.3,beginArrowType:'none',endArrowType:'triangle'}});}
function label(s,t,x,y,w,h){s.addShape(p.ShapeType.rect,{x,y,w,h,line:{color:'111111',width:1},fill:{color:'FFFFFF'}});txt(s,t,x+.12,y+.1,w-.24,h-.2,F.body,{align:'center'});}
let s=base('TPMS：把教学事务处理过程看清楚','我们做的是教学过程管理系统。平时请假、借教室和调课容易散在群聊里，提交以后还要反复问进度。这个项目把申请、处理和结果反馈放在一起，让学生、教师和教务都能看清自己要做的事。',25);
txt(s,'教学过程管理系统',.6,1.42,6,1,F.cover,{bold:true});txt(s,'学生发起事务\n教师掌握教学情况\n教务统一审批与维护',.6,2.65,5.3,1.6,24,{breakLine:false,paraSpaceAfterPt:12});
label(s,'申请',7.1,1.6,4.8,.7);label(s,'处理状态',7.1,2.76,4.8,.7);label(s,'结果反馈',7.1,3.92,4.8,.7);line(s,9.5,2.3,9.5,2.76);line(s,9.5,3.46,9.5,3.92);txt(s,'动机：少转发消息，少重复核对，进展可追踪',.6,5.22,11.7,.42,F.body,{bold:true});
s=base('开发环境与功能总览','程序在 Windows 上运行，后端用 C++17，数据放在 SQLite，前端直接在浏览器应用窗口里打开。学生负责选课和申请，教师查看教学相关事务，教务负责审批和维护。当前版本使用 Visual Studio 的 C++ 编译器构建，在 Windows 上完成演示和回归测试。',25);
table(s,[['环境','当前方案'],['操作系统','Windows x64，本轮实测平台'],['编译环境','C++17 + CMake + MSVC 19.37'],['界面与数据','HTML / CSS / JavaScript + SQLite']], [2.2,10.03],1.35,.65);
label(s,'学生\n选课 / 请假 / 借用',.55,4.42,3.85,1.05);label(s,'教师\n名单 / 调课 / 通知',4.74,4.42,3.85,1.05);label(s,'教务\n审批 / 数据 / 备份',8.93,4.42,3.85,1.05);
s=base('项目功能与实现结果','这里重点看已经能完成的事情。选退课能更新名单，请假和借用有明确状态，调课通过后会更新周课表，通知能看到阅读回执。后面的录像会分别展示这些操作，重点看每一步完成后，用户能够得到什么结果。',30);
table(s,[['功能','演示结果','使用价值'],['选课与退课','课程名单、剩余名额更新','选课安排更清楚'],['请假与借用','提交、取消、审批、结果反馈','申请进度随时可见'],['教师调课','通过后更新正式周课表','减少反复确认安排'],['通知与回执','按课程发布、已读、撤回','知道消息是否送达'],['管理与维护','基础数据、日志、备份恢复','日常维护有据可查']], [2.25,5.4,4.58],1.35,.62);
s=base('Git 协作：分头开发，统一交付','我们用一个主仓库管理项目。可以把任务分给甲乙丙丁，大家各自在自己的分支上工作。完成后先互相检查，再合并到主分支，统一测试和发布。维护时收集问题，每周整理一次，更新之前做好备份。这里展示的是协作模式，具体人员用代号表示。',25);
txt(s,'协作模式示意',.55,1.18,6,.35,F.small,{color:'555555'});
label(s,'任务清单',.55,3.05,1.5,.8);
const owners=[['甲  界面交互','页面分支'],['乙  教学业务','业务分支'],['丙  测试验证','测试分支'],['丁  文档交付','文档分支']];
owners.forEach((r,i)=>{let y=1.8+i*1.05;label(s,r[0],2.65,y,2.45,.65);txt(s,r[1],2.65,y+.67,2.45,.25,F.caption,{align:'center',color:'555555'});line(s,2.35,y+.325,2.65,y+.325);line(s,5.1,y+.325,5.4,y+.325);});
line(s,2.05,3.45,2.35,3.45);s.addShape(p.ShapeType.line,{x:2.35,y:2.125,w:0,h:3.15,line:{color:'999999',width:1}});s.addShape(p.ShapeType.line,{x:5.4,y:2.125,w:0,h:3.15,line:{color:'999999',width:1}});line(s,5.4,3.45,6.0,3.45);
label(s,'交叉检查\n确认功能与结果',6.0,2.7,2.6,1.5);line(s,8.6,3.45,9.15,3.45);label(s,'主分支 main\n集成测试 / 发布版本',9.15,2.7,3.6,1.5);
txt(s,'维护节奏',.55,6.1,1.8,.4,F.body,{bold:true});txt(s,'收集反馈    →    每周整理    →    更新前备份    →    回归后发布',2.5,6.1,10.2,.4,F.body);
txt(s,'github.com/Uncnbb/TPMS',.55,6.63,12,.25,F.caption,{color:'555555',hyperlink:{url:'https://github.com/Uncnbb/TPMS'}});
const videos=[
 ['甲：选课与请假审批','demo-A-workflow','学生选课\n学生提交请假\n教师标记已阅\n教务批准\n学生查看结果','先看甲。学生先选课，再提交关联课程的请假。教师确认已阅，教务通过申请，学生就能看到审批结果。这里要区分教师已阅和最终批准，两个动作承担的责任不一样。',35],
 ['乙：教室借用与调课','demo-B-resources','查询并申请教室\n取消待审批借用\n教师申请调课\n教务审批\n新安排生效','乙展示两类资源事务。教室借用可以申请，也可以取消待审批记录。教师提交调课后，要由教务批准才会更新正式安排。系统会重新检查冲突，避免旧申请覆盖新的课表。',35],
 ['丙：通知回执与管理','demo-C-notice-admin','教师发布课程通知\n学生打开阅读\n教师查看回执\n教务查看日志\n创建数据库备份','丙先发布一条课程通知，再用学生账号阅读，教师就能看到回执。后半段展示人员列表、操作日志和备份入口。这样既能完成教学沟通，也能保留日常维护所需的记录。',35]
];
for(const [title,file,steps,spoken,sec] of videos){s=base(title,spoken,sec);const video=path.join(root,'docs/demo',file+'.mp4'),cover=path.join(root,'docs/demo',file+'.png');s.addMedia({type:'video',path:video,cover:'image/png;base64,'+fs.readFileSync(cover).toString('base64'),x:.55,y:1.3,w:8.4,h:5.25,objectName:'Embedded demo video'});txt(s,steps,9.3,1.8,3.45,3.9,F.body,{paraSpaceAfterPt:15});txt(s,'点击播放实际操作',9.3,6.04,3.45,.43,F.caption,{color:'555555'});}
s=base('测试情况：甲、乙、丙三个代表用例','测试这里只讲三个容易理解的例子。甲看请假能不能完整走通，乙看名额满了会不会还选进去，丙看同一个人重复阅读会不会重复计数。完整测试还有接口和浏览器回归，当前没有独立的 C++ 单元测试，也没有做生产负载测试。',35);
table(s,[['用例','怎么测','应该看到什么'],['甲','学生请假，教师已阅，教务批准','申请通过，学生收到结果'],['乙','两名学生争最后一个选课名额','只成功一人，不超额'],['丙','同一学生两次打开一条通知','已读人数只增加一人']], [1.1,5.65,5.48],1.35,.72);
txt(s,'79',.75,4.5,2,.58,F.stat,{bold:true});txt(s,'条编号检查通过',.75,5.15,3.2,.4,F.small);txt(s,'12',4.9,4.5,2,.58,F.stat,{bold:true});txt(s,'个工作流测试通过',4.9,5.15,3.4,.4,F.small);txt(s,'16',9.05,4.5,2,.58,F.stat,{bold:true});txt(s,'组 UI 检查通过',9.05,5.15,3.4,.4,F.small);txt(s,'Python / unittest / Playwright；各套测试有重叠，不能相加当作独立用例数',.55,5.66,12.1,.25,F.caption,{color:'555555'});
s=base('项目进展：从需求到可用演示','项目可以按这条时间线来看。先确定三类用户要完成的事，再把页面和流程搭起来，接着打通不同角色之间的操作，最后做测试和演示交付。后续根据使用反馈继续改进。这个过程中，甲乙丙丁可以分别承担界面、业务、测试和交付，大家围绕同一个版本协作。',30);
txt(s,'阶段产出',.55,1.35,10,.4,F.body,{bold:true});
const stages=[['01','需求梳理','明确三类角色','确定核心场景'],['02','原型设计','设计页面入口','串起操作流程'],['03','功能联调','打通角色协作','申请与结果对应'],['04','测试交付','验证典型用例','完成可用演示'],['05','持续优化','收集使用反馈','改善操作体验']];
line(s,.95,3.15,12.35,3.15);
stages.forEach((r,i)=>{let x=.65+i*2.5;s.addShape(p.ShapeType.ellipse,{x:x+.65,y:2.82,w:.65,h:.65,line:{color:'111111',width:1.4},fill:{color:i===4?'FFFFFF':'111111'}});txt(s,r[0],x+.65,2.82,.65,.65,F.small,{bold:true,align:'center',color:i===4?'111111':'FFFFFF'});txt(s,r[1],x,2.0,2,.5,F.body,{bold:true,align:'center'});txt(s,r[2]+'\n'+r[3],x,3.85,2.05,1.05,F.small,{align:'center',paraSpaceAfterPt:10});txt(s,i===4?'下一步':'已形成成果',x,5.08,2.05,.35,F.caption,{align:'center',color:'555555'});});
txt(s,'项目特色',.65,5.97,2,.45,F.body,{bold:true});txt(s,'进度可追踪     多角色协作     结果及时反馈',3.1,5.97,9.4,.45,F.body);
fs.writeFileSync(path.join(out,'逐页口语讲稿.md'),'# TPMS 五分钟答辩讲稿\n\n共 9 页，建议总时长 '+notes.slice(0,9).reduce((a,n)=>a+n.seconds,0)+' 秒，视频期间同步讲解。讲解仅在 PowerPoint 备注中，页面不显示。\n\n'+notes.map((n,i)=>`## 第 ${i+1} 页：${n.title}\n\n建议 ${n.seconds} 秒。\n\n${n.spoken}\n`).join('\n'));
p.writeFile({fileName:path.join(out,'TPMS_五分钟答辩_黑白含视频.pptx')});
