/* Relational algebra engine: type checker, evaluator, SQL generator, XML loader.
   No DOM access except an optional DOMParser passed to the XML loader, so the same
   file runs in the page and in Node tests. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RA = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const OPS = {
    select: { sym: 'σ', label: 'Select', arity: 1, fam: 'unary', cond: true },
    project: { sym: 'π', label: 'Project', arity: 1, fam: 'unary' },
    rename: { sym: 'ρ', label: 'Rename', arity: 1, fam: 'unary' },
    union: { sym: '∪', label: 'Union', arity: 2, fam: 'set' },
    intersect: { sym: '∩', label: 'Intersection', arity: 2, fam: 'set' },
    diff: { sym: '−', label: 'Difference', arity: 2, fam: 'set' },
    product: { sym: '×', label: 'Cartesian product', arity: 2, fam: 'set' },
    join: { sym: '⋈', label: 'Join', arity: 2, fam: 'join', cond: true },
    natjoin: { sym: '*', label: 'Natural join', arity: 2, fam: 'join' },
    ljoin: { sym: '⟕', label: 'Left outer join', arity: 2, fam: 'join', cond: true },
    rjoin: { sym: '⟖', label: 'Right outer join', arity: 2, fam: 'join', cond: true },
    fjoin: { sym: '⟗', label: 'Full outer join', arity: 2, fam: 'join', cond: true },
    division: { sym: '÷', label: 'Division', arity: 2, fam: 'join' },
    agg: { sym: 'ℱ', label: 'Aggregate', arity: 1, fam: 'agg' },
  };
  const FNS = { COUNT: 'COUNT', SUM: 'SUM', AVG: 'AVERAGE', MIN: 'MIN', MAX: 'MAX' };
  const MAX_ROWS = 200000;
  const ID_RE = /^[\p{L}_][\p{L}\p{M}\p{N}_#$]*$/u;
  const ID_RULE = 'Use letters, digits and underscores, starting with a letter.';

  const lc = (s) => String(s).toLowerCase();
  const same = (a, b) => lc(a) === lc(b);
  const esc = (s) =>
    String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const key = (row) => JSON.stringify(row);
  // todo marks a step that is not filled in yet, which the page shows without the error colour
  function fail(msg, hint, todo) {
    const e = new Error(msg);
    e.ra = true;
    e.hint = hint || '';
    e.todo = !!todo;
    return e;
  }

  // Conditions: the lexer, then the parser

  function lex(src) {
    const s = src.replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
    const out = [];
    let i = 0;
    const prevIsOperand = () => out.length && ['num', 'str', 'id', ')'].includes(out[out.length - 1].k);
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) {
        i++;
        continue;
      }
      if (c === '(' || c === ')') {
        out.push({ k: c, pos: i });
        i++;
        continue;
      }
      if (c === "'" || c === '"') {
        let j = i + 1,
          v = '';
        for (;;) {
          if (j >= s.length)
            throw fail(
              'The text value that starts at position ' + (i + 1) + ' has no closing quote.',
              'Close it with ' + c + '.',
            );
          if (s[j] === c) {
            if (s[j + 1] === c) {
              v += c;
              j += 2;
              continue;
            }
            break;
          }
          v += s[j++];
        }
        out.push({ k: 'str', v, pos: i });
        i = j + 1;
        continue;
      }
      const num = /^(\d+(\.\d+)?|\.\d+)/.exec(s.slice(i));
      if (num || (c === '-' && /^-(\d|\.\d)/.test(s.slice(i)) && !prevIsOperand())) {
        const m = /^-?(\d+(\.\d+)?|\.\d+)/.exec(s.slice(i));
        if (s[i + m[0].length] === ',' && /\d{3}/.test(s.slice(i + m[0].length + 1, i + m[0].length + 4)))
          throw fail('Write numbers without a thousands comma.', 'Write 30000 instead of 30,000.');
        out.push({ k: 'num', v: Number(m[0]), pos: i });
        i += m[0].length;
        continue;
      }
      const op = /^(<=|>=|<>|!=|==|=|<|>|≤|≥|≠)/.exec(s.slice(i));
      if (op) {
        const map = { '==': '=', '!=': '<>', '≠': '<>', '≤': '<=', '≥': '>=' };
        out.push({ k: 'op', v: map[op[0]] || op[0], pos: i });
        i += op[0].length;
        continue;
      }
      if (c === '∧') {
        out.push({ k: 'AND', pos: i });
        i++;
        continue;
      }
      if (c === '∨') {
        out.push({ k: 'OR', pos: i });
        i++;
        continue;
      }
      if (c === '¬') {
        out.push({ k: 'NOT', pos: i });
        i++;
        continue;
      }
      const w = /^[\p{L}_][\p{L}\p{M}\p{N}_#$]*(\.[\p{L}_][\p{L}\p{M}\p{N}_#$]*)?/u.exec(s.slice(i));
      if (w) {
        const up = w[0].toUpperCase();
        if (['AND', 'OR', 'NOT', 'IS', 'NULL'].includes(up)) out.push({ k: up, pos: i });
        else out.push({ k: 'id', v: w[0], pos: i });
        i += w[0].length;
        continue;
      }
      throw fail(
        'The character "' + c + '" at position ' + (i + 1) + ' is not part of a condition.',
        'A condition compares attributes and values with =, <>, <, <=, >, >= and joins comparisons with AND, OR, NOT.',
      );
    }
    return out;
  }

  function parseCond(src) {
    if (!src || !src.trim()) throw fail('This operation needs a condition.', 'For example, Dno = 5.', true);
    const t = lex(src);
    let p = 0;
    const peek = () => t[p] || { k: 'end', pos: src.length };
    const take = (k) => {
      if (peek().k !== k) return null;
      return t[p++];
    };
    function operand() {
      const x = peek();
      if (x.k === 'id') {
        p++;
        return { t: 'attr', ref: x.v };
      }
      if (x.k === 'num') {
        p++;
        return { t: 'lit', v: x.v, ty: 'Number' };
      }
      if (x.k === 'str') {
        p++;
        return { t: 'lit', v: x.v, ty: 'String' };
      }
      if (x.k === 'NULL')
        throw fail(
          'NULL cannot be compared with = or <>.',
          'Write attribute IS NULL or attribute IS NOT NULL.',
        );
      throw fail(
        x.k === 'end'
          ? 'The condition stops before it is complete.'
          : 'An attribute or a value was expected at position ' + (x.pos + 1) + '.',
        'A comparison looks like attribute = value.',
      );
    }
    function primary() {
      if (take('(')) {
        const e = or();
        if (!take(')')) throw fail('A closing parenthesis is missing.', '');
        return e;
      }
      const l = operand();
      if (take('IS')) {
        const neg = !!take('NOT');
        if (!take('NULL')) throw fail('After IS, write NULL or NOT NULL.', '');
        return { t: 'isnull', e: l, neg };
      }
      const o = take('op');
      if (!o)
        throw fail(
          'A comparison operator is missing after ' + (l.t === 'attr' ? l.ref : 'the value') + '.',
          'Use one of =, <>, <, <=, >, >=.',
        );
      const r = operand();
      return { t: 'cmp', op: o.v, l, r };
    }
    function not() {
      if (take('NOT')) return { t: 'not', a: not() };
      return primary();
    }
    function and() {
      let a = not();
      while (take('AND')) a = { t: 'and', a, b: not() };
      return a;
    }
    function or() {
      let a = and();
      while (take('OR')) a = { t: 'or', a, b: and() };
      return a;
    }
    const e = or();
    if (peek().k !== 'end')
      throw fail(
        'The condition has extra text starting at position ' + (peek().pos + 1) + '.',
        'Join two comparisons with AND or OR.',
      );
    return e;
  }

  // Attribute resolution

  function colLabel(c) {
    return (c.q ? c.q + '.' : '') + c.name;
  }

  // sides: [{name, from, to}] names the operands so that Operand.Attr resolves as well as Origin.Attr
  function resolve(cols, ref, sides) {
    const parts = ref.split('.');
    let cand = [];
    if (parts.length === 1) {
      cols.forEach((c, i) => {
        if (same(c.name, parts[0])) cand.push(i);
      });
    } else {
      cols.forEach((c, i) => {
        if (same(c.name, parts[1]) && c.q && same(c.q, parts[0])) cand.push(i);
      });
      if (!cand.length && sides)
        for (const s of sides)
          if (s.name && same(s.name, parts[0]))
            for (let i = s.from; i < s.to; i++) if (same(cols[i].name, parts[1])) cand.push(i);
    }
    if (cand.length === 1) return cand[0];
    if (!cand.length)
      throw fail(
        'There is no attribute ' + ref + ' in this input.',
        'The attributes here are ' + cols.map(colLabel).join(', ') + '.',
      );
    const labels = cand.map((i) => colLabel(cols[i]));
    const distinct = new Set(labels.map(lc)).size === labels.length;
    throw fail(
      ref + ' is ambiguous because ' + cand.length + ' attributes have that name.',
      distinct
        ? 'Write it with the relation name, as ' + labels.join(' or ') + '.'
        : 'Both come from ' +
            (cols[cand[0]].q || 'the same relation') +
            '. Rename one side first with ρ, for example ρ S(' +
            (cols[cand[0]].q || 'R') +
            ').',
    );
  }

  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

  function bindCond(ast, cols, sides) {
    function operand(x) {
      if (x.t === 'attr') {
        const i = resolve(cols, x.ref, sides);
        return { t: 'attr', i, ty: cols[i].type };
      }
      return x;
    }
    function go(e) {
      if (e.t === 'and' || e.t === 'or') return { t: e.t, a: go(e.a), b: go(e.b) };
      if (e.t === 'not') return { t: 'not', a: go(e.a) };
      if (e.t === 'isnull') return { t: 'isnull', e: operand(e.e), neg: e.neg };
      const l = operand(e.l),
        r = operand(e.r);
      const say = (x) =>
        x.t === 'attr'
          ? colLabel(cols[x.i]) + ' (' + x.ty + ')'
          : (x.ty === 'String' ? "'" + x.v + "'" : String(x.v)) + ' (' + x.ty + ')';
      let ok = l.ty === r.ty;
      if (!ok && l.ty === 'Date' && r.t === 'lit' && r.ty === 'String') ok = DATE_RE.test(r.v) || 'date';
      if (!ok && r.ty === 'Date' && l.t === 'lit' && l.ty === 'String') ok = DATE_RE.test(l.v) || 'date';
      if (ok === 'date')
        throw fail('Dates are written as year-month-day in quotes.', "For example, Bdate < '1960-01-01'.");
      if (!ok)
        throw fail(
          'The two sides of ' + e.op + ' have different types, ' + say(l) + ' and ' + say(r) + '.',
          l.ty === 'String' || r.ty === 'String'
            ? 'Text values go in quotes and numbers do not.'
            : 'Both sides of a comparison need the same type.',
        );
      return { t: 'cmp', op: e.op, l, r };
    }
    return go(ast);
  }

  function cmp(op, a, b) {
    if (a === null || b === null) return null;
    switch (op) {
      case '=':
        return a === b;
      case '<>':
        return a !== b;
      case '<':
        return a < b;
      case '<=':
        return a <= b;
      case '>':
        return a > b;
      default:
        return a >= b;
    }
  }
  // three-valued logic: true, false, null (unknown), the same rules SQL uses
  function evalCond(e, row) {
    switch (e.t) {
      case 'and': {
        const a = evalCond(e.a, row);
        if (a === false) return false;
        const b = evalCond(e.b, row);
        if (b === false) return false;
        return a === null || b === null ? null : true;
      }
      case 'or': {
        const a = evalCond(e.a, row);
        if (a === true) return true;
        const b = evalCond(e.b, row);
        if (b === true) return true;
        return a === null || b === null ? null : false;
      }
      case 'not': {
        const a = evalCond(e.a, row);
        return a === null ? null : !a;
      }
      case 'isnull': {
        const v = e.e.t === 'attr' ? row[e.e.i] : e.e.v;
        return (v === null) !== e.neg;
      }
      default:
        return cmp(e.op, e.l.t === 'attr' ? row[e.l.i] : e.l.v, e.r.t === 'attr' ? row[e.r.i] : e.r.v);
    }
  }

  const SYM = { '<>': '≠', '<=': '≤', '>=': '≥' };
  function condHtml(e, cols, top) {
    const o = (x) =>
      x.t === 'attr' ? esc(shortLabel(cols, x.i)) : x.ty === 'String' ? '‘' + esc(x.v) + '’' : String(x.v);
    switch (e.t) {
      case 'and':
      case 'or': {
        const s = condHtml(e.a, cols) + ' <b class="kw">' + e.t.toUpperCase() + '</b> ' + condHtml(e.b, cols);
        return top ? s : '(' + s + ')';
      }
      case 'not':
        return '<b class="kw">NOT</b> ' + condHtml(e.a, cols);
      case 'isnull':
        return o(e.e) + ' <b class="kw">IS ' + (e.neg ? 'NOT ' : '') + 'NULL</b>';
      default:
        return o(e.l) + ' ' + (SYM[e.op] || e.op) + ' ' + o(e.r);
    }
  }
  function condSql(e, nameOf, top) {
    const o = (x) =>
      x.t === 'attr' ? nameOf(x.i) : x.ty === 'String' ? "'" + x.v.replace(/'/g, "''") + "'" : String(x.v);
    switch (e.t) {
      case 'and':
      case 'or': {
        const s = condSql(e.a, nameOf) + ' ' + e.t.toUpperCase() + ' ' + condSql(e.b, nameOf);
        return top ? s : '(' + s + ')';
      }
      case 'not':
        return 'NOT (' + condSql(e.a, nameOf, true) + ')';
      case 'isnull':
        return o(e.e) + ' IS ' + (e.neg ? 'NOT ' : '') + 'NULL';
      default:
        return o(e.l) + ' ' + e.op + ' ' + o(e.r);
    }
  }

  // an attribute is shown with its relation name only when the bare name would be ambiguous
  function shortLabel(cols, i) {
    const n = cols.filter((c) => same(c.name, cols[i].name)).length;
    return n > 1 && cols[i].q ? cols[i].q + '.' + cols[i].name : cols[i].name;
  }

  // SQL names

  const RESERVED = new Set(
    (
      'add all alter and as asc autoincrement between by case cast check collate column commit constraint create cross current_date ' +
      'current_time current_timestamp default deferrable delete desc distinct drop else end escape except exists foreign from full ' +
      'group having if in index inner insert intersect into is isnull join key left like limit natural not nothing notnull null on or ' +
      'order outer primary raise recursive references returning right select set table then to transaction union unique update using ' +
      'values when where with'
    ).split(' '),
  );
  function qid(n) {
    return /^[A-Za-z_][A-Za-z0-9_]*$/.test(n) && !RESERVED.has(lc(n)) ? n : '"' + n.replace(/"/g, '""') + '"';
  }

  function sqlNames(cols) {
    const cnt = {};
    cols.forEach((c) => {
      cnt[lc(c.name)] = (cnt[lc(c.name)] || 0) + 1;
    });
    const used = new Set();
    return cols.map((c) => {
      let n = cnt[lc(c.name)] > 1 && c.q ? c.q + '_' + c.name : c.name;
      const base = n;
      let i = 2;
      while (used.has(lc(n))) n = base + '_' + i++;
      used.add(lc(n));
      return n;
    });
  }

  // Type checking one step

  function typesLine(cols) {
    return cols.length + ' (' + cols.map((c) => c.name + ': ' + c.type).join(', ') + ')';
  }

  // ins: [{name, cols, rows}] ; returns a plan {cols, ...} or throws
  function check(step, ins) {
    const op = step.op,
      a = step.args || {};
    const L = ins[0],
      R = ins[1];
    const sides1 = [{ name: L.name, from: 0, to: L.cols.length }];
    switch (op) {
      case 'select': {
        const cond = bindCond(parseCond(a.cond), L.cols, sides1);
        return { cols: L.cols, cond };
      }
      case 'project': {
        if (!a.attrs || !a.attrs.length)
          throw fail(
            'Choose at least one attribute to keep.',
            'Click the attributes you want in the result.',
            true,
          );
        const idx = a.attrs.map((r) => resolve(L.cols, r, sides1));
        if (new Set(idx).size !== idx.length)
          throw fail('An attribute is listed twice.', 'List each attribute once.');
        return { cols: idx.map((i) => L.cols[i]), idx };
      }
      case 'rename': {
        const rel = (a.rel || '').trim();
        if (rel && !ID_RE.test(rel)) throw fail('"' + rel + '" cannot be used as a relation name.', ID_RULE);
        const cols = L.cols.map((c) => ({ name: c.name, q: rel || c.q, type: c.type }));
        const changed = [];
        for (const m of a.attrs || []) {
          const to = (m.to || '').trim();
          if (!m.from || !to) continue;
          if (!ID_RE.test(to)) throw fail('"' + to + '" cannot be used as an attribute name.', ID_RULE);
          const i = resolve(L.cols, m.from, sides1);
          cols[i].name = to;
          changed.push(i);
        }
        if (!rel && !changed.length)
          throw fail(
            'Nothing is renamed yet.',
            'Give the relation a new name, or give one or more attributes a new name.',
          );
        for (let i = 0; i < cols.length; i++)
          for (let j = i + 1; j < cols.length; j++)
            if (same(cols[i].name, cols[j].name) && same(cols[i].q || '', cols[j].q || ''))
              throw fail(
                'After this rename two attributes would both be called ' + colLabel(cols[i]) + '.',
                'Give each attribute its own name.',
              );
        return { cols, rel, changed };
      }
      case 'union':
      case 'intersect':
      case 'diff': {
        const sym = OPS[op].sym;
        if (L.cols.length !== R.cols.length)
          throw fail(
            sym +
              ' needs two relations with the same number of attributes. ' +
              L.name +
              ' has ' +
              L.cols.length +
              ' and ' +
              R.name +
              ' has ' +
              R.cols.length +
              '.',
            'Project both sides onto the same attributes first.',
          );
        for (let i = 0; i < L.cols.length; i++)
          if (L.cols[i].type !== R.cols[i].type)
            throw fail(
              sym +
                ' needs matching types in each position. Attribute ' +
                (i + 1) +
                ' is ' +
                L.cols[i].name +
                ' (' +
                L.cols[i].type +
                ') on the left and ' +
                R.cols[i].name +
                ' (' +
                R.cols[i].type +
                ') on the right.',
              'Type compatible means the same number of attributes, with the same domains, in the same order.',
            );
        const notes = [];
        if (L.cols.some((c, i) => !same(c.name, R.cols[i].name)))
          notes.push('The attribute names differ, so the result takes its names from the first relation.');
        return { cols: L.cols, notes };
      }
      case 'product':
      case 'join':
      case 'ljoin':
      case 'rjoin':
      case 'fjoin': {
        const cols = L.cols.concat(R.cols);
        const sides = [
          { name: L.name, from: 0, to: L.cols.length },
          { name: R.name, from: L.cols.length, to: cols.length },
        ];
        const size = L.rows.length * R.rows.length;
        if (size > MAX_ROWS)
          throw fail(
            'This would compare ' +
              L.rows.length +
              ' × ' +
              R.rows.length +
              ' = ' +
              size.toLocaleString('en') +
              ' pairs of tuples, more than this page handles.',
            'Select or project the inputs first to make them smaller.',
          );
        const notes = [];
        const clash = L.cols.find((c) =>
          R.cols.some((d) => same(c.name, d.name) && same(c.q || '', d.q || '')),
        );
        if (clash)
          notes.push(
            'Both sides have an attribute called ' +
              colLabel(clash) +
              ', so it cannot be referred to afterwards. Rename one side first with ρ.',
          );
        if (op === 'product') return { cols, sides, notes };
        const cond = bindCond(parseCond(a.cond), cols, sides);
        return { cols, sides, cond, notes };
      }
      case 'natjoin': {
        const pairs = [];
        L.cols.forEach((c, i) => {
          const js = R.cols.map((d, j) => (same(c.name, d.name) ? j : -1)).filter((j) => j >= 0);
          if (!js.length) return;
          if (js.length > 1 || L.cols.filter((x) => same(x.name, c.name)).length > 1)
            throw fail(
              'Natural join matches attributes by name, and ' +
                c.name +
                ' appears more than once on one side.',
              'Rename or project so each shared name appears once per side.',
            );
          if (c.type !== R.cols[js[0]].type)
            throw fail(
              'Both sides have ' +
                c.name +
                ', but with different types (' +
                c.type +
                ' and ' +
                R.cols[js[0]].type +
                ').',
              'Rename one of them if they are not meant to be matched.',
            );
          pairs.push([i, js[0]]);
        });
        const drop = new Set(pairs.map((p) => p[1]));
        const keepR = R.cols.map((_, j) => j).filter((j) => !drop.has(j));
        const cols = L.cols.concat(keepR.map((j) => R.cols[j]));
        const size = L.rows.length * R.rows.length;
        if (size > MAX_ROWS)
          throw fail(
            'This would compare ' +
              size.toLocaleString('en') +
              ' pairs of tuples, more than this page handles.',
            'Make the inputs smaller first.',
          );
        const notes = pairs.length
          ? []
          : [
              'The two relations share no attribute name, so the natural join is the same as a Cartesian product. Rename an attribute so the names match.',
            ];
        return { cols, pairs, keepR, notes };
      }
      case 'division': {
        const map = R.cols.map((d) => {
          const is = L.cols.map((c, i) => (same(c.name, d.name) ? i : -1)).filter((i) => i >= 0);
          if (R.cols.filter((x) => same(x.name, d.name)).length > 1)
            throw fail(
              'The divisor has two attributes called ' + d.name + '.',
              'Project or rename so each name appears once.',
            );
          if (!is.length)
            throw fail(
              'R ÷ S needs every attribute of S to be an attribute of R. ' +
                d.name +
                ' is in ' +
                R.name +
                ' but not in ' +
                L.name +
                '.',
              'Project ' +
                R.name +
                ' onto the attributes it shares with ' +
                L.name +
                ', or rename so the names match.',
            );
          if (is.length > 1)
            throw fail(d.name + ' appears more than once in ' + L.name + '.', 'Project or rename first.');
          if (L.cols[is[0]].type !== d.type)
            throw fail(d.name + ' has different types in the two relations.', '');
          return is[0];
        });
        const xs = new Set(map);
        const ys = L.cols.map((_, i) => i).filter((i) => !xs.has(i));
        if (!ys.length)
          throw fail(
            'Every attribute of ' +
              L.name +
              ' is also in ' +
              R.name +
              ', so nothing would be left in the result.',
            'The result of R ÷ S has the attributes of R that are not in S.',
          );
        return { cols: ys.map((i) => L.cols[i]), ys, xs: map };
      }
      case 'agg': {
        const group = (a.group || []).map((r) => resolve(L.cols, r, sides1));
        if (new Set(group).size !== group.length) throw fail('A grouping attribute is listed twice.', '');
        const fns = (a.fns || []).filter((f) => f.fn && f.attr);
        if (!fns.length)
          throw fail('Add at least one function, for example COUNT of an attribute.', '', true);
        const cols = group.map((i) => L.cols[i]);
        const plan = fns.map((f) => {
          const i = resolve(L.cols, f.attr, sides1),
            ty = L.cols[i].type;
          if ((f.fn === 'SUM' || f.fn === 'AVG') && ty !== 'Number')
            throw fail(
              FNS[f.fn] + ' needs a Number attribute, and ' + L.cols[i].name + ' is ' + ty + '.',
              'COUNT, MIN and MAX work on any type.',
            );
          const as = (f.as || '').trim() || f.fn + '_' + L.cols[i].name;
          if (!ID_RE.test(as)) throw fail('"' + as + '" cannot be used as an attribute name.', '');
          cols.push({ name: as, q: null, type: f.fn === 'MIN' || f.fn === 'MAX' ? ty : 'Number' });
          return { fn: f.fn, i, as };
        });
        for (let i = 0; i < cols.length; i++)
          for (let j = i + 1; j < cols.length; j++)
            if (same(cols[i].name, cols[j].name) && !cols[j].q)
              throw fail(
                'Two result attributes would both be called ' + cols[j].name + '.',
                'Give one of the functions a different result name.',
              );
        return { cols, group, fns: plan };
      }
    }
    throw fail('Unknown operation ' + op + '.', '');
  }

  // Evaluation. Beside the rows, each operation returns lin, where lin[k] holds the row numbers
  // in the left input and in the right input that result row k was made from.

  function run(step, plan, ins) {
    const L = ins[0],
      R = ins[1],
      rows = [],
      lin = [];
    const seen = new Map();
    const emit = (row, li, ri) => {
      const k = key(row),
        at = seen.get(k);
      if (at === undefined) {
        seen.set(k, rows.length);
        rows.push(row);
        lin.push([li === null ? [] : [li], ri === null || ri === undefined ? [] : [ri]]);
      } else {
        if (li !== null && !lin[at][0].includes(li)) lin[at][0].push(li);
        if (ri !== null && ri !== undefined && !lin[at][1].includes(ri)) lin[at][1].push(ri);
      }
    };
    switch (step.op) {
      case 'select':
        L.rows.forEach((r, i) => {
          if (evalCond(plan.cond, r) === true) emit(r, i);
        });
        break;
      case 'project':
        L.rows.forEach((r, i) =>
          emit(
            plan.idx.map((j) => r[j]),
            i,
          ),
        );
        break;
      case 'rename':
        L.rows.forEach((r, i) => emit(r, i));
        break;
      case 'union':
        L.rows.forEach((r, i) => emit(r, i));
        R.rows.forEach((r, i) => emit(r, null, i));
        break;
      case 'intersect':
      case 'diff': {
        const rk = new Map();
        R.rows.forEach((r, i) => rk.set(key(r), i));
        L.rows.forEach((r, i) => {
          const j = rk.get(key(r));
          if (step.op === 'intersect' ? j !== undefined : j === undefined) emit(r, i, j);
        });
        break;
      }
      case 'product':
        L.rows.forEach((l, i) => R.rows.forEach((r, j) => emit(l.concat(r), i, j)));
        break;
      case 'join':
      case 'ljoin':
      case 'rjoin':
      case 'fjoin': {
        const hitR = new Set(),
          nl = L.cols.length,
          nr = R.cols.length;
        L.rows.forEach((l, i) => {
          let hit = false;
          R.rows.forEach((r, j) => {
            const row = l.concat(r);
            if (evalCond(plan.cond, row) === true) {
              emit(row, i, j);
              hit = true;
              hitR.add(j);
            }
          });
          if (!hit && (step.op === 'ljoin' || step.op === 'fjoin'))
            emit(l.concat(new Array(nr).fill(null)), i, null);
        });
        if (step.op === 'rjoin' || step.op === 'fjoin')
          R.rows.forEach((r, j) => {
            if (!hitR.has(j)) emit(new Array(nl).fill(null).concat(r), null, j);
          });
        break;
      }
      case 'natjoin':
        L.rows.forEach((l, i) =>
          R.rows.forEach((r, j) => {
            if (plan.pairs.every((p) => cmp('=', l[p[0]], r[p[1]]) === true))
              emit(l.concat(plan.keepR.map((x) => r[x])), i, j);
          }),
        );
        break;
      case 'division': {
        // t is in the result when, for every s in S, some tuple of R equals t on Y and s on X
        const cand = new Map();
        L.rows.forEach((r, i) => {
          const y = plan.ys.map((j) => r[j]),
            k = key(y);
          if (!cand.has(k)) cand.set(k, { y, src: [] });
          cand.get(k).src.push(i);
        });
        for (const { y } of cand.values()) {
          const used = [];
          const all = R.rows.every((s) => {
            const at = L.rows.findIndex(
              (r) =>
                plan.ys.every((j, n) => cmp('=', r[j], y[n]) === true) &&
                plan.xs.every((j, n) => cmp('=', r[j], s[n]) === true),
            );
            if (at >= 0) used.push(at);
            return at >= 0;
          });
          if (all) {
            rows.push(y);
            lin.push([R.rows.length ? used : cand.get(key(y)).src, R.rows.map((_, j) => j)]);
          }
        }
        break;
      }
      case 'agg': {
        const groups = new Map();
        L.rows.forEach((r, i) => {
          const g = plan.group.map((j) => r[j]),
            k = key(g);
          if (!groups.has(k)) groups.set(k, { g, idx: [] });
          groups.get(k).idx.push(i);
        });
        if (!plan.group.length && !groups.size) groups.set('[]', { g: [], idx: [] });
        for (const { g, idx } of groups.values()) {
          const out = g.slice();
          for (const f of plan.fns) {
            const vals = idx.map((i) => L.rows[i][f.i]).filter((v) => v !== null);
            let v;
            if (f.fn === 'COUNT') v = vals.length;
            else if (!vals.length) v = null;
            else if (f.fn === 'SUM') v = vals.reduce((x, y) => x + y, 0);
            else if (f.fn === 'AVG') v = vals.reduce((x, y) => x + y, 0) / vals.length;
            else v = vals.reduce((x, y) => (f.fn === 'MIN' ? (y < x ? y : x) : y > x ? y : x));
            out.push(v);
          }
          rows.push(out);
          lin.push([idx, []]);
        }
        break;
      }
    }
    if (rows.length > MAX_ROWS)
      throw fail(
        'The result has more than ' + MAX_ROWS.toLocaleString('en') + ' tuples.',
        'Make the inputs smaller first.',
      );
    return { rows, lin };
  }

  // SQL for one step

  function stepSql(step, plan, ins, outNames) {
    const L = ins[0],
      R = ins[1];
    const ln = L.sqlNames,
      rn = R && R.sqlNames;
    const lt = qid(L.sqlRef),
      rt = R && qid(R.sqlRef);
    const selfPair = R && L.sqlRef === R.sqlRef;
    const la = selfPair ? 't1' : lt,
      ra = selfPair ? 't2' : rt;
    const from2 = (kw) =>
      lt + (selfPair ? ' AS t1' : '') + '\n  ' + kw + ' ' + rt + (selfPair ? ' AS t2' : '');
    const list = (pairs, starOk) => {
      // pairs: [qualified source column, source bare name, output name]
      if (starOk && pairs.every((p) => p[1] === p[2])) return '*';
      return pairs.map((p) => (p[1] === p[2] ? p[0] : p[0] + ' AS ' + qid(p[2]))).join(', ');
    };
    switch (step.op) {
      case 'select':
        return 'SELECT *\n  FROM ' + lt + '\n  WHERE ' + condSql(plan.cond, (i) => qid(ln[i]), true);
      case 'project':
        return (
          'SELECT DISTINCT ' +
          list(plan.idx.map((i, k) => [qid(ln[i]), ln[i], outNames[k]])) +
          '\n  FROM ' +
          lt
        );
      case 'rename':
        return (
          'SELECT ' +
          list(
            ln.map((n, i) => [qid(n), n, outNames[i]]),
            true,
          ) +
          '\n  FROM ' +
          lt
        );
      case 'union':
      case 'intersect':
      case 'diff': {
        const kw = { union: 'UNION', intersect: 'INTERSECT', diff: 'EXCEPT' }[step.op];
        return 'SELECT * FROM ' + lt + '\n  ' + kw + '\n  SELECT * FROM ' + rt;
      }
      case 'product':
      case 'join':
      case 'ljoin':
      case 'rjoin':
      case 'fjoin': {
        const nl = ln.length;
        const pairs = ln
          .map((n, i) => [la + '.' + qid(n), n, outNames[i]])
          .concat(rn.map((n, j) => [ra + '.' + qid(n), n, outNames[nl + j]]));
        const kw = {
          product: 'CROSS JOIN',
          join: 'JOIN',
          ljoin: 'LEFT JOIN',
          rjoin: 'RIGHT JOIN',
          fjoin: 'FULL JOIN',
        }[step.op];
        // two all-NULL padded rows, one from each side, would be the same tuple twice
        let s =
          'SELECT ' + (step.op === 'fjoin' ? 'DISTINCT ' : '') + list(pairs, true) + '\n  FROM ' + from2(kw);
        if (plan.cond)
          s +=
            '\n    ON ' +
            condSql(plan.cond, (i) => (i < nl ? la + '.' + qid(ln[i]) : ra + '.' + qid(rn[i - nl])), true);
        return s;
      }
      case 'natjoin': {
        const nl = ln.length;
        const pairs = ln
          .map((n, i) => [la + '.' + qid(n), n, outNames[i]])
          .concat(plan.keepR.map((j, k) => [ra + '.' + qid(rn[j]), rn[j], outNames[nl + k]]));
        let s = 'SELECT ' + list(pairs) + '\n  FROM ' + from2(plan.pairs.length ? 'JOIN' : 'CROSS JOIN');
        if (plan.pairs.length)
          s +=
            '\n    ON ' +
            plan.pairs.map((p) => la + '.' + qid(ln[p[0]]) + ' = ' + ra + '.' + qid(rn[p[1]])).join(' AND ');
        return s;
      }
      case 'division': {
        const ys = plan.ys
          .map((i, k) => 'r1.' + qid(ln[i]) + (ln[i] === outNames[k] ? '' : ' AS ' + qid(outNames[k])))
          .join(', ');
        const match = plan.ys
          .map((i) => 'r2.' + qid(ln[i]) + ' = r1.' + qid(ln[i]))
          .concat(plan.xs.map((i, n) => 'r2.' + qid(ln[i]) + ' = s.' + qid(rn[n])))
          .join('\n        AND ');
        return (
          'SELECT DISTINCT ' +
          ys +
          '\n  FROM ' +
          lt +
          ' AS r1\n  WHERE NOT EXISTS (\n    SELECT * FROM ' +
          rt +
          ' AS s\n    WHERE NOT EXISTS (\n      SELECT * FROM ' +
          lt +
          ' AS r2\n      WHERE ' +
          match +
          '))'
        );
      }
      case 'agg': {
        const g = plan.group.map(
          (i, k) => qid(ln[i]) + (ln[i] === outNames[k] ? '' : ' AS ' + qid(outNames[k])),
        );
        const f = plan.fns.map(
          (x, k) => x.fn + '(' + qid(ln[x.i]) + ') AS ' + qid(outNames[plan.group.length + k]),
        );
        return (
          'SELECT ' +
          g.concat(f).join(', ') +
          '\n  FROM ' +
          lt +
          (plan.group.length ? '\n  GROUP BY ' + plan.group.map((i) => qid(ln[i])).join(', ') : '')
        );
      }
    }
  }

  // Notation

  function stepHtml(step, plan, ins, opt, operandHtml) {
    const L = ins[0],
      R = ins[1],
      o = OPS[step.op];
    const a = operandHtml(0),
      b = R ? operandHtml(1) : '';
    const sub = (s) => '<sub>' + s + '</sub>';
    const sym = (s) => '<span class="op op-' + o.fam + '">' + s + '</span>';
    const names = (idx) => idx.map((i) => esc(shortLabel(L.cols, i))).join(', ');
    switch (step.op) {
      case 'select':
        return sym('σ') + sub(condHtml(plan.cond, L.cols, true)) + '(' + a + ')';
      case 'project':
        return sym('π') + sub(names(plan.idx)) + '(' + a + ')';
      case 'rename': {
        let s;
        if (plan.changed.length === L.cols.length)
          s = esc(plan.rel) + '(' + plan.cols.map((c) => esc(c.name)).join(', ') + ')';
        else {
          const parts = plan.changed.map((i) => esc(plan.cols[i].name) + '/' + esc(L.cols[i].name));
          s = [plan.rel ? esc(plan.rel) : ''].concat(parts).filter(Boolean).join(', ');
        }
        return sym('ρ') + sub(s) + '(' + a + ')';
      }
      case 'union':
      case 'intersect':
      case 'diff':
      case 'product':
      case 'division':
        return a + ' ' + sym(o.sym) + ' ' + b;
      case 'natjoin':
        return a + ' ' + sym((opt && opt.natSym) || '*') + ' ' + b;
      case 'join':
      case 'ljoin':
      case 'rjoin':
      case 'fjoin':
        return a + ' ' + sym(o.sym) + sub(condHtml(plan.cond, plan.cols, true)) + ' ' + b;
      case 'agg':
        return (
          (plan.group.length ? sub(names(plan.group)) + ' ' : '') +
          sym('ℱ') +
          sub(plan.fns.map((f) => FNS[f.fn] + ' ' + esc(shortLabel(L.cols, f.i))).join(', ')) +
          '(' +
          a +
          ')'
        );
    }
  }

  // A whole query: ordered, named steps

  function evaluate(db, steps, cache) {
    cache = cache || new Map();
    const out = new Map(),
      fresh = new Map();
    const names = new Set();
    steps.forEach((step, pos) => {
      const res = { id: step.id, name: step.name, op: step.op, ok: false, errors: [], notes: [], ins: [] };
      out.set(step.id, res);
      try {
        if (!ID_RE.test(step.name || ''))
          throw fail(
            'Give this step a name made of letters, digits and underscores.',
            'For example DEP5_EMPS or A.',
          );
        if (db.rel[lc(step.name)])
          throw fail(
            step.name + ' is already the name of a relation in the database.',
            'Pick another name for this step.',
          );
        if (names.has(lc(step.name)))
          throw fail('Another step is already called ' + step.name + '.', 'Each step needs its own name.');
        names.add(lc(step.name));
        const need = OPS[step.op].arity;
        const ins = [];
        for (let k = 0; k < need; k++) {
          const ref = (step.in || [])[k];
          if (!ref)
            throw fail(
              need === 2 && k === 1
                ? 'Choose the second relation for ' + OPS[step.op].sym + '.'
                : 'Choose the relation this step works on.',
              'It can be a relation from the database or the result of an earlier step.',
              true,
            );
          if (ref.startsWith('rel:')) {
            const r = db.rel[lc(ref.slice(4))];
            if (!r) throw fail('The database has no relation called ' + ref.slice(4) + '.', '');
            ins.push({
              ref,
              name: r.name,
              cols: r.cols,
              rows: r.rows,
              sqlNames: r.cols.map((c) => c.name),
              sqlRef: r.name,
              sig: 'rel:' + r.name + '@' + db.version,
              base: true,
            });
          } else {
            const sid = Number(ref.slice(5)),
              at = steps.findIndex((s) => s.id === sid);
            if (at < 0) throw fail('This step uses a step that no longer exists.', 'Choose another input.');
            if (at >= pos)
              throw fail(
                'This step uses ' + steps[at].name + ', which is defined below it.',
                'A step can only use relations and earlier steps.',
              );
            const r = out.get(sid);
            if (!r.ok)
              throw fail(
                steps[at].name + ' cannot run yet, so this step cannot either.',
                'Finish ' + steps[at].name + ' first.',
                true,
              );
            ins.push({
              ref,
              name: r.name,
              cols: r.cols,
              rows: r.rows,
              sqlNames: r.sqlNames,
              sqlRef: r.name,
              sig: r.sig,
              stepId: sid,
            });
          }
        }
        res.ins = ins;
        res.sig = JSON.stringify([step.op, step.args || {}, ins.map((i) => [i.sig, i.name])]);
        let hit = cache.get(res.sig);
        if (!hit) {
          const plan = check(step, ins);
          const r = run(step, plan, ins);
          hit = { plan, rows: r.rows, lin: r.lin };
        }
        fresh.set(res.sig, hit);
        res.plan = hit.plan;
        res.cols = hit.plan.cols;
        res.rows = hit.rows;
        res.lin = hit.lin;
        res.notes = hit.plan.notes || [];
        res.sqlNames = sqlNames(res.cols);
        res.sql = stepSql(step, res.plan, ins, res.sqlNames);
        res.ok = true;
      } catch (e) {
        if (!e.ra) throw e;
        res.errors.push({ msg: e.message, hint: e.hint, todo: e.todo });
      }
    });
    cache.clear();
    fresh.forEach((v, k) => cache.set(k, v));
    return out;
  }

  // steps the target depends on, in order
  function closure(steps, results, targetId) {
    const need = new Set();
    (function visit(id) {
      if (need.has(id)) return;
      need.add(id);
      const r = results.get(id);
      if (!r) return;
      r.ins.forEach((i) => {
        if (i.stepId !== undefined) visit(i.stepId);
      });
    })(targetId);
    return steps.filter((s) => need.has(s.id));
  }

  function sqlFor(steps, results, targetId) {
    const chain = closure(steps, results, targetId);
    if (chain.some((s) => !results.get(s.id).ok)) return null;
    const last = chain[chain.length - 1];
    if (chain.length === 1)
      return {
        text: results.get(last.id).sql + ';',
        parts: [{ id: last.id, text: results.get(last.id).sql + ';' }],
      };
    const parts = chain.map((s, i) => ({
      id: s.id,
      text:
        (i === 0 ? 'WITH ' : '') +
        qid(s.name) +
        ' AS (\n  ' +
        results.get(s.id).sql.replace(/\n/g, '\n  ') +
        '\n)' +
        (i < chain.length - 1 ? ',' : ''),
    }));
    parts.push({ id: last.id, final: true, text: 'SELECT * FROM ' + qid(last.name) + ';' });
    return { text: parts.map((p) => p.text).join('\n'), parts };
  }

  function lineHtml(step, results, opt) {
    const r = results.get(step.id);
    if (!r.ok) return null;
    return stepHtml(step, r.plan, r.ins, opt, (k) => '<span class="rel">' + esc(r.ins[k].name) + '</span>');
  }

  // the whole query as one expression: every step name is replaced by its definition
  function exprHtml(steps, results, targetId, opt) {
    const byId = new Map(steps.map((s) => [s.id, s]));
    function go(id, wrap) {
      const r = results.get(id),
        step = byId.get(id);
      if (!r || !r.ok) return null;
      const binary = OPS[step.op].arity === 2;
      const s = stepHtml(step, r.plan, r.ins, opt, (k) => {
        const i = r.ins[k];
        if (i.stepId === undefined) return '<span class="rel">' + esc(i.name) + '</span>';
        return go(i.stepId, binary);
      });
      return wrap && binary ? '(' + s + ')' : s;
    }
    return go(targetId, false);
  }

  function treeOf(steps, results, targetId, opt) {
    const byId = new Map(steps.map((s) => [s.id, s]));
    function go(id) {
      const r = results.get(id),
        step = byId.get(id);
      if (!r) return null;
      const o = OPS[step.op];
      let sub = '';
      if (r.ok) {
        const full = stepHtml(step, r.plan, r.ins, opt, () => '');
        const m = /<sub>(.*)<\/sub>/.exec(full);
        sub = m ? m[1].replace(/<[^>]+>/g, '') : '';
        sub = sub
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&amp;/g, '&')
          .replace(/&quot;/g, '"');
      }
      return {
        id,
        name: step.name,
        fam: o.fam,
        ok: r.ok,
        n: r.ok ? r.rows.length : null,
        sym: step.op === 'natjoin' ? (opt && opt.natSym) || '*' : o.sym,
        sub,
        kids: (r.ins.length ? r.ins : []).map((i) =>
          i.stepId !== undefined ? go(i.stepId) : { leaf: true, name: i.name, n: i.rows.length },
        ),
      };
    }
    return go(targetId);
  }

  // Rewriting join, intersection and division using only select, project, product and difference.

  function expand(steps, results, id, newId, freshName) {
    const at = steps.findIndex((s) => s.id === id),
      step = steps[at],
      r = results.get(id);
    if (!r || !r.ok) return null;
    const A = step.in[0],
      B = step.in[1];
    const mk = (op, ins, args) => ({ id: newId(), name: freshName(), op, in: ins, args: args || {} });
    let add = [],
      last;
    if (step.op === 'join') {
      const x = mk('product', [A, B]);
      add = [x];
      // a condition can name the two operands, which the product no longer has
      const cond = condSql(r.plan.cond, (i) => shortLabel(r.cols, i), true);
      last = { op: 'select', in: ['step:' + x.id], args: { cond } };
    } else if (step.op === 'intersect') {
      const x = mk('diff', [A, B]);
      add = [x];
      last = { op: 'diff', in: [A, 'step:' + x.id], args: {} };
    } else if (step.op === 'division') {
      const L = r.ins[0],
        R = r.ins[1];
      const ys = r.plan.ys.map((i) => shortLabel(L.cols, i));
      const all = r.plan.ys.concat(r.plan.xs).map((i) => shortLabel(L.cols, i));
      const w = mk('project', [A], { attrs: ys });
      const x = mk('product', ['step:' + w.id, B]);
      const rr = mk('project', [A], { attrs: all });
      const y = mk('diff', ['step:' + x.id, 'step:' + rr.id]);
      const z = mk('project', ['step:' + y.id], { attrs: r.plan.ys.map((i, k) => L.cols[i].name) });
      add = [w, x, rr, y, z];
      last = { op: 'diff', in: ['step:' + w.id, 'step:' + z.id], args: {} };
    } else return null;
    const kept = Object.assign({}, step, last);
    return steps.slice(0, at).concat(add, [kept], steps.slice(at + 1));
  }

  // Comparing two results (exercise checking, SQLite check)

  function norm(v) {
    return typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v;
  }
  function rowKeys(rows, order) {
    return new Set(rows.map((r) => key(order.map((i) => norm(r[i])))));
  }
  // every order that n columns can come in
  function orders(n) {
    if (n === 0) return [[]];
    return orders(n - 1).flatMap((o) =>
      Array.from({ length: n }, (_, i) => [...o.slice(0, i), n - 1, ...o.slice(i)]),
    );
  }

  // got and want are {cols: [{name}], rows}. The attributes can come in any order, and where both
  // sides use the same names those say which is which. With ordered they have to come in want's order.
  function compare(got, want, ordered) {
    const n = want.cols.length;
    if (got.cols.length !== n)
      return {
        same: false,
        why: 'degree',
        msg:
          'Your result has ' +
          got.cols.length +
          ' attribute' +
          (got.cols.length === 1 ? '' : 's') +
          ' and the expected result has ' +
          n +
          ' (' +
          want.cols.map((c) => c.name).join(', ') +
          ').',
      };
    const position = want.cols.map((_, i) => i),
      byName = want.cols.map((c) => got.cols.findIndex((d) => same(c.name, d.name)));
    // two attributes with one name would both be found in the same column
    const named = !byName.includes(-1) && new Set(byName).size === n;
    const w = rowKeys(want.rows, position);
    const gap = (order) => {
      const g = rowKeys(got.rows, order);
      return {
        extra: [...g].filter((k) => !w.has(k)).length,
        missing: [...w].filter((k) => !g.has(k)).length,
      };
    };
    const { extra, missing } = gap(named && !ordered ? byName : position);
    if (!extra && !missing) return { same: true };
    const fits = (order) => {
      const d = gap(order);
      return !d.extra && !d.missing;
    };
    // shortcut: other orders are tried up to 4 attributes; match columns by value if a question has more
    if (n <= 4 && got.rows.length === want.rows.length && orders(n).some(fits)) {
      if (!ordered) return { same: true };
      return {
        same: false,
        why: 'order',
        msg: 'These are the right tuples, but the question asks for the attributes in another order.',
      };
    }
    const bits = [];
    if (missing) bits.push(missing + ' expected tuple' + (missing === 1 ? ' is' : 's are') + ' missing');
    if (extra) bits.push(extra + ' tuple' + (extra === 1 ? '' : 's') + ' should not be there');
    return {
      same: false,
      why: 'rows',
      extra,
      missing,
      msg:
        'Your result has ' +
        got.rows.length +
        ' tuple' +
        (got.rows.length === 1 ? '' : 's') +
        ', and ' +
        bits.join(' and ') +
        '.',
    };
  }

  // An answer has to return what the stored solution returns on every database in dbs. One is not
  // enough: in COMPANY the managers and the supervisors are the same three people, so a query about
  // the wrong ones still gives the right names.
  function checkAnswer(dbs, steps, id, solution, ordered) {
    const last = solution[solution.length - 1].id;
    for (const db of dbs) {
      const got = evaluate(db, steps).get(id);
      const c = got.ok ? compare(got, evaluate(db, solution).get(last), ordered) : { same: false };
      if (c.same) continue;
      if (db === dbs[0]) return c;
      return {
        same: false,
        why: 'lucky',
        msg: 'You get the right tuples here, but the same query goes wrong on another set of company data. Check what each step really asks for.',
      };
    }
    return { same: true };
  }

  // Database: BRACE schema XML plus a data file

  function kids(node, tag) {
    const out = [];
    for (let n = node.firstChild; n; n = n.nextSibling)
      if (n.nodeType === 1 && (!tag || lc(n.nodeName) === tag)) out.push(n);
    return out;
  }

  function parseXml(text, DP) {
    const doc = new DP().parseFromString(text, 'text/xml');
    const bad = doc.getElementsByTagName('parsererror');
    if (!doc.documentElement || (bad && bad.length))
      throw fail(
        'The file is not well-formed XML.',
        'Check that every tag is closed and every attribute value is in quotes.',
      );
    return doc.documentElement;
  }

  function readValue(text, type, where) {
    if (type === 'Number') {
      const n = Number(text.trim());
      if (text.trim() === '' || Number.isNaN(n))
        throw fail(where + ' has "' + text + '", which is not a number.', '');
      return n;
    }
    if (type === 'Date') {
      if (!DATE_RE.test(text.trim()))
        throw fail(
          where + ' has "' + text + '", which is not a date.',
          'Dates are written year-month-day, for example 1965-01-09.',
        );
      return text.trim();
    }
    return text;
  }

  // schemaText: BRACE <database> file. dataText: optional <data> file. Tuples may also sit inside the schema's <relation> elements.
  function loadDatabase(schemaText, dataText, DP) {
    const root = parseXml(schemaText, DP);
    if (lc(root.nodeName) !== 'database')
      throw fail('The schema file must start with a <database> element.', 'This is the format BRACE uses.');
    const db = {
      name: root.getAttribute('name') || 'Database',
      order: [],
      rel: {},
      problems: [],
      version: Date.now() + Math.random(),
    };
    const tupleNodes = {};
    for (const rn of kids(root, 'relation')) {
      const name = rn.getAttribute('name');
      if (!name) throw fail('A <relation> has no name.', '');
      if (db.rel[lc(name)]) throw fail('The schema defines ' + name + ' twice.', '');
      const attrs = kids(rn, 'attribute').map((an) => {
        const t = an.getAttribute('type') || 'String';
        const type = { string: 'String', number: 'Number', date: 'Date' }[lc(t)];
        if (!type)
          throw fail(
            name + '.' + an.getAttribute('name') + ' has type "' + t + '".',
            'The types are String, Number and Date.',
          );
        return {
          name: an.getAttribute('name'),
          type,
          pk: an.hasAttribute('pk'),
          fk: an.getAttribute('fk') || null,
          desc: an.getAttribute('desc') || '',
        };
      });
      if (!attrs.length) throw fail('Relation ' + name + ' has no attributes.', '');
      if (new Set(attrs.map((a) => lc(a.name))).size !== attrs.length)
        throw fail('Relation ' + name + ' has two attributes with the same name.', '');
      db.order.push(name);
      db.rel[lc(name)] = {
        name,
        attrs,
        cols: attrs.map((a) => ({ name: a.name, q: name, type: a.type })),
        rows: [],
      };
      tupleNodes[lc(name)] = kids(rn, 'tuple');
    }
    if (!db.order.length) throw fail('The schema has no relations.', '');
    if (dataText && dataText.trim()) {
      const d = parseXml(dataText, DP);
      if (lc(d.nodeName) !== 'data') throw fail('The data file must start with a <data> element.', '');
      for (const rn of kids(d, 'relation')) {
        const name = rn.getAttribute('name') || '';
        if (!db.rel[lc(name)])
          throw fail('The data file has tuples for ' + name + ', which is not in the schema.', '');
        tupleNodes[lc(name)] = tupleNodes[lc(name)].concat(kids(rn, 'tuple'));
      }
    }
    for (const name of db.order) {
      const r = db.rel[lc(name)],
        seen = new Set();
      tupleNodes[lc(name)].forEach((tn, n) => {
        const row = new Array(r.attrs.length).fill(null);
        for (const vn of kids(tn, 'value')) {
          const an = vn.getAttribute('attribute') || '';
          const i = r.attrs.findIndex((a) => same(a.name, an));
          if (i < 0)
            throw fail(
              'Tuple ' +
                (n + 1) +
                ' of ' +
                name +
                ' names an attribute ' +
                an +
                ', which the relation does not have.',
              '',
            );
          if (vn.getAttribute('null') === 'true') continue;
          row[i] = readValue(
            vn.textContent,
            r.attrs[i].type,
            name + '.' + r.attrs[i].name + ', tuple ' + (n + 1),
          );
        }
        const k = key(row);
        if (seen.has(k)) {
          db.problems.push(
            'Tuple ' +
              (n + 1) +
              ' of ' +
              name +
              ' repeats an earlier tuple and was left out, because a relation is a set.',
          );
          return;
        }
        seen.add(k);
        r.rows.push(row);
      });
    }
    // keys
    for (const name of db.order) {
      const r = db.rel[lc(name)],
        pk = r.attrs.map((a, i) => (a.pk ? i : -1)).filter((i) => i >= 0);
      if (pk.length) {
        const seen = new Set();
        r.rows.forEach((row, n) => {
          if (pk.some((i) => row[i] === null))
            db.problems.push('Tuple ' + (n + 1) + ' of ' + name + ' has NULL in its primary key.');
          const k = key(pk.map((i) => row[i]));
          if (seen.has(k))
            db.problems.push(
              'Two tuples of ' + name + ' share the primary key ' + pk.map((i) => row[i]).join(', ') + '.',
            );
          seen.add(k);
        });
      }
      r.attrs.forEach((a, i) => {
        if (!a.fk) return;
        const [tn, ta] = a.fk.split('.'),
          t = db.rel[lc(tn || '')];
        const j = t ? t.attrs.findIndex((x) => same(x.name, ta || '')) : -1;
        if (j < 0) {
          db.problems.push(name + '.' + a.name + ' references ' + a.fk + ', which is not in the schema.');
          return;
        }
        a.fkRel = t.name;
        a.fkAttr = t.attrs[j].name;
        if (!t.rows.length) return;
        const have = new Set(t.rows.map((row) => key([row[j]])));
        r.rows.forEach((row, n) => {
          if (row[i] !== null && !have.has(key([row[i]])))
            db.problems.push(
              'Tuple ' +
                (n + 1) +
                ' of ' +
                name +
                ' has ' +
                a.name +
                ' = ' +
                row[i] +
                ', which matches no ' +
                a.fk +
                '.',
            );
        });
      });
    }
    return db;
  }

  // Refuses names that no condition could be written with.
  function checkNames(db) {
    for (const name of db.order) {
      if (!ID_RE.test(name)) throw fail('The schema has a relation called "' + name + '".', ID_RULE);
      for (const a of db.rel[lc(name)].attrs)
        if (!ID_RE.test(a.name || ''))
          throw fail(name + ' has an attribute called "' + a.name + '".', ID_RULE);
    }
  }

  function sqlLit(v) {
    return v === null
      ? 'NULL'
      : typeof v === 'number'
        ? String(v)
        : "'" + String(v).replace(/'/g, "''") + "'";
  }
  function ddl(db) {
    const out = [];
    for (const name of db.order) {
      const r = db.rel[lc(name)],
        pk = r.attrs.filter((a) => a.pk).map((a) => qid(a.name));
      out.push(
        'CREATE TABLE ' +
          qid(name) +
          ' (\n' +
          r.attrs
            .map((a) => '  ' + qid(a.name) + ' ' + (a.type === 'Number' ? 'NUMERIC' : 'TEXT'))
            .join(',\n') +
          (pk.length ? ',\n  PRIMARY KEY (' + pk.join(', ') + ')' : '') +
          '\n);',
      );
      if (r.rows.length)
        out.push(
          'INSERT INTO ' +
            qid(name) +
            ' VALUES\n' +
            r.rows.map((row) => '  (' + row.map(sqlLit).join(', ') + ')').join(',\n') +
            ';',
        );
    }
    return out.join('\n');
  }

  function xmlEsc(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function dataXml(db) {
    const out = ['<data database="' + xmlEsc(db.name) + '">'];
    for (const name of db.order) {
      const r = db.rel[lc(name)];
      out.push('  <relation name="' + xmlEsc(name) + '">');
      for (const row of r.rows) {
        const vals = row.map((v, i) =>
          v === null
            ? '<value attribute="' + xmlEsc(r.attrs[i].name) + '" null="true"/>'
            : '<value attribute="' + xmlEsc(r.attrs[i].name) + '">' + xmlEsc(v) + '</value>',
        );
        out.push(
          vals.length <= 3
            ? '    <tuple>' + vals.join(' ') + '</tuple>'
            : '    <tuple>\n' + vals.map((v) => '      ' + v).join('\n') + '\n    </tuple>',
        );
      }
      out.push('  </relation>');
    }
    out.push('</data>');
    return out.join('\n');
  }

  return {
    OPS,
    FNS,
    evaluate,
    sqlFor,
    lineHtml,
    exprHtml,
    treeOf,
    expand,
    compare,
    checkAnswer,
    loadDatabase,
    checkNames,
    ddl,
    dataXml,
    shortLabel,
    colLabel,
    parseCond,
    qid,
    esc,
    norm,
    ID_RE,
    MAX_ROWS,
  };
});
