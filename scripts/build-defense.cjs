// Editable monochrome PowerPoint with embedded MP4 demonstrations.
const pptxgen=require('pptxgenjs'),fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'..'),out=path.join(root,'docs/presentation');fs.mkdirSync(out,{recursive:true});
const p=new pptxgen();p.layout='LAYOUT_WIDE';p.author='Uncnbb';p.subject='TPMS course project demonstration';p.title='TPMS 五分钟答辩';p.company='TPMS';p.lang='zh-CN';
const F={cover:36,title:28,body:19,small:16,table:17,caption:13,note:14,stat:36};
const font='Microsoft YaHei';p.theme={headFontFace:font,bodyFontFace:font,lang:'zh-CN'};
p.defineSlideMaster({title:'BODY',background:{color:'FFFFFF'},objects:[{text:{text:'TPMS  /  软件工程课程项目',options:{x:.55,y:7.04,w:10,h:.2,fontSize:10,fontFace:font,color:'666666',margin:0}}}],slideNumber:{x:12.25,y:7.01,w:.5,h:.25,fontSize:10,color:'666666'}});
const notes=[];
function txt(s,t,x,y,w,h,size=F.body,more={}){s.addText(t,{x,y,w,h,fontFace:font,fontSize:size,color:'111111',margin:0,breakLine:false,valign:'middle',...more});}
function base(title,spoken,seconds){let s=p.addSlide('BODY');txt(s,title,.55,.4,12.2,.6,F.title,{bold:true,objectName:'Title'});s.addShape(p.ShapeType.rect,{x:.55,y:6.08,w:12.23,h:.78,line:{color:'DDDDDD',width:.6},fill:{color:'F4F4F4'}});txt(s,'讲解  '+spoken,.72,6.17,11.88,.59,F.note);s.addNotes(`讲解（建议 ${seconds} 秒）\n${spoken}\n\n资料\nTPMS 源码与 docs/verification 的 Windows 实测记录，2026-12-07。`);notes.push({title,spoken,seconds});return s;}
function table(s,rows,widths,y=1.45,rowH=.64){s.addTable(rows.map((r,i)=>r.map(t=>({text:t,options:i===0?{bold:true,color:'FFFFFF',fill:'111111'}:{color:'111111',fill:i%2?'F5F5F5':'FFFFFF'}}))),{x:.55,y,w:12.23,colW:widths,rowH,border:{type:'solid',pt:.5,color:'BBBBBB'},fontFace:font,fontSize:F.table,margin:.12,autoPage:false,valign:'middle',color:'111111'});}
function line(s,a,b,c,d){s.addShape(p.ShapeType.line,{x:a,y:b,w:c-a,h:d-b,line:{color:'333333',width:1.3,beginArrowType:'none',endArrowType:'triangle'}});}
function label(s,t,x,y,w,h){s.addShape(p.ShapeType.rect,{x,y,w,h,line:{color:'111111',width:1},fill:{color:'FFFFFF'}});txt(s,t,x+.12,y+.1,w-.24,h-.2,F.body,{align:'center'});}
let s=base('TPMS：把教学事务处理过程看清楚','我们做的是教学过程管理系统。平时请假、借教室和调课容易散在群聊里，提交以后还要反复问进度。这个项目把申请、处理和结果反馈放在一起，让学生、教师和教务都能看清自己要做的事。',25);
txt(s,'教学过程管理系统',.6,1.42,6,1,F.cover,{bold:true});txt(s,'学生发起事务\n教师掌握教学情况\n教务统一审批与维护',.6,2.65,5.3,1.6,24,{breakLine:false,paraSpaceAfterPt:12});
label(s,'申请',7.1,1.6,4.8,.7);label(s,'处理状态',7.1,2.76,4.8,.7);label(s,'结果反馈',7.1,3.92,4.8,.7);line(s,9.5,2.3,9.5,2.76);line(s,9.5,3.46,9.5,3.92);txt(s,'动机：少转发消息，少重复核对，进展可追踪',.6,5.22,11.7,.42,F.body,{bold:true});
s=base('开发环境与功能总览','程序在 Windows 上运行，后端用 C++17，数据放在 SQLite，前端直接在浏览器应用窗口里打开。学生负责选课和申请，教师查看教学相关事务，教务负责审批和维护。编译环境来自原交付记录，本轮验证的是现有 Windows 程序。',25);
table(s,[['环境','当前方案'],['操作系统','Windows x64，本轮实测平台'],['编译环境','C++17 + CMake + MinGW/GCC 13.2（原交付记录）'],['界面与数据','HTML / CSS / JavaScript + SQLite']], [2.2,10.03],1.35,.65);
label(s,'学生\n选课 / 请假 / 借用',.55,4.42,3.85,1.05);label(s,'教师\n名单 / 调课 / 通知',4.74,4.42,3.85,1.05);label(s,'教务\n审批 / 数据 / 备份',8.93,4.42,3.85,1.05);
s=base('项目功能与实现结果','这里重点看已经能完成的事情。选退课能更新名单，请假和借用有明确状态，调课通过后会更新周课表，通知能看到阅读回执。实现方式主要是服务端校验加数据库记录，后面的录像会直接展示这些结果。',30);
table(s,[['功能','可见结果','实现方式'],['选课与退课','课程名单、剩余名额更新','容量和时间冲突检查'],['请假与借用','提交、取消、审批、结果反馈','状态管理与资源校验'],['教师调课','通过后更新正式周课表','冲突与旧版本检查'],['通知与回执','按课程发布、已读、撤回','接收范围与阅读记录'],['管理与维护','基础数据、日志、备份恢复','权限检查与持久化']], [2.25,5.4,4.58],1.35,.62);
s=base('软件配置管理：真实 Git 记录','代码已经放到 Uncnbb 的公开仓库，配有英文说明和 MIT 许可证。源码、测试和讲解材料一起管理，数据库和登录信息不进仓库。后续按功能分支开发、评审后合并，发布前回归测试，升级前先备份。多人流程是管理方案，不冒充历史记录。',25);
txt(s,'github.com/Uncnbb/TPMS',.55,1.38,12.1,.58,26,{bold:true,hyperlink:{url:'https://github.com/Uncnbb/TPMS'}});
table(s,[['纳入版本管理','排除运行数据'],['源码 / 前端 / 脚本 / 测试','数据库 / 备份 / 日志'],['英文 README / MIT / 第三方许可','浏览器会话 / 密码环境文件']], [6.1,6.13],2.15,.65);
const steps=['材料核查','测试留证','提交开源','分支评审','发布维护'];steps.forEach((v,i)=>{label(s,v,.55+i*2.48,4.6,2.1,.7);if(i<4)line(s,2.65+i*2.48,4.95,3.03+i*2.48,4.95);});txt(s,'前 3 项为本次工作；分支评审与持续维护为后续方案',.55,5.47,12.1,.3,F.caption,{color:'555555'});
const videos=[
 ['甲：选课与请假审批','demo-A-workflow','学生选课\n学生提交请假\n教师标记已阅\n教务批准\n学生查看结果','先看甲。学生先选课，再提交关联课程的请假。教师确认已阅，教务通过申请，学生就能看到审批结果。这里要区分教师已阅和最终批准，两个动作承担的责任不一样。',35],
 ['乙：教室借用与调课','demo-B-resources','查询并申请教室\n取消待审批借用\n教师申请调课\n教务审批\n新安排生效','乙展示两类资源事务。教室借用可以申请，也可以取消待审批记录。教师提交调课后，要由教务批准才会更新正式安排。系统会重新检查冲突，避免旧申请覆盖新的课表。',35],
 ['丙：通知回执与管理','demo-C-notice-admin','教师发布课程通知\n学生打开阅读\n教师查看回执\n教务查看日志\n创建数据库备份','丙先发布一条课程通知，再用学生账号阅读，教师就能看到回执。后半段展示人员列表、操作日志和备份入口。这样既能完成教学沟通，也能保留日常维护所需的记录。',35]
];
for(const [title,file,steps,spoken,sec] of videos){s=base(title,spoken,sec);const video=path.join(root,'docs/demo',file+'.mp4'),cover=path.join(root,'docs/demo',file+'.png');s.addMedia({type:'video',path:video,cover:'image/png;base64,'+fs.readFileSync(cover).toString('base64'),x:.55,y:1.35,w:7.2,h:4.5,objectName:'Embedded demo video'});txt(s,steps,8.1,1.65,4.4,3.5,F.body,{paraSpaceAfterPt:15});txt(s,'点击视频播放 · 实际页面操作 · 无旁白',8.1,5.28,4.4,.43,F.caption,{color:'555555'});}
s=base('测试情况：甲、乙、丙三个代表用例','测试这里只讲三个容易理解的例子。甲看请假能不能完整走通，乙看名额满了会不会还选进去，丙看同一个人重复阅读会不会重复计数。完整测试还有接口和浏览器回归，当前没有独立的 C++ 单元测试，也没有做生产负载测试。',35);
table(s,[['用例','怎么测','应该看到什么'],['甲','学生请假，教师已阅，教务批准','申请通过，学生收到结果'],['乙','两名学生争最后一个选课名额','只成功一人，不超额'],['丙','同一学生两次打开一条通知','已读人数只增加一人']], [1.1,5.65,5.48],1.35,.72);
txt(s,'79',.75,4.5,2,.58,F.stat,{bold:true});txt(s,'条编号检查通过',.75,5.15,3.2,.4,F.small);txt(s,'12',4.9,4.5,2,.58,F.stat,{bold:true});txt(s,'个工作流测试通过',4.9,5.15,3.4,.4,F.small);txt(s,'16',9.05,4.5,2,.58,F.stat,{bold:true});txt(s,'组 UI 检查通过',9.05,5.15,3.4,.4,F.small);txt(s,'Python / unittest / Playwright；各套测试有重叠，不能相加当作独立用例数',.55,5.66,12.1,.25,F.caption,{color:'555555'});
s=base('项目回顾、特色与后续分工','核心流程和 Windows 演示已经完成。项目特色是处理过程可追踪，而且审批时会再次检查资源。后续可按前端、业务数据、测试交付分工，真实成员完成情况以实际记录为准。最大的体会是，页面能提交还不够，重复操作和状态变化更需要认真测试。',30);
table(s,[['当前已完成','后续完善'],['三角色业务闭环与持久化','独立单元测试、覆盖率与性能测试'],['Windows 回归、录屏与 Git 管理','数据库升级迁移与持续维护']], [6.1,6.13],1.35,.67);
txt(s,'特色：流程可追踪，审批重查资源，防止重复操作',.55,3.72,12.1,.55,F.body,{bold:true});
table(s,[['协作分工方案','完成情况表述'],['前端交互 / 业务数据 / 测试交付','已有成果按模块展示，真实人员归属待填']], [6.1,6.13],4.48,.48);
txt(s,'复盘：最费心的是状态一致性，而不是多画几个页面',.55,5.57,12.1,.32,F.small);

// Reference/backup material is kept outside the timed main talk.
s=base('附录：资料与演示边界','这一页留作答疑。功能和测试数字可在仓库追溯。调课更新周课表，教师已阅不代表审批通过。',0);s.hidden=true;
table(s,[['资料','对应内容'],['项目源码与 README','业务范围、构建与启动'],['docs/verification','79 条检查、12 个工作流、16 组 UI 证据'],['docs/demo','三段实录与录制结果清单'],['LICENSE / THIRD_PARTY.md','MIT 与第三方许可边界']], [4.0,8.23],1.5,.7);
txt(s,'未宣称：生产级性能、完整单元测试、自动数据库迁移',.55,5.15,12.1,.45,F.body);
fs.writeFileSync(path.join(out,'逐页口语讲稿.md'),'# TPMS 五分钟答辩讲稿\n\n主讲 9 页，建议总时长 '+notes.slice(0,9).reduce((a,n)=>a+n.seconds,0)+' 秒，视频期间同步讲解。第 10 页为答疑附录。\n\n'+notes.map((n,i)=>`## 第 ${i+1} 页：${n.title}\n\n建议 ${n.seconds} 秒。\n\n${n.spoken}\n`).join('\n'));
p.writeFile({fileName:path.join(out,'TPMS_五分钟答辩_黑白含视频.pptx')});
