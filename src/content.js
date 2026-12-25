/* Worked examples and practice exercises on the COMPANY database.
   A step names its inputs. A name that is not an earlier step is a relation of the database. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RA_CONTENT = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const s = (name, op, ins, args) => ({ name, op, in: ins, args: args || {} });
  const examples = [
    {
      id: 'select-project',
      title: 'Select, then project',
      about: 'Names and salaries of the employees in department 5.',
      steps: [
        s('DEP5_EMPS', 'select', ['EMPLOYEE'], { cond: 'Dno = 5' }),
        s('RESULT', 'project', ['DEP5_EMPS'], { attrs: ['Fname', 'Lname', 'Salary'] }),
      ],
    },
    {
      id: 'union',
      title: 'Union',
      about: 'Ssn of everyone who works in department 5 or directly supervises someone who does.',
      steps: [
        s('DEP5_EMPS', 'select', ['EMPLOYEE'], { cond: 'Dno = 5' }),
        s('RESULT1', 'project', ['DEP5_EMPS'], { attrs: ['Ssn'] }),
        s('SUPERS', 'project', ['DEP5_EMPS'], { attrs: ['Super_ssn'] }),
        s('RESULT2', 'rename', ['SUPERS'], { rel: '', attrs: [{ from: 'Super_ssn', to: 'Ssn' }] }),
        s('RESULT', 'union', ['RESULT1', 'RESULT2']),
      ],
    },
    {
      id: 'product-select',
      title: 'Product, then select',
      about:
        'Female employees and their dependents. The product pairs every employee with every dependent, and the select keeps the pairs that belong together.',
      steps: [
        s('FEMALE_EMPS', 'select', ['EMPLOYEE'], { cond: "Sex = 'F'" }),
        s('EMPNAMES', 'project', ['FEMALE_EMPS'], { attrs: ['Fname', 'Lname', 'Ssn'] }),
        s('EMP_DEPENDENTS', 'product', ['EMPNAMES', 'DEPENDENT']),
        s('ACTUAL_DEPS', 'select', ['EMP_DEPENDENTS'], { cond: 'Ssn = Essn' }),
        s('RESULT', 'project', ['ACTUAL_DEPS'], { attrs: ['Fname', 'Lname', 'Dependent_name'] }),
      ],
    },
    {
      id: 'join',
      title: 'Join',
      about: 'Name and address of everyone who works for the Research department.',
      tryThis: 'Open the first step, change Research to Administration and watch the tables change.',
      steps: [
        s('RESEARCH_DEPT', 'select', ['DEPARTMENT'], { cond: "Dname = 'Research'" }),
        s('RESEARCH_EMPS', 'join', ['RESEARCH_DEPT', 'EMPLOYEE'], { cond: 'Dnumber = Dno' }),
        s('RESULT', 'project', ['RESEARCH_EMPS'], { attrs: ['Fname', 'Lname', 'Address'] }),
      ],
    },
    {
      id: 'natural-join',
      title: 'Natural join',
      about:
        'Departments with their locations. The two relations share Dnumber, so it is matched and kept once.',
      steps: [s('DEPT_LOCS', 'natjoin', ['DEPARTMENT', 'DEPT_LOCATIONS'])],
    },
    {
      id: 'difference',
      title: 'Difference',
      about: 'Names of employees who have no dependents.',
      steps: [
        s('ALL_EMPS', 'project', ['EMPLOYEE'], { attrs: ['Ssn'] }),
        s('DEP_SSNS', 'project', ['DEPENDENT'], { attrs: ['Essn'] }),
        s('EMPS_WITH_DEPS', 'rename', ['DEP_SSNS'], { rel: '', attrs: [{ from: 'Essn', to: 'Ssn' }] }),
        s('EMPS_WITHOUT_DEPS', 'diff', ['ALL_EMPS', 'EMPS_WITH_DEPS']),
        s('WITH_NAMES', 'natjoin', ['EMPS_WITHOUT_DEPS', 'EMPLOYEE']),
        s('RESULT', 'project', ['WITH_NAMES'], { attrs: ['Lname', 'Fname'] }),
      ],
    },
    {
      id: 'self-join',
      title: 'Rename for a self-join',
      about: 'Each employee next to their supervisor. EMPLOYEE is used twice, so one copy is renamed to S.',
      steps: [
        s('S', 'rename', ['EMPLOYEE'], { rel: 'S', attrs: [] }),
        s('PAIRS', 'join', ['EMPLOYEE', 'S'], { cond: 'EMPLOYEE.Super_ssn = S.Ssn' }),
        s('RESULT', 'project', ['PAIRS'], {
          attrs: ['EMPLOYEE.Fname', 'EMPLOYEE.Lname', 'S.Fname', 'S.Lname'],
        }),
      ],
    },
    {
      id: 'division',
      title: 'Division',
      about: 'Ssn of employees who work on every project that John Smith works on.',
      steps: [
        s('SMITH', 'select', ['EMPLOYEE'], { cond: "Fname = 'John' AND Lname = 'Smith'" }),
        s('SMITH_WORK', 'join', ['WORKS_ON', 'SMITH'], { cond: 'Essn = Ssn' }),
        s('SMITH_PNOS', 'project', ['SMITH_WORK'], { attrs: ['Pno'] }),
        s('SSN_PNOS', 'project', ['WORKS_ON'], { attrs: ['Essn', 'Pno'] }),
        s('SSNS', 'division', ['SSN_PNOS', 'SMITH_PNOS']),
      ],
    },
    {
      id: 'aggregate',
      title: 'Grouping and aggregates',
      about: 'The number of employees and the average salary in each department.',
      steps: [
        s('DEPT_STATS', 'agg', ['EMPLOYEE'], {
          group: ['Dno'],
          fns: [
            { fn: 'COUNT', attr: 'Ssn', as: 'No_of_employees' },
            { fn: 'AVG', attr: 'Salary', as: 'Average_sal' },
          ],
        }),
      ],
    },
    {
      id: 'outer-join',
      title: 'Left outer join',
      about:
        'Every employee, with the department they manage if they manage one. Employees who manage nothing get NULL.',
      steps: [
        s('EMP_MGR', 'ljoin', ['EMPLOYEE', 'DEPARTMENT'], { cond: 'Ssn = Mgr_ssn' }),
        s('RESULT', 'project', ['EMP_MGR'], { attrs: ['Fname', 'Lname', 'Dname'] }),
      ],
    },
  ];

  // ordered marks a question that asks for its attributes in a certain order
  const exercises = [
    {
      id: 'x1',
      ops: 'σ',
      title: 'High earners',
      prompt: 'List the employees who earn more than 30000. Keep all attributes.',
      steps: [s('R', 'select', ['EMPLOYEE'], { cond: 'Salary > 30000' })],
    },
    {
      id: 'x2',
      ops: 'σ π',
      title: 'Two conditions',
      prompt: 'Give the first and last names of the female employees in department 5.',
      steps: [
        s('A', 'select', ['EMPLOYEE'], { cond: "Sex = 'F' AND Dno = 5" }),
        s('R', 'project', ['A'], { attrs: ['Fname', 'Lname'] }),
      ],
    },
    {
      id: 'x3',
      ops: 'π',
      title: 'A relation is a set',
      prompt: 'List every salary amount that at least one employee is paid. How many tuples do you expect?',
      steps: [s('R', 'project', ['EMPLOYEE'], { attrs: ['Salary'] })],
    },
    {
      id: 'x4',
      ops: 'σ ⋈ π',
      title: 'Projects in Houston',
      prompt:
        'For each project located in Houston, give the project name and the name of the department that controls it.',
      steps: [
        s('A', 'select', ['PROJECT'], { cond: "Plocation = 'Houston'" }),
        s('B', 'join', ['A', 'DEPARTMENT'], { cond: 'Dnum = Dnumber' }),
        s('R', 'project', ['B'], { attrs: ['Pname', 'Dname'] }),
      ],
    },
    {
      id: 'x5',
      ops: 'σ ⋈ ⋈ π',
      title: 'Who works on ProductX',
      prompt: 'Give the last names of the employees who work on the project named ProductX.',
      steps: [
        s('A', 'select', ['PROJECT'], { cond: "Pname = 'ProductX'" }),
        s('B', 'join', ['A', 'WORKS_ON'], { cond: 'Pnumber = Pno' }),
        s('C', 'join', ['B', 'EMPLOYEE'], { cond: 'Essn = Ssn' }),
        s('R', 'project', ['C'], { attrs: ['Lname'] }),
      ],
    },
    {
      id: 'x6',
      ops: 'π ρ − *',
      title: 'Nobody reports to them',
      prompt: 'Give the last names of the employees who do not supervise anyone.',
      steps: [
        s('A', 'project', ['EMPLOYEE'], { attrs: ['Ssn'] }),
        s('B', 'project', ['EMPLOYEE'], { attrs: ['Super_ssn'] }),
        s('C', 'rename', ['B'], { rel: '', attrs: [{ from: 'Super_ssn', to: 'Ssn' }] }),
        s('D', 'diff', ['A', 'C']),
        s('E', 'natjoin', ['D', 'EMPLOYEE']),
        s('R', 'project', ['E'], { attrs: ['Lname'] }),
      ],
    },
    {
      id: 'x7',
      ops: 'ρ ⋈ π',
      title: 'Employee and supervisor',
      ordered: true,
      prompt:
        'For each employee who has a supervisor, give the employee’s last name and then the supervisor’s last name, in that order.',
      steps: [
        s('S', 'rename', ['EMPLOYEE'], { rel: 'S', attrs: [] }),
        s('A', 'join', ['EMPLOYEE', 'S'], { cond: 'EMPLOYEE.Super_ssn = S.Ssn' }),
        s('R', 'project', ['A'], { attrs: ['EMPLOYEE.Lname', 'S.Lname'] }),
      ],
    },
    {
      id: 'x8',
      ops: 'σ π ÷',
      title: 'Every project of department 4',
      prompt: 'Give the Ssn of the employees who work on every project controlled by department 4.',
      steps: [
        s('A', 'select', ['PROJECT'], { cond: 'Dnum = 4' }),
        s('B', 'project', ['A'], { attrs: ['Pnumber'] }),
        s('C', 'rename', ['B'], { rel: '', attrs: [{ from: 'Pnumber', to: 'Pno' }] }),
        s('D', 'project', ['WORKS_ON'], { attrs: ['Essn', 'Pno'] }),
        s('R', 'division', ['D', 'C']),
      ],
    },
    {
      id: 'x9',
      ops: 'ℱ',
      title: 'Per department',
      ordered: true,
      prompt:
        'For each department number, give the number of employees and the highest salary, in that order.',
      steps: [
        s('R', 'agg', ['EMPLOYEE'], {
          group: ['Dno'],
          fns: [
            { fn: 'COUNT', attr: 'Ssn', as: '' },
            { fn: 'MAX', attr: 'Salary', as: '' },
          ],
        }),
      ],
    },
    {
      id: 'x10',
      ops: '⟕ π',
      title: 'Keep everyone',
      prompt:
        'List each employee’s last name with the name of each of their dependents. Employees with no dependents must still appear, with NULL as the dependent name.',
      steps: [
        s('A', 'ljoin', ['EMPLOYEE', 'DEPENDENT'], { cond: 'Ssn = Essn' }),
        s('R', 'project', ['A'], { attrs: ['Lname', 'Dependent_name'] }),
      ],
    },
  ];

  // Turns name references into the id form the engine uses.
  function materialise(list, nextId) {
    const ids = {};
    return list.map((st) => {
      const id = nextId();
      const out = {
        id,
        name: st.name,
        op: st.op,
        in: st.in.map((n) => (!n ? '' : ids[n] !== undefined ? 'step:' + ids[n] : 'rel:' + n)),
        args: JSON.parse(JSON.stringify(st.args)),
      };
      ids[st.name] = id;
      return out;
    });
  }
  return { examples, exercises, materialise };
});
