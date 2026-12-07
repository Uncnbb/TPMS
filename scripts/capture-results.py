"""Build real result screenshots using isolated, asserted scenario fixtures."""
import os, sys, json, subprocess
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tests'))
from support import Server, STUDENT, TEACHER, ADMIN, future

with Server() as s:
    student=s.login(STUDENT); teacher=s.login(TEACHER); admin=s.login(ADMIN)
    lid=s.expect('POST','leaves',{'leaveType':'事假','startTime':future(4)+' 08:00','endTime':future(4)+' 12:00','reason':'参加校内活动','scheduleIds':[2]},student)['leaveId']
    s.expect('POST',f'teacher/leaves/{lid}/read',token=teacher)
    s.expect('POST',f'approvals/{lid}/approve',{'comment':'同意申请'},admin)
    other=s.login('2023080909004')
    s.sql('UPDATE t_course SET capacity=enrolled_count+1 WHERE course_id=1')
    tokens=[student,other]
    with ThreadPoolExecutor(2) as pool:
        responses=list(pool.map(lambda t:s.call('POST','enrollments',{'scheduleId':1},t),tokens))
    assert sorted(x[0] for x in responses)==[200,409]
    loser=tokens[next(i for i,r in enumerate(responses) if r[0]==409)]
    assert s.one('SELECT capacity-enrolled_count FROM t_course WHERE course_id=1')==0
    nid=s.expect('POST','notices',{'title':'课程安排提醒','content':'请查看本周课程安排。','scopeType':'course','scopeValue':2},teacher)['noticeId']
    s.expect('POST',f'notices/{nid}/read',token=student)
    s.expect('POST',f'notices/{nid}/read',token=student)
    assert s.expect('GET',f'notices/{nid}/receipts',token=teacher)['readCount']==1
    env={**os.environ,'TPMS_CAPTURE_AUTH':json.dumps({'student':student,'teacher':teacher,'loser':loser})}
    subprocess.run(['node',str(Path(__file__).with_suffix('.cjs')),s.url],env=env,check=True)
    out=Path(__file__).resolve().parents[1]/'docs/presentation/assets'
    (out/'scenario-evidence.json').write_text(json.dumps({'leave':'approved','lastSeatStatuses':[r[0] for r in responses],'remaining':0,'readAttempts':2,'readCount':1,'source':'real application, temporary fixture database'},indent=2),encoding='utf-8')
