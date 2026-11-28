const RA = require('../src/engine.js'),
  DBS = require('../src/dbs.js'),
  CONTENT = require('../src/content.js');
const { DOMParser } = require('@xmldom/xmldom');
const initSql = require('sql.js/dist/sql-wasm.js');
const assert = require('assert');

function load(d) {
  return RA.loadDatabase(d.schema, DBS.dataXml(d), DOMParser);
}
function sqlite(SQL, db) {
  const s = new SQL.Database();
  s.run(RA.ddl(db));
  return s;
}
function sqlRows(s, text) {
  const r = s.exec(text);
  return r.length ? r[0].values : [];
}
const sortKeys = (rows) => rows.map((r) => JSON.stringify(r.map(RA.norm))).sort();
function agree(s, steps, res, id) {
  const q = RA.sqlFor(steps, res, id);
  if (!q) return null;
  const a = sortKeys(res.get(id).rows),
    b = sortKeys(sqlRows(s, q.text));
  return { ok: a.length === b.length && a.every((k, i) => k === b[i]), a, b, sql: q.text };
}

(async () => {
  const SQL = await initSql();
  let n = 0;
  const company = load(DBS.list.company),
    forestry = load(DBS.list.forestry);
  assert.deepStrictEqual(company.problems, [], 'COMPANY loads clean');
  assert.deepStrictEqual(forestry.problems, [], 'Forestry loads clean: ' + forestry.problems.join('; '));
  assert.strictEqual(company.rel.employee.rows.length, 8);
  const s = sqlite(SQL, company);

  // every example and every exercise solution: all steps valid, engine and SQLite agree on every step
  for (const item of CONTENT.examples.concat(CONTENT.exercises)) {
    let id = 0;
    const steps = CONTENT.materialise(item.steps, () => ++id);
    const res = RA.evaluate(company, steps);
    for (const st of steps) {
      const r = res.get(st.id);
      assert(r.ok, item.id + '/' + st.name + ': ' + JSON.stringify(r.errors));
      const c = agree(s, steps, res, st.id);
      assert(
        c.ok,
        item.id +
          '/' +
          st.name +
          ' disagrees with SQLite\n' +
          c.sql +
          '\n' +
          c.a.join('\n') +
          '\n--\n' +
          c.b.join('\n'),
      );
      assert(RA.lineHtml(st, res) && RA.exprHtml(steps, res, st.id) && RA.treeOf(steps, res, st.id));
      n++;
    }
  }
  // known answers from the textbook figures
  const run = (id) => {
    let k = 0;
    const item = CONTENT.examples.concat(CONTENT.exercises).find((e) => e.id === id);
    const steps = CONTENT.materialise(item.steps, () => ++k);
    const res = RA.evaluate(company, steps);
    return res.get(steps[steps.length - 1].id);
  };
  assert.deepStrictEqual(
    run('division')
      .rows.map((r) => r[0])
      .sort(),
    ['123456789', '453453453'],
  );
  assert.deepStrictEqual(
    run('difference')
      .rows.map((r) => r[0])
      .sort(),
    ['Borg', 'English', 'Jabbar', 'Narayan', 'Zelaya'],
  );
  assert.deepStrictEqual(
    run('union')
      .rows.map((r) => r[0])
      .sort(),
    ['123456789', '333445555', '453453453', '666884444', '888665555'],
  );
  assert.strictEqual(run('x3').rows.length, 6);
  assert.deepStrictEqual(
    run('x8')
      .rows.map((r) => r[0])
      .sort(),
    ['987987987', '999887777'],
  );
  assert.deepStrictEqual(
    run('aggregate').rows.find((r) => r[0] === 5),
    [5, 4, 33250],
  );
  assert.strictEqual(run('x10').rows.length, 12);

  // rewriting into basic operators keeps the result
  for (const id of ['join', 'division']) {
    let k = 0;
    const item = CONTENT.examples.find((e) => e.id === id);
    let steps = CONTENT.materialise(item.steps, () => ++k);
    const before = RA.evaluate(company, steps);
    const target = steps.find((x) => x.op === id).id;
    let f = 0;
    const ex = RA.expand(
      steps,
      before,
      target,
      () => ++k,
      () => 'T' + ++f,
    );
    const after = RA.evaluate(company, ex);
    ex.forEach((st) =>
      assert(after.get(st.id).ok, id + ' expand ' + st.name + JSON.stringify(after.get(st.id).errors)),
    );
    assert(RA.compare(after.get(target), before.get(target)).same, 'expand ' + id);
    assert(agree(s, ex, after, target).ok);
  }

  // error messages for the mistakes the type checker is meant to catch
  const one = (op, ins, args) => {
    const steps = [{ id: 1, name: 'A', op, in: ins, args: args || {} }];
    return RA.evaluate(company, steps).get(1);
  };
  const bad = [
    one('union', ['rel:EMPLOYEE', 'rel:DEPARTMENT']),
    one('select', ['rel:EMPLOYEE'], { cond: 'Dno = "5"' }),
    one('select', ['rel:EMPLOYEE'], { cond: 'Salry > 3' }),
    one('division', ['rel:WORKS_ON', 'rel:PROJECT']),
    one('join', ['rel:EMPLOYEE', 'rel:EMPLOYEE'], { cond: 'Ssn = Super_ssn' }),
    one('select', ['rel:EMPLOYEE'], { cond: 'Salary > 30,000' }),
    one('select', ['rel:EMPLOYEE'], { cond: 'Super_ssn = NULL' }),
    one('project', ['rel:EMPLOYEE'], { attrs: [] }),
    one('agg', ['rel:EMPLOYEE'], { group: [], fns: [{ fn: 'SUM', attr: 'Lname' }] }),
  ];
  bad.forEach((r, i) => {
    assert(!r.ok && r.errors[0].msg, 'bad ' + i);
  });
  console.log(
    'error messages:\n' +
      bad
        .map((r) => '  - ' + r.errors[0].msg + (r.errors[0].hint ? '  [' + r.errors[0].hint + ']' : ''))
        .join('\n'),
  );
  console.log('fixed checks passed:', n, 'steps agree with SQLite', SQL.Database.prototype ? '' : '');

  // ---- random queries on random small databases, NULLs included ----
  let seed = Number(process.argv[2] || 20261118);
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const val = (t) =>
    rnd() < 0.15 ? null : t === 'Number' ? pick([0, 1, 2, 3, 2.5]) : pick(['a', 'b', 'c', 'B']);
  function randomDb() {
    const defs = {
      R: [
        ['a', 'Number'],
        ['b', 'String'],
        ['c', 'Number'],
      ],
      S: [
        ['b', 'String'],
        ['d', 'Number'],
      ],
      T: [
        ['a', 'Number'],
        ['b', 'String'],
        ['c', 'Number'],
      ],
      U: [['c', 'Number']],
      V: [
        ['b', 'String'],
        ['c', 'Number'],
      ],
    };
    let schema = '<database name="rand">',
      data = '<data>';
    for (const [name, attrs] of Object.entries(defs)) {
      schema +=
        '<relation name="' +
        name +
        '">' +
        attrs.map((a) => '<attribute name="' + a[0] + '" type="' + a[1] + '"/>').join('') +
        '</relation>';
      data += '<relation name="' + name + '">';
      const rows = Math.floor(rnd() * 7);
      for (let i = 0; i < rows; i++)
        data +=
          '<tuple>' +
          attrs
            .map((a) => {
              const v = val(a[1]);
              return v === null
                ? '<value attribute="' + a[0] + '" null="true"/>'
                : '<value attribute="' + a[0] + '">' + v + '</value>';
            })
            .join('') +
          '</tuple>';
      data += '</relation>';
    }
    return RA.loadDatabase(schema + '</database>', data + '</data>', DOMParser);
  }
  function randCond(cols, depth) {
    const lab = (i) => RA.shortLabel(cols, i);
    if (depth > 0 && rnd() < 0.35)
      return (
        '(' + randCond(cols, depth - 1) + ' ' + pick(['AND', 'OR']) + ' ' + randCond(cols, depth - 1) + ')'
      );
    if (depth > 0 && rnd() < 0.12) return 'NOT ' + '(' + randCond(cols, depth - 1) + ')';
    const i = Math.floor(rnd() * cols.length);
    if (rnd() < 0.1) return lab(i) + ' IS ' + (rnd() < 0.5 ? 'NOT ' : '') + 'NULL';
    const op = pick(['=', '<>', '<', '<=', '>', '>=', '=', '=']);
    const sameType = cols.map((c, j) => j).filter((j) => j !== i && cols[j].type === cols[i].type);
    if (sameType.length && rnd() < 0.5) return lab(i) + ' ' + op + ' ' + lab(pick(sameType));
    return (
      lab(i) +
      ' ' +
      op +
      ' ' +
      (cols[i].type === 'Number' ? pick([0, 1, 2, 2.5, 3]) : "'" + pick(['a', 'b', 'c']) + "'")
    );
  }
  let tried = 0,
    valid = 0,
    compared = 0,
    rejected = {};
  const validBy = {};
  const ops = Object.keys(RA.OPS);
  for (let round = 0; round < 1500; round++) {
    const db = randomDb(),
      sdb = sqlite(SQL, db);
    const steps = [];
    let id = 0,
      res = RA.evaluate(db, steps);
    for (let k = 0; k < 6; k++) {
      const okSteps = steps.filter((st) => res.get(st.id).ok && res.get(st.id).rows.length <= 400);
      const refs = db.order
        .map((nm) => 'rel:' + nm)
        .concat(
          okSteps.map((st) => 'step:' + st.id),
          okSteps.map((st) => 'step:' + st.id),
        );
      const colsOf = (ref) =>
        ref.startsWith('rel:') ? db.rel[ref.slice(4).toLowerCase()].cols : res.get(Number(ref.slice(5))).cols;
      const op = pick(ops),
        A = pick(refs),
        B = pick(refs),
        ca = colsOf(A),
        cb = colsOf(B),
        both = ca.concat(cb);
      const some = (cols) =>
        cols
          .map((c, i) => i)
          .filter(() => rnd() < 0.5)
          .map((i) => RA.shortLabel(cols, i));
      let args = {};
      if (op === 'select') args = { cond: randCond(ca, 2) };
      else if (op === 'project') args = { attrs: some(ca) };
      else if (op === 'rename')
        args = {
          rel: rnd() < 0.5 ? 'Q' + k : '',
          attrs: ca
            .map((c, i) => i)
            .filter(() => rnd() < 0.3)
            .map((i) => ({ from: RA.shortLabel(ca, i), to: pick(['a', 'b', 'c', 'd', 'x', 'y']) })),
        };
      else if (['join', 'ljoin', 'rjoin', 'fjoin'].includes(op)) {
        try {
          args = { cond: randCond(both, 1) };
        } catch (e) {
          args = { cond: 'a = a' };
        }
      } else if (op === 'agg')
        args = {
          group: some(ca).slice(0, 2),
          fns: [
            {
              fn: pick(Object.keys(RA.FNS)),
              attr: RA.shortLabel(ca, Math.floor(rnd() * ca.length)),
              as: 'f1',
            },
          ].concat(
            rnd() < 0.4
              ? [
                  {
                    fn: pick(Object.keys(RA.FNS)),
                    attr: RA.shortLabel(ca, Math.floor(rnd() * ca.length)),
                    as: 'f2',
                  },
                ]
              : [],
          ),
        };
      const st = { id: ++id, name: 'N' + id, op, in: RA.OPS[op].arity === 2 ? [A, B] : [A], args };
      steps.push(st);
      tried++;
      res = RA.evaluate(db, steps);
      const r = res.get(st.id);
      if (!r.ok) {
        rejected[op] = (rejected[op] || 0) + 1;
        steps.pop();
        continue;
      }
      valid++;
      validBy[op] = (validBy[op] || 0) + 1;
      const c = agree(sdb, steps, res, st.id);
      if (!c.ok) {
        console.log(
          'DISAGREE seed',
          process.argv[2] || 20261118,
          'round',
          round,
          '\n' + c.sql + '\nengine:',
          c.a.join(' '),
          '\nsqlite:',
          c.b.join(' '),
        );
        console.log(RA.ddl(db));
        process.exit(1);
      }
      compared++;
    }
    sdb.close();
  }
  console.log('random: tried', tried, 'valid', valid, 'compared with SQLite', compared, 'all agree');
  console.log('rejected by the type checker, by op:', JSON.stringify(rejected));
  console.log('VALIDBY ' + JSON.stringify(validBy));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
