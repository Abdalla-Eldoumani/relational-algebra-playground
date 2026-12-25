/* Answers to the ten exercises, checked the way the Check button checks them. The right ones are the
   question asked in another way. The wrong ones are mistakes a student would make, and most of those
   return the right tuples on COMPANY. */
const RA = require('../src/engine.js'),
  DBS = require('../src/dbs.js'),
  CONTENT = require('../src/content.js');
const { DOMParser } = require('@xmldom/xmldom');
const assert = require('assert');

// An answer is written as one nested expression and turned into named steps here.
const step = (op) => (l, r, cond) => ({ op, in: [l, r], args: cond ? { cond } : {} });
const [union, intersect, diff, product, natjoin, division] = [
  'union',
  'intersect',
  'diff',
  'product',
  'natjoin',
  'division',
].map(step);
const [join, ljoin, rjoin, fjoin] = ['join', 'ljoin', 'rjoin', 'fjoin'].map(step);
const select = (from, cond) => ({ op: 'select', in: [from], args: { cond } });
const project = (from, ...attrs) => ({ op: 'project', in: [from], args: { attrs } });
const rename = (from, rel, names) => ({
  op: 'rename',
  in: [from],
  args: { rel, attrs: Object.entries(names || {}).map(([a, b]) => ({ from: a, to: b })) },
});
const agg = (from, group, ...fns) => ({
  op: 'agg',
  in: [from],
  args: { group, fns: fns.map(([fn, attr, as]) => ({ fn, attr, as: as || '' })) },
});
function stepsOf(answer) {
  const steps = [];
  (function add(x) {
    if (typeof x === 'string') return 'rel:' + x;
    const ins = x.in.map(add);
    steps.push({ id: steps.length + 1, name: 'S' + (steps.length + 1), op: x.op, in: ins, args: x.args });
    return 'step:' + steps.length;
  })(answer);
  return steps;
}

const EMP = 'EMPLOYEE',
  DEPT = 'DEPARTMENT',
  LOC = 'DEPT_LOCATIONS',
  PROJ = 'PROJECT',
  WORKS = 'WORKS_ON',
  KIDS = 'DEPENDENT';
const ALL = ['Fname', 'Minit', 'Lname', 'Ssn', 'Bdate', 'Address', 'Sex', 'Salary', 'Super_ssn', 'Dno'];
const S = rename(EMP, 'S');
const supervisors = rename(project(EMP, 'Super_ssn'), '', { Super_ssn: 'Ssn' });
const managers = rename(project(DEPT, 'Mgr_ssn'), '', { Mgr_ssn: 'Ssn' });
const pairs = project(WORKS, 'Essn', 'Pno');
const numbers = (projects) => rename(project(projects, 'Pnumber'), '', { Pnumber: 'Pno' });
const named = (name) => select(PROJ, `Pname = '${name}'`);
const houston = select(PROJ, "Plocation = 'Houston'");
const dept4 = select(PROJ, 'Dnum = 4');
const women5 = select(EMP, "Sex = 'F' AND Dno = 5");
const onX = join(join(named('ProductX'), WORKS, 'Pnumber = Pno'), EMP, 'Essn = Ssn');

const answers = {
  // employees who earn more than 30000
  x1: {
    right: {
      'the comparison turned round': select(EMP, '30000 < Salary'),
      'everyone less those on 30000 or under': diff(EMP, select(EMP, 'Salary <= 30000')),
      'two ranges in a union': union(
        select(EMP, 'Salary > 30000 AND Salary <= 40000'),
        select(EMP, 'Salary > 40000'),
      ),
      'matched back on the key': natjoin(project(select(EMP, 'Salary > 30000'), 'Ssn'), EMP),
    },
    wrong: {
      'at least 30000': select(EMP, 'Salary >= 30000'),
      'a cut-off read from the table': select(EMP, 'Salary > 35000'),
      'the next salary in the table': select(EMP, 'Salary >= 38000'),
      'leaves out the two low salaries in the table': select(EMP, 'Salary <> 25000 AND Salary <> 30000'),
      'drops attributes': project(select(EMP, 'Salary > 30000'), 'Fname', 'Lname', 'Salary'),
      'matched back on the last name': natjoin(project(select(EMP, 'Salary > 30000'), 'Lname'), EMP),
      'only those who work on a project': project(
        join(select(EMP, 'Salary > 30000'), project(WORKS, 'Essn'), 'Ssn = Essn'),
        ...ALL,
      ),
    },
  },
  // first and last names of the women in department 5
  x2: {
    right: {
      'two selects in a row': project(select(select(EMP, 'Dno = 5'), "Sex = 'F'"), 'Fname', 'Lname'),
      'an intersection': project(
        intersect(select(EMP, "Sex = 'F'"), select(EMP, 'Dno = 5')),
        'Fname',
        'Lname',
      ),
      'through DEPARTMENT': project(
        select(join(EMP, select(DEPT, 'Dnumber = 5'), 'Dno = Dnumber'), "Sex = 'F'"),
        'Fname',
        'Lname',
      ),
      'last name first': project(women5, 'Lname', 'Fname'),
      'last name first, under other names': rename(project(women5, 'Lname', 'Fname'), '', {
        Lname: 'Last',
        Fname: 'First',
      }),
    },
    wrong: {
      'OR for AND': project(select(EMP, "Sex = 'F' OR Dno = 5"), 'Fname', 'Lname'),
      'a union for the intersection': project(
        union(select(EMP, "Sex = 'F'"), select(EMP, 'Dno = 5')),
        'Fname',
        'Lname',
      ),
      'an extra salary condition': project(select(women5, 'Salary = 25000'), 'Fname', 'Lname'),
      'women outside department 4': project(select(EMP, "Sex = 'F' AND Dno <> 4"), 'Fname', 'Lname'),
      'women above department 4': project(select(EMP, "Sex = 'F' AND Dno > 4"), 'Fname', 'Lname'),
      'the department by its name': project(
        select(join(EMP, select(DEPT, "Dname = 'Research'"), 'Dno = Dnumber'), "Sex = 'F'"),
        'Fname',
        'Lname',
      ),
      'women who report to Wong': project(
        select(EMP, "Sex = 'F' AND Super_ssn = '333445555'"),
        'Fname',
        'Lname',
      ),
      'only women who supervise nobody': project(
        natjoin(diff(project(women5, 'Ssn'), supervisors), EMP),
        'Fname',
        'Lname',
      ),
    },
  },
  // every salary amount
  x3: {
    right: {
      'under another name': rename(project(EMP, 'Salary'), '', { Salary: 'Amount' }),
      'one group per salary': project(agg(EMP, ['Salary'], ['COUNT', 'Ssn', 'n']), 'Salary'),
      'women and men in a union': union(
        project(select(EMP, "Sex = 'F'"), 'Salary'),
        project(select(EMP, "Sex = 'M'"), 'Salary'),
      ),
    },
    wrong: {
      'the name kept, so equal salaries stay apart': project(EMP, 'Lname', 'Salary'),
      'counted instead of listed': agg(EMP, [], ['COUNT', 'Salary']),
      'the highest one': agg(EMP, [], ['MAX', 'Salary']),
      'the highest one of each department': project(agg(EMP, ['Dno'], ['MAX', 'Salary', 'm']), 'm'),
      'only those who work on a project': project(join(EMP, WORKS, 'Ssn = Essn'), 'Salary'),
      'only those who have a supervisor': project(select(EMP, 'Super_ssn IS NOT NULL'), 'Salary'),
    },
  },
  // projects in Houston with the name of the department that controls each
  x4: {
    right: {
      'the join first': project(
        select(join(PROJ, DEPT, 'Dnum = Dnumber'), "Plocation = 'Houston'"),
        'Pname',
        'Dname',
      ),
      'a product and a select': project(
        select(product(PROJ, DEPT), "Dnum = Dnumber AND Plocation = 'Houston'"),
        'Pname',
        'Dname',
      ),
      'a rename and a natural join': project(
        natjoin(houston, rename(DEPT, '', { Dnumber: 'Dnum' })),
        'Pname',
        'Dname',
      ),
      'the department first': project(join(DEPT, houston, 'Dnumber = Dnum'), 'Dname', 'Pname'),
    },
    wrong: {
      'every project': project(join(PROJ, DEPT, 'Dnum = Dnumber'), 'Pname', 'Dname'),
      'matched on the project number': project(join(houston, DEPT, 'Pnumber = Dnumber'), 'Pname', 'Dname'),
      'a natural join with no name in common': project(natjoin(houston, DEPT), 'Pname', 'Dname'),
      'projects of departments in Houston': project(
        join(PROJ, natjoin(DEPT, select(LOC, "Dlocation = 'Houston'")), 'Dnum = Dnumber'),
        'Pname',
        'Dname',
      ),
      'the department has to be in Houston too': project(
        join(houston, natjoin(DEPT, select(LOC, "Dlocation = 'Houston'")), 'Dnum = Dnumber'),
        'Pname',
        'Dname',
      ),
      'joined to the locations as well': project(
        join(houston, natjoin(DEPT, LOC), 'Dnum = Dnumber'),
        'Pname',
        'Dname',
      ),
      'project numbers read from the table': project(
        join(select(PROJ, 'Pnumber = 3 OR Pnumber = 20'), DEPT, 'Dnum = Dnumber'),
        'Pname',
        'Dname',
      ),
      'only projects somebody works on': project(
        join(join(houston, WORKS, 'Pnumber = Pno'), DEPT, 'Dnum = Dnumber'),
        'Pname',
        'Dname',
      ),
    },
  },
  // last names of the employees who work on ProductX
  x5: {
    right: {
      'the joins first': project(
        select(join(join(EMP, WORKS, 'Ssn = Essn'), PROJ, 'Pno = Pnumber'), "Pname = 'ProductX'"),
        'Lname',
      ),
      'renames and natural joins': project(
        natjoin(natjoin(numbers(named('ProductX')), WORKS), rename(EMP, '', { Ssn: 'Essn' })),
        'Lname',
      ),
      'a division by one project': project(
        join(EMP, division(pairs, numbers(named('ProductX'))), 'Ssn = Essn'),
        'Lname',
      ),
    },
    wrong: {
      'project number 1, read from the table': project(
        join(select(WORKS, 'Pno = 1'), EMP, 'Essn = Ssn'),
        'Lname',
      ),
      'the project by its location': project(
        join(join(select(PROJ, "Plocation = 'Bellaire'"), WORKS, 'Pnumber = Pno'), EMP, 'Essn = Ssn'),
        'Lname',
      ),
      'everyone in the department that controls it': project(
        join(named('ProductX'), EMP, 'Dnum = Dno'),
        'Lname',
      ),
      'only that department': project(select(onX, 'Dnum = Dno'), 'Lname'),
      'the project number matched to the department': project(
        join(named('ProductX'), EMP, 'Pnumber = Dno'),
        'Lname',
      ),
      'the people they supervise': project(
        join(join(named('ProductX'), WORKS, 'Pnumber = Pno'), EMP, 'Essn = Super_ssn'),
        'Lname',
      ),
      'first names': project(onX, 'Fname'),
      'only those whose hours are known': project(select(onX, 'Hours > 0'), 'Lname'),
    },
  },
  // last names of the employees who supervise nobody
  x6: {
    right: {
      'a left outer join and IS NULL': project(
        select(ljoin(EMP, S, 'EMPLOYEE.Ssn = S.Super_ssn'), 'S.Ssn IS NULL'),
        'EMPLOYEE.Lname',
      ),
      'whole tuples less the supervisors': project(
        diff(EMP, project(join(EMP, rename(supervisors, 'T', { Ssn: 'Boss' }), 'Ssn = Boss'), ...ALL)),
        'Lname',
      ),
      'a count of 0': project(
        select(
          agg(
            ljoin(EMP, S, 'EMPLOYEE.Ssn = S.Super_ssn'),
            ['EMPLOYEE.Ssn', 'EMPLOYEE.Lname'],
            ['COUNT', 'S.Ssn', 'n'],
          ),
          'n = 0',
        ),
        'Lname',
      ),
    },
    wrong: {
      'managers for supervisors': project(natjoin(diff(project(EMP, 'Ssn'), managers), EMP), 'Lname'),
      'a difference of last names': diff(project(EMP, 'Lname'), project(natjoin(supervisors, EMP), 'Lname')),
      'a union for the difference': project(natjoin(union(project(EMP, 'Ssn'), supervisors), EMP), 'Lname'),
      'the difference the other way round': project(
        natjoin(diff(supervisors, project(EMP, 'Ssn')), EMP),
        'Lname',
      ),
      'whoever has no supervisor': project(select(EMP, 'Super_ssn IS NULL'), 'Lname'),
      'whoever does not report to Borg': project(select(EMP, "Super_ssn <> '888665555'"), 'Lname'),
      'whoever earns under 40000': project(select(EMP, 'Salary < 40000'), 'Lname'),
    },
  },
  // last name of each employee, then of their supervisor
  x7: {
    right: {
      'the supervisor under other attribute names': project(
        join(EMP, rename(EMP, 'S', { Ssn: 'Sssn', Lname: 'Sname' }), 'EMPLOYEE.Super_ssn = Sssn'),
        'Lname',
        'Sname',
      ),
      'a natural join on the renamed key': project(
        natjoin(
          project(EMP, 'Lname', 'Super_ssn'),
          rename(project(EMP, 'Ssn', 'Lname'), 'S', { Ssn: 'Super_ssn', Lname: 'Sname' }),
        ),
        'Lname',
        'Sname',
      ),
      'the renamed copy as the employee': project(
        join(S, EMP, 'S.Super_ssn = EMPLOYEE.Ssn'),
        'S.Lname',
        'EMPLOYEE.Lname',
      ),
    },
    wrong: {
      'the supervisor first': project(
        join(EMP, S, 'EMPLOYEE.Super_ssn = S.Ssn'),
        'S.Lname',
        'EMPLOYEE.Lname',
      ),
      'the condition the wrong way round': project(
        join(EMP, S, 'EMPLOYEE.Ssn = S.Super_ssn'),
        'EMPLOYEE.Lname',
        'S.Lname',
      ),
      'the manager of the department': project(
        join(join(EMP, DEPT, 'Dno = Dnumber'), S, 'Mgr_ssn = S.Ssn'),
        'EMPLOYEE.Lname',
        'S.Lname',
      ),
      'everyone, with NULL for the head': project(
        ljoin(EMP, S, 'EMPLOYEE.Super_ssn = S.Ssn'),
        'EMPLOYEE.Lname',
        'S.Lname',
      ),
      'people in the same department': project(
        join(EMP, S, 'EMPLOYEE.Dno = S.Dno'),
        'EMPLOYEE.Lname',
        'S.Lname',
      ),
      'only supervisors who earn more': project(
        join(EMP, S, 'EMPLOYEE.Super_ssn = S.Ssn AND EMPLOYEE.Salary < S.Salary'),
        'EMPLOYEE.Lname',
        'S.Lname',
      ),
      'only supervisors who manage a department': project(
        join(join(EMP, S, 'EMPLOYEE.Super_ssn = S.Ssn'), DEPT, 'S.Ssn = Mgr_ssn'),
        'EMPLOYEE.Lname',
        'S.Lname',
      ),
    },
  },
  // Ssn of the employees who work on every project of department 4
  x8: {
    right: {
      'the division written out': diff(
        project(pairs, 'Essn'),
        project(diff(product(project(pairs, 'Essn'), numbers(dept4)), pairs), 'Essn'),
      ),
      'as many projects as the department has': project(
        join(
          agg(join(WORKS, dept4, 'Pno = Pnumber'), ['Essn'], ['COUNT', 'Pno', 'n']),
          agg(dept4, [], ['COUNT', 'Pnumber', 'm']),
          'n = m',
        ),
        'Essn',
      ),
      'matched back to EMPLOYEE': project(join(EMP, division(pairs, numbers(dept4)), 'Ssn = Essn'), 'Ssn'),
    },
    wrong: {
      'any project of department 4': project(join(WORKS, dept4, 'Pno = Pnumber'), 'Essn'),
      'every project there is': division(pairs, numbers(PROJ)),
      'projects 10 and 30, read from the table': intersect(
        project(select(WORKS, 'Pno = 10'), 'Essn'),
        project(select(WORKS, 'Pno = 30'), 'Essn'),
      ),
      'the projects in Stafford': division(pairs, numbers(select(PROJ, "Plocation = 'Stafford'"))),
      'the department by its name': division(
        pairs,
        numbers(join(PROJ, select(DEPT, "Dname = 'Administration'"), 'Dnum = Dnumber')),
      ),
      'only employees of department 4': project(
        join(select(EMP, 'Dno = 4'), division(pairs, numbers(dept4)), 'Ssn = Essn'),
        'Ssn',
      ),
      'department 4 on 25000': project(select(EMP, 'Dno = 4 AND Salary = 25000'), 'Ssn'),
      'two projects of department 4': project(
        select(agg(join(WORKS, dept4, 'Pno = Pnumber'), ['Essn'], ['COUNT', 'Pno', 'n']), 'n = 2'),
        'Essn',
      ),
      'hours counted for projects': project(
        join(
          agg(join(WORKS, dept4, 'Pno = Pnumber'), ['Essn'], ['COUNT', 'Hours', 'n']),
          agg(dept4, [], ['COUNT', 'Pnumber', 'm']),
          'n = m',
        ),
        'Essn',
      ),
    },
  },
  // for each department number, how many employees and the highest salary
  x9: {
    right: {
      'named results': agg(EMP, ['Dno'], ['COUNT', 'Ssn', 'Employees'], ['MAX', 'Salary', 'Highest']),
      'two aggregates and a natural join': natjoin(
        agg(EMP, ['Dno'], ['COUNT', 'Ssn', 'n']),
        agg(EMP, ['Dno'], ['MAX', 'Salary', 'm']),
      ),
      'joined to DEPARTMENT, grouped by Dnumber': agg(
        join(DEPT, EMP, 'Dnumber = Dno'),
        ['Dnumber'],
        ['COUNT', 'Ssn'],
        ['MAX', 'Salary'],
      ),
    },
    wrong: {
      'the highest salary first': agg(EMP, ['Dno'], ['MAX', 'Salary'], ['COUNT', 'Ssn']),
      'the highest salary first, under other names': agg(
        EMP,
        ['Dno'],
        ['MAX', 'Salary', 'm'],
        ['COUNT', 'Ssn', 'n'],
      ),
      'the salaries added up': agg(EMP, ['Dno'], ['COUNT', 'Ssn'], ['SUM', 'Salary']),
      'no grouping': agg(EMP, [], ['COUNT', 'Ssn'], ['MAX', 'Salary']),
      'counted by an attribute that can be NULL': agg(
        EMP,
        ['Dno'],
        ['COUNT', 'Super_ssn'],
        ['MAX', 'Salary'],
      ),
      'counted after a projection without the key': agg(
        project(EMP, 'Dno', 'Fname', 'Lname', 'Salary'),
        ['Dno'],
        ['COUNT', 'Lname'],
        ['MAX', 'Salary'],
      ),
      'the salary of the manager': project(
        join(
          agg(EMP, ['Dno'], ['COUNT', 'Ssn', 'n']),
          join(DEPT, rename(EMP, 'M'), 'Mgr_ssn = Ssn'),
          'EMPLOYEE.Dno = Dnumber',
        ),
        'EMPLOYEE.Dno',
        'n',
        'Salary',
      ),
      'only departments with a project': agg(
        join(EMP, project(PROJ, 'Dnum'), 'Dno = Dnum'),
        ['Dno'],
        ['COUNT', 'Ssn'],
        ['MAX', 'Salary'],
      ),
    },
  },
  // every employee with each dependent, NULL for those who have none
  x10: {
    right: {
      'a right outer join': project(rjoin(KIDS, EMP, 'Essn = Ssn'), 'Lname', 'Dependent_name'),
      'a full outer join, every dependent having an employee': project(
        fjoin(EMP, KIDS, 'Ssn = Essn'),
        'Lname',
        'Dependent_name',
      ),
      'the dependent first': project(ljoin(EMP, KIDS, 'Ssn = Essn'), 'Dependent_name', 'Lname'),
    },
    wrong: {
      'a plain join': project(join(EMP, KIDS, 'Ssn = Essn'), 'Lname', 'Dependent_name'),
      'the wrong side kept': project(rjoin(EMP, KIDS, 'Ssn = Essn'), 'Lname', 'Dependent_name'),
      'a natural join': project(natjoin(EMP, KIDS), 'Lname', 'Dependent_name'),
      'matched on the supervisor': project(ljoin(EMP, KIDS, 'Super_ssn = Essn'), 'Lname', 'Dependent_name'),
      'first names': project(ljoin(EMP, KIDS, 'Ssn = Essn'), 'Fname', 'Dependent_name'),
      'the head office left out of the match': project(
        ljoin(EMP, KIDS, 'Ssn = Essn AND Dno > 1'),
        'Lname',
        'Dependent_name',
      ),
      'only employees who work on a project': project(
        ljoin(
          project(join(EMP, project(WORKS, 'Essn'), 'Ssn = Essn'), 'Ssn', 'Lname'),
          rename(KIDS, 'K', { Essn: 'Kssn' }),
          'Ssn = Kssn',
        ),
        'Lname',
        'Dependent_name',
      ),
    },
  },
};

const companies = [DBS.list.company, DBS.companyTwo].map((d) =>
  RA.loadDatabase(d.schema, DBS.dataXml(d), DOMParser),
);
assert.deepStrictEqual(companies[1].problems, [], 'the second set of company data keeps every key');

const count = { right: 0, wrong: 0, lucky: 0 },
  problems = [];
for (const ex of CONTENT.exercises) {
  const solution = CONTENT.materialise(
    ex.steps,
    (
      (id) => () =>
        ++id
    )(0),
  );
  for (const kind of ['right', 'wrong'])
    for (const [label, answer] of Object.entries(answers[ex.id][kind])) {
      const steps = stepsOf(answer),
        r = RA.evaluate(companies[0], steps).get(steps.length);
      assert(r.ok, `${ex.id}, ${label}: ${JSON.stringify(r.errors)}`);
      const c = RA.checkAnswer(companies, steps, steps.length, solution, ex.ordered);
      if (c.same !== (kind === 'right'))
        problems.push(`${ex.id} calls a ${kind} answer ${c.same ? 'correct' : 'wrong'}: ${label}`);
      count[kind]++;
      if (c.why === 'lucky') count.lucky++;
    }
}
assert.deepStrictEqual(problems, []);
console.log(
  `exercises: ${count.right} right answers accepted and ${count.wrong} wrong ones refused, ${count.lucky} of them right on COMPANY by luck`,
);
