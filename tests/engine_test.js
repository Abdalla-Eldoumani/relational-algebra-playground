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
// attrs is { R: [['a', 'Number'], ...] } and rows is { R: [[1], ...] }
function makeDb(attrs, rows) {
  const each = (f) => Object.keys(attrs).map((r) => `<relation name="${r}">${f(r).join('')}</relation>`);
  const schema = each((r) => attrs[r].map(([a, type]) => `<attribute name="${a}" type="${type}"/>`));
  const value = (v, [a]) =>
    v === null ? `<value attribute="${a}" null="true"/>` : `<value attribute="${a}">${v}</value>`;
  const data = each((r) =>
    (rows[r] || []).map((row) => `<tuple>${row.map((v, i) => value(v, attrs[r][i])).join('')}</tuple>`),
  );
  return RA.loadDatabase(
    `<database name="T">${schema.join('')}</database>`,
    `<data>${data.join('')}</data>`,
    DOMParser,
  );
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
  const company = load(DBS.list.company),
    companyTwo = load(DBS.companyTwo),
    forestry = load(DBS.list.forestry);
  assert.deepStrictEqual(company.problems, [], 'COMPANY loads clean');
  assert.deepStrictEqual(forestry.problems, [], 'Forestry loads clean: ' + forestry.problems.join('; '));
  assert.strictEqual(company.rel.employee.rows.length, 8);

  // Runs a query written the way the worked examples are, and checks every step of it against SQLite.
  let checked = 0;
  function check(db, list, label) {
    let id = 0;
    const steps = CONTENT.materialise(list, () => ++id),
      res = RA.evaluate(db, steps),
      sdb = sqlite(SQL, db);
    for (const st of steps) {
      const r = res.get(st.id);
      assert(r.ok, `${label}/${st.name}: ${JSON.stringify(r.errors)}`);
      const c = agree(sdb, steps, res, st.id);
      assert(
        c.ok,
        `${label}/${st.name} disagrees with SQLite\n${c.sql}\n${c.a.join('\n')}\n--\n${c.b.join('\n')}`,
      );
      assert(RA.lineHtml(st, res) && RA.exprHtml(steps, res, st.id) && RA.treeOf(steps, res, st.id));
      checked++;
    }
    sdb.close();
    return { steps, res, last: res.get(id) };
  }
  const items = CONTENT.examples.concat(CONTENT.exercises);
  for (const db of [company, companyTwo]) for (const item of items) check(db, item.steps, item.id);
  console.log(`${checked} steps of the examples and the exercise solutions return what SQLite returns`);

  // known answers from the textbook figures
  const run = (id) => check(company, items.find((e) => e.id === id).steps, id).last;
  const first = (id) =>
    run(id)
      .rows.map((r) => r[0])
      .sort();
  assert.deepStrictEqual(first('division'), ['123456789', '453453453']);
  assert.deepStrictEqual(first('difference'), ['Borg', 'English', 'Jabbar', 'Narayan', 'Zelaya']);
  assert.deepStrictEqual(first('union'), ['123456789', '333445555', '453453453', '666884444', '888665555']);
  assert.strictEqual(run('x3').rows.length, 6);
  assert.deepStrictEqual(first('x8'), ['987987987', '999887777']);
  assert.deepStrictEqual(
    run('aggregate').rows.find((r) => r[0] === 5),
    [5, 4, 33250],
  );
  assert.strictEqual(run('x10').rows.length, 12);

  // rewriting into basic operators keeps the result, also for a join whose condition names the two steps
  const step = (name, op, ins, args) => ({ name, op, in: ins, args: args || {} });
  const byName = [
    step('HOUSTON', 'select', ['PROJECT'], { cond: "Plocation = 'Houston'" }),
    step('DEPTS', 'project', ['DEPARTMENT'], { attrs: ['Dname', 'Dnumber'] }),
    step('PAIRS', 'join', ['HOUSTON', 'DEPTS'], { cond: 'HOUSTON.Dnum = DEPTS.Dnumber' }),
  ];
  const stepsOf = (id) => items.find((e) => e.id === id).steps;
  for (const [op, list] of [
    ['join', stepsOf('join')],
    ['join', byName],
    ['division', stepsOf('division')],
  ]) {
    const { steps, res } = check(company, list, 'expand ' + op),
      target = steps.find((x) => x.op === op).id;
    let id = steps.length,
      t = 0;
    const basic = RA.expand(
      steps,
      res,
      target,
      () => ++id,
      () => 'T' + ++t,
    );
    const after = RA.evaluate(company, basic);
    for (const st of basic)
      assert(after.get(st.id).ok, `expand ${op}/${st.name}: ${JSON.stringify(after.get(st.id).errors)}`);
    assert(RA.compare(after.get(target), res.get(target)).same, 'expand ' + op);
    assert(agree(sqlite(SQL, company), basic, after, target).ok);
  }

  // Any SQLite keyword can name a relation, an attribute and a step. https://sqlite.org/lang_keywords.html
  const KEYWORDS =
    'abort action add after all alter always analyze and as asc attach autoincrement before begin between by ' +
    'cascade case cast check collate column commit conflict constraint create cross current current_date ' +
    'current_time current_timestamp database default deferrable deferred delete desc detach distinct do drop ' +
    'each else end escape except exclude exclusive exists explain fail filter first following for foreign from ' +
    'full generated glob group groups having if ignore immediate in index indexed initially inner insert instead ' +
    'intersect into is isnull join key last left like limit match materialized natural no not nothing notnull ' +
    'null nulls of offset on or order others outer over partition plan pragma preceding primary query raise range ' +
    'recursive references regexp reindex release rename replace restrict returning right rollback row rows ' +
    'savepoint select set table temp temporary then ties to transaction trigger unbounded union unique update ' +
    'using vacuum values view virtual when where window with without';
  for (const word of KEYWORDS.split(' ')) {
    check(
      makeDb({ [word]: [[word, 'Number']], R: [['a', 'Number']] }, { [word]: [[1]] }),
      [step('A', 'project', [word], { attrs: [word] }), step('B', 'union', ['A', 'R'])],
      word + ' as a relation',
    );
    check(
      makeDb({ R: [['a', 'Number']] }, { R: [[1]] }),
      [step(word, 'project', ['R'], { attrs: ['a'] }), step('B', 'union', [word, 'R'])],
      word + ' as a step',
    );
  }

  // A name that no condition could use is refused, and one with an accent is not.
  for (const name of ['First name', 'first-name', '2nd_name', 'a.b'])
    assert.throws(
      () => RA.checkNames(makeDb({ R: [[name, 'String']] }, {})),
      /has an attribute called/,
      name,
    );
  const accents = makeDb({ ÉLÈVE: [['Prénom', 'String']] }, { ÉLÈVE: [['Zoé'], ['Ana']] });
  RA.checkNames(accents);
  const zoe = check(accents, [step('A', 'select', ['ÉLÈVE'], { cond: "ÉLÈVE.Prénom = 'Zoé'" })], 'accents');
  assert.strictEqual(zoe.last.rows.length, 1);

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
  bad.forEach((r, i) => assert(!r.ok && r.errors[0].msg, 'bad ' + i));
  // Random queries on random small databases, NULLs included. A query is up to six steps, and the
  // result of every step is compared.
  let seed = Number(process.argv[2] || 20261118);
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const val = (t) =>
    rnd() < 0.15 ? null : t === 'Number' ? pick([0, 1, 2, 3, 2.5]) : pick(['a', 'b', 'c', 'B']);
  const ATTRS = {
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
  function randomDb() {
    const rows = {};
    for (const [name, attrs] of Object.entries(ATTRS))
      rows[name] = Array.from({ length: Math.floor(rnd() * 7) }, () => attrs.map((a) => val(a[1])));
    return makeDb(ATTRS, rows);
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
  // whether op takes a second relation like r, so that few steps are turned away by the type checker
  function takes(op, l, r) {
    if (['union', 'intersect', 'diff'].includes(op))
      return l.length === r.length && l.every((c, i) => c.type === r[i].type);
    if (op === 'division')
      return (
        r.length < l.length &&
        r.every((d) => l.filter((c) => c.name === d.name).length === 1) &&
        r.every((d) => l.some((c) => c.name === d.name && c.type === d.type))
      );
    return true;
  }

  // The tuples a result tuple came from, which the page lights up, have to be enough to make it again,
  // and without them it has to be gone. An aggregate with no grouping returns a tuple even for none.
  const noGroups = (st) => st.op === 'agg' && !st.args.group.length;
  const has = (rows, row) => rows.some((r) => JSON.stringify(r) === JSON.stringify(row));
  function sourcesHold(st, r, i) {
    const [L, R] = r.ins,
      [li, ri] = r.lin[i];
    const again = (left, right) => {
      const rel = { left: { name: 'left', cols: L.cols, rows: left } };
      if (R) rel.right = { name: 'right', cols: R.cols, rows: right };
      const one = { id: 1, name: 'X', op: st.op, in: ['rel:left', 'rel:right'], args: st.args };
      return RA.evaluate({ rel }, [one]).get(1).rows;
    };
    const only = (x, at) => x && x.rows.filter((_, k) => at.includes(k)),
      without = (x, at) => x && x.rows.filter((_, k) => !at.includes(k));
    // a difference is about the whole right side, and a division by fewer tuples keeps more
    const enough = has(again(only(L, li), st.op === 'diff' ? R.rows : only(R, ri)), r.rows[i]);
    const rest = again(without(L, li), st.op === 'division' ? R.rows : without(R, ri));
    return enough && (noGroups(st) || !has(rest, r.rows[i]));
  }

  const ops = Object.keys(RA.OPS),
    QUERIES = 10000;
  let compared = 0,
    traced = 0;
  while (compared < QUERIES) {
    const db = randomDb(),
      sdb = sqlite(SQL, db),
      steps = [];
    let id = 0,
      res = RA.evaluate(db, steps);
    for (let k = 0; k < 6 && compared < QUERIES; k++) {
      const okSteps = steps.filter((st) => res.get(st.id).rows.length <= 400);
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
        ca = colsOf(A),
        B = pick(refs.filter((ref) => takes(op, ca, colsOf(ref))));
      if (!B) continue;
      const both = ca.concat(colsOf(B));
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
      res = RA.evaluate(db, steps);
      const r = res.get(st.id);
      if (!r.ok) {
        steps.pop();
        continue;
      }
      const c = agree(sdb, steps, res, st.id);
      const query = () => `seed ${process.argv[2] || 20261118}, query ${compared}\n${c.sql}\n${RA.ddl(db)}`;
      assert(c.ok, `${query()}\nengine: ${c.a.join(' ')}\nsqlite: ${c.b.join(' ')}`);
      compared++;
      for (let t = 0; t < 3 && r.rows.length; t++) {
        const i = Math.floor(rnd() * r.rows.length);
        assert(
          sourcesHold(st, r, i),
          `${query()}\n${JSON.stringify(r.rows[i])} is said to come from ${JSON.stringify(r.lin[i])}`,
        );
        if (!noGroups(st)) traced++;
      }
    }
    sdb.close();
  }
  const say = (x) => x.toLocaleString('en');
  console.log(`${say(compared)} generated queries return what SQLite returns`);
  console.log(
    `${say(traced)} of their result tuples can be made from the tuples they came from, and not without them`,
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
