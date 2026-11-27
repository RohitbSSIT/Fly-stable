import { adminApi } from '@/lib/api';

export async function loadStudents() {
  const pageSize = 100;
  const students = [];
  for (let offset = 0; ; offset += pageSize) {
    const page = await adminApi.students('', offset, pageSize);
    students.push(...page);
    if (page.length < pageSize) return students;
  }
}
