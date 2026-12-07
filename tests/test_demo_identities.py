"""Demo aliases persist across upgrades without renaming non-demo users."""
import unittest
from support import Server

class DemoIdentities(unittest.TestCase):
    def test_upgrade_preserves_non_demo_names(self):
        with Server() as server:
            server.sql("UPDATE t_student SET name='旧示例名称' WHERE student_no='2023080909001'")
            server.sql("UPDATE t_user SET demo=0 WHERE username='2023080909002'")
            server.sql("UPDATE t_student SET name='自定义名称' WHERE student_no='2023080909002'")
            server.stop()
            server.start()
            self.assertEqual(server.one("SELECT name FROM t_student WHERE student_no='2023080909001'"), '学生甲')
            self.assertEqual(server.one("SELECT name FROM t_student WHERE student_no='2023080909002'"), '自定义名称')
            self.assertEqual(server.one("SELECT name FROM t_teacher WHERE teacher_no='T2018007'"), '教师甲')
            self.assertEqual(server.one("SELECT name FROM t_admin LIMIT 1"), '管理员甲')

if __name__ == '__main__':
    unittest.main(verbosity=2)

