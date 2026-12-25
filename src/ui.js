(function () {
  'use strict';
  const h = RA.esc,
    $ = (id) => document.getElementById(id);
  const STORE = 'ra-playground-v1';
  const SHOW = 250;
  // Address of the feedback form. While it is empty the page shows no feedback link.
  const FEEDBACK_URL = 'https://survey.ucalgary.ca/jfe/form/SV_3OCjyg8dEa6Q1jo';

  const state = {
    dbKey: 'company',
    custom: null,
    db: null,
    steps: [],
    nextId: 1,
    sel: null,
    tab: 'tree',
    natSym: '*',
    exercise: null,
    example: null,
    verdict: null,
    done: {},
    sideW: null,
    lowerH: null,
    past: [],
    future: [],
  };
  let results = new Map();
  const cache = new Map();

  // Saved in the browser so a reload brings the query back. The page works without it.
  function save() {
    try {
      localStorage.setItem(
        STORE,
        JSON.stringify({
          dbKey: state.dbKey,
          custom: state.custom,
          steps: state.steps,
          nextId: state.nextId,
          sel: state.sel,
          tab: state.tab,
          natSym: state.natSym,
          exercise: state.exercise,
          example: state.example,
          done: state.done,
          sideW: state.sideW,
          lowerH: state.lowerH,
        }),
      );
    } catch (e) {
      // storage may be blocked, and the page works without it
    }
  }
  function restore() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (!s || !Array.isArray(s.steps)) return false;
      Object.assign(state, {
        dbKey: s.dbKey || 'company',
        custom: s.custom || null,
        steps: s.steps,
        nextId: s.nextId || 1,
        sel: s.sel,
        tab: s.tab || 'tree',
        natSym: s.natSym || '*',
        exercise: s.exercise || null,
        example: s.example || null,
        done: s.done || {},
        sideW: s.sideW || null,
        lowerH: s.lowerH || null,
      });
      return true;
    } catch (e) {
      return false;
    }
  }

  // The database
  function sourceXml() {
    if (state.dbKey === 'custom' && state.custom) return state.custom;
    const d = RA_DBS.list[state.dbKey] || RA_DBS.list.company;
    return { schema: d.schema, data: RA_DBS.dataXml(d) };
  }
  function openDb() {
    const x = sourceXml();
    state.db = RA.loadDatabase(x.schema, x.data, DOMParser);
    cache.clear();
    sqlDb = null;
  }
  const rel = (name) => state.db.rel[String(name).toLowerCase()];

  // Changes to the query. Each one records the state before it, for undo.
  const snap = () => JSON.stringify({ steps: state.steps, sel: state.sel });
  function remember() {
    const s = snap();
    if (state.past[state.past.length - 1] !== s) {
      state.past.push(s);
      if (state.past.length > 100) state.past.shift();
    }
    state.future = [];
  }
  function travel(from, to) {
    if (!from.length) return;
    to.push(snap());
    const s = JSON.parse(from.pop());
    state.steps = s.steps;
    state.sel = s.sel;
    state.verdict = null;
    recompute();
    render();
  }
  function recompute() {
    results = RA.evaluate(state.db, state.steps, cache);
    save();
  }
  const stepOf = (id) => state.steps.find((s) => s.id === id);
  // One column that scrolls as a whole. The stylesheet has the same number.
  const narrow = window.matchMedia('(max-width: 900px)');
  const selStep = () =>
    state.sel && state.sel.startsWith('step:') ? stepOf(Number(state.sel.slice(5))) : null;
  function freshName() {
    const taken = new Set(
      state.steps.map((s) => s.name.toLowerCase()).concat(state.db.order.map((n) => n.toLowerCase())),
    );
    for (let i = 0; ; i++) {
      const n = String.fromCharCode(65 + (i % 26)) + (i >= 26 ? Math.floor(i / 26) : '');
      if (!taken.has(n.toLowerCase())) return n;
    }
  }
  function addStep(op) {
    remember();
    const cur = selStep();
    let first =
      state.sel && state.sel.startsWith('rel:') && rel(state.sel.slice(4))
        ? state.sel
        : cur
          ? 'step:' + cur.id
          : state.steps.length
            ? 'step:' + state.steps[state.steps.length - 1].id
            : 'rel:' + state.db.order[0];
    const args =
      op === 'project'
        ? { attrs: [] }
        : op === 'rename'
          ? { rel: '', attrs: [] }
          : op === 'agg'
            ? { group: [], fns: [{ fn: 'COUNT', attr: '', as: '' }] }
            : RA.OPS[op].cond
              ? { cond: '' }
              : {};
    const st = {
      id: state.nextId++,
      name: freshName(),
      op,
      in: RA.OPS[op].arity === 2 ? [first, ''] : [first],
      args,
    };
    const at = cur ? state.steps.indexOf(cur) + 1 : state.steps.length;
    state.steps.splice(at, 0, st);
    state.sel = 'step:' + st.id;
    state.verdict = null;
    recompute();
    render();
    showSelected();
    const f = document.querySelector(
      '.step.sel .editor select[data-in="1"], .step.sel .editor input[data-arg]',
    );
    if (f) f.focus({ preventScroll: true });
  }
  function loadSteps(list, selectLast) {
    remember();
    state.steps = RA_CONTENT.materialise(list, () => state.nextId++);
    state.sel = state.steps.length
      ? 'step:' + state.steps[selectLast ? state.steps.length - 1 : 0].id
      : 'rel:' + state.db.order[0];
    state.verdict = null;
    recompute();
    render();
    if (!narrow.matches) showSelected();
  }

  // Renderers return HTML strings. Anything that came from the user or from a file goes through h().
  function fmt(v) {
    if (v === null) return '<span class="null">NULL</span>';
    if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Math.round(v * 1e4) / 1e4);
    return h(v);
  }
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const keyClass = (a) => (a && a.pk ? 'pk' : a && a.fk ? 'fk' : '');

  function tableHtml(o) {
    const size = `${plural(o.cols.length, 'attribute')}, ${plural(o.rows.length, 'tuple')}`;
    return `<div class="tbl">
      <div class="tbl-h"><span class="t">${h(o.title)}</span><span class="d">${size}</span></div>
      <div class="scroll">${gridHtml(o)}</div>
    </div>`;
  }
  function gridHtml(o) {
    const { cols, rows } = o;
    const shown = Math.min(rows.length, SHOW);
    const colClass = (j) => (o.colClass ? o.colClass(j) : '');
    const head = cols.map((c, j) => {
      const a = o.attrs && o.attrs[j];
      const shared = cols.filter((x) => x.name.toLowerCase() === c.name.toLowerCase()).length > 1;
      const tip = a
        ? [a.desc, a.pk ? 'Part of the primary key.' : '', a.fk ? `Foreign key to ${a.fk}.` : '']
            .filter(Boolean)
            .join(' ')
        : c.q
          ? `From ${c.q}`
          : '';
      const prefix = shared && c.q ? `<span class="q">${h(c.q)}.</span>` : '';
      return `<th class="${colClass(j)}" title="${h(tip)}">${prefix}<span class="${keyClass(a)}">${h(c.name)}</span><small>${c.type}</small></th>`;
    });
    let body = '';
    for (let i = 0; i < shown; i++) {
      const cells = rows[i].map(
        (v, j) => `<td class="${typeof v === 'number' ? 'num ' : ''}${colClass(j)}">${fmt(v)}</td>`,
      );
      body += `<tr data-i="${i}" tabindex="${i ? -1 : 0}" class="${o.rowClass ? o.rowClass(i) : ''}">${cells.join('')}<td class="fill"></td></tr>`;
    }
    let more = '';
    if (!rows.length) more = '<div class="more">No tuples.</div>';
    else if (rows.length > shown)
      more = `<div class="more">Showing the first ${shown} of ${rows.length} tuples.</div>`;
    return `<table class="data" data-t="${o.id}">
      <thead><tr>${head.join('')}<th class="fill"></th></tr></thead>
      <tbody>${body}</tbody>
    </table>${more}`;
  }

  function renderRelations() {
    const items = state.db.order.map((name) => {
      const r = rel(name);
      const attrs = r.attrs.map((a) => `<span class="${keyClass(a)}">${h(a.name)}</span>`);
      return `<li class="${state.sel === 'rel:' + name ? 'sel' : ''}">
        <button data-rel="${h(name)}" title="Show ${h(name)}">
          <span class="rn">${h(name)}</span><span class="cnt">${plural(r.rows.length, 'tuple')}</span>
          <span class="ra">${attrs.join(', ')}</span>
        </button>
      </li>`;
    });
    // On a narrow screen the list folds away while a step is open, so the step and its tables come first.
    const folded = !!selStep() && tourAt < 0;
    $('relations').classList.toggle('folded', folded);
    $('relations').innerHTML = `
      <h2 class="sec-h">${h(state.db.name)} <span class="n">${plural(state.db.order.length, 'relation')}
        <button class="textbtn fold" data-fold aria-expanded="${!folded}">${folded ? 'Show' : 'Hide'}</button></span></h2>
      <ul class="rels">${items.join('')}</ul>`;
  }

  function inputOptions(step, k) {
    const cur = step.in[k] || '';
    const option = (value, label) =>
      `<option value="${h(value)}"${cur === value ? ' selected' : ''}>${h(label)}</option>`;
    const relations = state.db.order.map((n) => option('rel:' + n, n));
    const earlier = state.steps
      .slice(0, state.steps.indexOf(step))
      .map((e) => option('step:' + e.id, e.name));
    return (
      `<option value="">Choose…</option><optgroup label="Relations">${relations.join('')}</optgroup>` +
      (earlier.length ? `<optgroup label="Earlier steps">${earlier.join('')}</optgroup>` : '')
    );
  }
  function inputCols(step, k) {
    const ref = step.in[k];
    if (!ref) return null;
    if (ref.startsWith('rel:')) {
      const r = rel(ref.slice(4));
      return r ? r.cols : null;
    }
    const r = results.get(Number(ref.slice(5)));
    return r && r.ok ? r.cols : null;
  }

  const CONDITION_WORDS = ['=', '<>', '<', '<=', '>', '>=', 'AND', 'OR', 'NOT', 'IS NULL'];
  const sameName = (x, y) => x.toLowerCase() === y.toLowerCase();

  // The attributes a step can use, listed under the relation each comes from.
  // idx counts across both inputs, left first.
  function attrGroups(step) {
    const groups = [];
    let at = 0;
    for (const x of stepInputs(step)) {
      const mine = new Map();
      for (const c of x ? x.cols : []) {
        const name = c.q || x.name;
        if (!mine.has(name)) groups.push(mine.set(name, { name, idx: [] }).get(name));
        mine.get(name).idx.push(at++);
      }
    }
    return groups;
  }
  const chipRow = (name, chips) =>
    `<div class="cg"><span class="cg-n">${h(name)}</span><div class="chips">${chips.join('')}</div></div>`;

  function editorHtml(step) {
    const o = RA.OPS[step.op];
    const a = step.args;
    const id = step.id;
    const c0 = inputCols(step, 0);
    const c1 = o.arity === 2 ? inputCols(step, 1) : null;
    const label = (cols, i) => RA.shortLabel(cols, i);
    const groups = attrGroups(step);
    const chipRows = (chip) => groups.map((g) => chipRow(g.name, g.idx.map(chip))).join('');

    let s = `<div class="row2">
      <label class="fld"><span>Result name</span>
        <input type="text" id="nm-${id}" data-name value="${h(step.name)}" spellcheck="false" autocomplete="off"></label>
      <label class="fld"><span>${o.arity === 2 ? 'Left relation' : 'Applied to'}</span>
        <select id="in0-${id}" data-in="0">${inputOptions(step, 0)}</select></label>
    </div>`;
    if (o.arity === 2) {
      s += `<label class="fld"><span>Right relation</span>
        <select id="in1-${id}" data-in="1">${inputOptions(step, 1)}</select></label>`;
    }

    if (o.cond) {
      const all = (c0 || []).concat(c1 || []);
      const word = (w) => `<button class="chip" data-ins="${h(w)}">${h(w)}</button>`;
      const example = step.op === 'select' ? 'Dno = 5 AND Salary > 30000' : 'Dnumber = Dno';
      s += `<label class="fld"><span>${step.op === 'select' ? 'Keep the tuples where' : 'Match tuples where'}</span>
          <input type="text" id="cond-${id}" data-arg="cond" value="${h(a.cond || '')}" placeholder="${example}" spellcheck="false" autocomplete="off"></label>
        <div class="cgs" data-insert="cond-${id}">
          ${chipRows((i) => word(label(all, i)))}
          ${chipRow('Operators', CONDITION_WORDS.map(word))}
        </div>`;
    }

    if (step.op === 'project' && c0) {
      const chip = (i) => {
        const l = label(c0, i);
        const at = a.attrs.findIndex((x) => sameName(x, l));
        const order = at >= 0 ? `<span class="n">${at + 1}</span>` : '';
        return `<button class="chip ${at >= 0 ? 'on' : ''}" data-proj="${h(l)}">${order}${h(l)}</button>`;
      };
      s += `<div class="fld"><span>Keep these attributes, in the order you click them</span>
        <div class="cgs">${chipRows(chip)}</div></div>`;
    }

    if (step.op === 'rename' && c0) {
      const rows = c0.map((_, i) => {
        const l = label(c0, i);
        const m = (a.attrs || []).find((x) => sameName(x.from, l));
        return `<span>${h(l)}</span><span class="math">→</span>
          <input type="text" id="ren-${id}-${i}" data-ren="${h(l)}" value="${h(m ? m.to : '')}" spellcheck="false" autocomplete="off" aria-label="New name for ${h(l)}">`;
      });
      s += `<label class="fld"><span>New relation name (optional)</span>
          <input type="text" id="rel-${id}" data-arg="rel" value="${h(a.rel || '')}" placeholder="S" spellcheck="false" autocomplete="off"></label>
        <div class="fld"><span>New attribute names (leave blank to keep)</span><div class="ren">${rows.join('')}</div></div>`;
    }

    if (step.op === 'agg' && c0) {
      const groupChip = (i) => {
        const l = label(c0, i);
        const on = a.group.some((x) => sameName(x, l));
        return `<button class="chip ${on ? 'on' : ''}" data-group="${h(l)}">${h(l)}</button>`;
      };
      const fns = a.fns.map((f, k) => {
        const fnOptions = Object.keys(RA.FNS).map(
          (x) => `<option value="${x}"${f.fn === x ? ' selected' : ''}>${RA.FNS[x]}</option>`,
        );
        const attrOption = (i) => {
          const l = label(c0, i);
          return `<option${sameName(f.attr, l) ? ' selected' : ''}>${h(l)}</option>`;
        };
        const attrOptions = groups.map(
          (g) => `<optgroup label="${h(g.name)}">${g.idx.map(attrOption).join('')}</optgroup>`,
        );
        return `<div class="fnrow">
          <select id="fn-${id}-${k}" data-fn="${k}" aria-label="Function">${fnOptions.join('')}</select>
          <select id="fa-${id}-${k}" data-fnattr="${k}" aria-label="Attribute"><option value="">attribute…</option>${attrOptions.join('')}</select>
          <input type="text" id="fs-${id}-${k}" data-fnas="${k}" value="${h(f.as || '')}" placeholder="result name" spellcheck="false" autocomplete="off" aria-label="Result name">
          <button class="btn quiet" data-fndel="${k}" title="Remove this function"${a.fns.length < 2 ? ' disabled' : ''}>×</button>
        </div>`;
      });
      s += `<div class="fld"><span>Group by (optional)</span><div class="cgs">${chipRows(groupChip)}</div></div>
        <div class="fld"><span>Functions</span>${fns.join('')}
          <div><button class="chip" data-fnadd>Add a function</button></div></div>`;
    }

    const rewrite = ['join', 'intersect', 'division'].includes(step.op)
      ? '<button class="btn" data-expand title="Replace this step with the same query written using σ, π, × and − only">Rewrite with basic operators</button>'
      : '';
    return `${s}
      <div id="msg-${id}"></div>
      <div class="acts"><span>${rewrite}</span><button class="btn quiet" data-del>Delete step</button></div>`;
  }

  // A half-typed condition is not a mistake yet, so its error waits until the typing pauses.
  const HOLD_MS = 900;
  let holding = false,
    holdTimer = 0;
  function hold() {
    holding = true;
    clearTimeout(holdTimer);
    holdTimer = setTimeout(() => {
      holding = false;
      light();
    }, HOLD_MS);
  }
  // 'ok', 'todo' for a step that is not filled in yet, 'held' while its error waits, or 'err'
  function status(step) {
    const r = results.get(step.id);
    if (r.ok) return 'ok';
    if (r.errors[0].todo) return 'todo';
    return holding && step === selStep() ? 'held' : 'err';
  }

  function msgHtml(step) {
    const r = results.get(step.id);
    if (status(step) === 'held') return '';
    const errors = r.errors.map((e) => {
      const hint = e.hint ? `<span class="hint">${h(e.hint)}</span>` : '';
      return `<div class="msg ${e.todo ? 'todo' : 'bad'}">${h(e.msg)}${hint}</div>`;
    });
    const notes = r.notes.map((n) => `<div class="msg warn">${h(n)}</div>`);
    return errors.concat(notes).join('');
  }
  function headInner(step) {
    const r = results.get(step.id);
    const o = RA.OPS[step.op];
    const line =
      RA.lineHtml(step, results, { natSym: state.natSym }) ||
      `${step.op === 'natjoin' ? state.natSym : o.sym} <span class="rel">${o.label.toLowerCase()} (unfinished)</span>`;
    return `<span class="l"><span class="nm">${h(step.name)}</span><span class="arrow">←</span><span class="math">${line}</span></span>
      <span class="cnt">${r.ok ? plural(r.rows.length, 'tuple') : { todo: '', held: '…', err: 'error' }[status(step)]}</span>`;
  }
  function stepClass(step) {
    const st = status(step);
    return (
      'step' +
      (state.sel === 'step:' + step.id ? ' sel' : '') +
      (st === 'err' ? ' err' : st === 'ok' && results.get(step.id).notes.length ? ' note' : '')
    );
  }

  const PALETTE = [
    ['select', 'project', 'rename', 'agg'],
    ['union', 'intersect', 'diff'],
    ['product', 'join', 'natjoin', 'division'],
    ['ljoin', 'rjoin', 'fjoin'],
  ];
  const shortOpLabel = (o) =>
    o.label.replace('Cartesian product', 'Product').replace(' outer join', ' outer');

  function renderQuery() {
    const cur = selStep();
    const steps = state.steps.map((step) => {
      const open = step === cur;
      return `<li class="${stepClass(step)}" data-id="${step.id}">
        <button class="step-head" data-pick="${step.id}" aria-expanded="${open}">${headInner(step)}</button>
        ${open ? `<div class="editor">${editorHtml(step)}</div>` : ''}
      </li>`;
    });
    const palette = PALETTE.map((group) => {
      const buttons = group.map((op) => {
        const o = RA.OPS[op];
        const sym = op === 'natjoin' ? state.natSym : o.sym;
        return `<button class="opbtn" data-add="${op}" title="${h(o.label)}"><span class="s">${sym}</span>${h(shortOpLabel(o))}</button>`;
      });
      return `<div class="grp">${buttons.join('')}</div>`;
    });
    const fileActions =
      '<button class="textbtn" data-openq title="Open a query that was saved to a file">Open</button>' +
      (state.steps.length
        ? '<button class="textbtn" data-saveq title="Save this query to a file you can open again or send to someone">Save</button>' +
          '<button class="textbtn" data-clear title="Remove every step. Undo brings them back.">Start over</button>'
        : '');
    const empty = state.steps.length
      ? ''
      : '<p class="empty">Click a relation above to look at it, then choose an operation below to apply to it. Each step gets a name that later steps can use.</p>';
    $('query').innerHTML = `
      <h2 class="sec-h"><span>Query <span class="n">${plural(state.steps.length, 'step')}</span></span><span class="links">${fileActions}</span></h2>
      ${empty}
      <ol class="steps">${steps.join('')}</ol>
      <div class="addbar">
        <h2 class="sec-h">Add a step${cur ? ' after ' + h(cur.name) : ''}</h2>
        <div class="palette">${palette.join('')}</div>
      </div>`;
    if (cur) $('msg-' + cur.id).innerHTML = msgHtml(cur);
    arrange();
  }
  // On a narrow screen the question comes first, and the tables go into the open step or right under
  // the relations. They are moved in the page itself, so the Tab key and a screen reader find them there too.
  function arrange() {
    const bar = $('exercise-bar'),
      li = document.querySelector('.step.sel');
    if (!narrow.matches) {
      if (stageEl.parentNode !== mainEl) mainEl.prepend(bar, stageEl);
      return;
    }
    if (bar.parentNode === mainEl) appEl.prepend(bar);
    if (li) li.append(stageEl);
    else $('relations').after(stageEl);
  }
  narrow.addEventListener('change', () => {
    arrange();
    renderLower();
    if (tourAt >= 0) tourPlace();
  });
  // Scrolls to the open step, or to the relation that is picked when no step is open.
  function showSelected() {
    const li = document.querySelector('.step.sel, .rels .sel'),
      bar = $('exercise-bar');
    // The palette stays at the foot of the panel, and on a narrow screen the question stays at the
    // top of the page. A step behind either of them would be out of sight.
    document.querySelector('.side').style.scrollPaddingBottom =
      document.querySelector('.addbar').offsetHeight + 'px';
    document.documentElement.style.scrollPaddingTop =
      getComputedStyle(bar).position === 'sticky' ? bar.offsetHeight + 'px' : '';
    // with its tables a step is taller than a narrow screen, so its top is what has to be in view
    if (li) li.scrollIntoView({ block: narrow.matches && selStep() ? 'start' : 'nearest' });
  }
  // While the user types, only the parts that show results are redrawn, so the field keeps its focus.
  function refreshQuery() {
    for (const step of state.steps) {
      const li = document.querySelector('.step[data-id="' + step.id + '"]');
      if (!li) continue;
      li.className = stepClass(step);
      li.querySelector('.step-head').innerHTML = headInner(step);
    }
    const cur = selStep();
    if (cur && $('msg-' + cur.id)) $('msg-' + cur.id).innerHTML = msgHtml(cur);
  }

  // One sentence, with the counts, on what the step did.
  function explain(step, r) {
    const [L, R] = r.ins;
    const a = L.rows.length;
    const b = R ? R.rows.length : 0;
    const n = r.rows.length;
    const is = (k) => (k === 1 ? 'is' : 'are');
    switch (step.op) {
      case 'select':
        return `${n} of ${plural(a, 'tuple')} ${n === 1 ? 'satisfies' : 'satisfy'} the condition. The attributes stay the same.`;
      case 'project': {
        const kept = `${r.cols.length} of ${plural(L.cols.length, 'attribute')} kept.`;
        return n < a
          ? `${kept} ${plural(a, 'tuple')} become ${n}, because a relation is a set and tuples that are now identical count once.`
          : `${kept} No two tuples became identical, so all ${a} remain.`;
      }
      case 'rename':
        return 'The tuples are unchanged and only the names differ. Renaming lets you use a relation twice, or make names line up for a natural join, a set operation or a division.';
      case 'union': {
        const both = a + b - n;
        return `${a} + ${b} tuples, and ${both} of them ${is(both)} in both, so the result has ${n}.`;
      }
      case 'intersect':
        return `${plural(n, 'tuple')} ${n === 1 ? 'appears' : 'appear'} in both relations.`;
      case 'diff':
        return `${n} of the ${plural(a, 'tuple')} of ${L.name} ${is(n)} not in ${R.name}.`;
      case 'product':
        return `${a} × ${b} = ${n} tuples. Every tuple of ${L.name} is paired with every tuple of ${R.name}, whether or not they are related.`;
      case 'join':
        return `${n} of the ${a} × ${b} = ${a * b} pairs satisfy the condition. A join is a product followed by a select.`;
      case 'natjoin': {
        const shared = r.plan.pairs.map((p) => L.cols[p[0]].name);
        if (!shared.length)
          return `The two relations share no attribute name, so every pair is kept and the result has ${plural(n, 'tuple')}.`;
        return `Matched on ${shared.join(', ')}, the ${shared.length > 1 ? 'names' : 'name'} the two relations share. ${n} of ${a * b} pairs agree, and each shared attribute is kept once.`;
      }
      case 'ljoin':
      case 'rjoin':
      case 'fjoin': {
        const leftOnly = r.lin.filter((x) => !x[1].length).length;
        const rightOnly = r.lin.filter((x) => !x[0].length).length;
        const unmatched = (k, name) => (k ? `, plus ${plural(k, 'tuple')} of ${name} with no match` : '');
        return `${n - leftOnly - rightOnly} matching pairs${unmatched(leftOnly, L.name)}${unmatched(rightOnly, R.name)}. Unmatched tuples are kept and padded with NULL.`;
      }
      case 'division': {
        const candidates = new Set(L.rows.map((row) => JSON.stringify(r.plan.ys.map((i) => row[i])))).size;
        const names = r.cols.map((c) => c.name).join(', ');
        return `${n} of the ${candidates} distinct ${names} ${candidates === 1 ? 'value' : 'values'} in ${L.name} ${n === 1 ? 'appears' : 'appear'} together with every one of the ${plural(b, 'tuple')} of ${R.name}.`;
      }
      case 'agg':
        return r.plan.group.length
          ? `${plural(a, 'tuple')} fall into ${plural(n, 'group')}, one result tuple per group.`
          : `One tuple summarises all ${a}. COUNT counts values that are not NULL.`;
    }
  }

  // hover holds, for the step on the stage, where each result tuple came from and where each
  // input tuple went. pinned is the row the user clicked to keep highlighted.
  let hover = null;
  let pinned = null;
  // Operations where some input tuples do not reach the result, so those are dimmed.
  const DIMMING_OPS = [
    'select',
    'join',
    'natjoin',
    'intersect',
    'diff',
    'division',
    'ljoin',
    'rjoin',
    'fjoin',
  ];

  function stepInputs(step) {
    return step.in.map((ref) => {
      if (!ref) return null;
      if (ref.startsWith('rel:')) return rel(ref.slice(4)) || null;
      const r = results.get(Number(ref.slice(5)));
      return r && r.ok ? r : null;
    });
  }
  const inputTable = (x, k, marks) =>
    tableHtml({ id: 'in' + k, title: x.name, cols: x.cols, rows: x.rows, attrs: x.attrs, ...marks });

  function renderStage() {
    const el = $('stage');
    const step = selStep();
    hover = null;
    pinned = null;
    if (!step) {
      const picked = state.sel && state.sel.startsWith('rel:') ? rel(state.sel.slice(4)) : null;
      const r = picked || rel(state.db.order[0]);
      el.innerHTML = `
        <div class="stage-h">
          <div class="expr"><span class="nm">${h(r.name)}</span></div>
          <div class="say">A relation of the database. Underlined attributes form the primary key and dotted ones are foreign keys. Choose an operation to apply to it.</div>
        </div>
        <div class="split solo"><div class="col">${tableHtml({ id: 'base', title: r.name, cols: r.cols, rows: r.rows, attrs: r.attrs })}</div></div>`;
      return;
    }

    const r = results.get(step.id);
    const line = RA.lineHtml(step, results, { natSym: state.natSym }) || '…';
    const expr = `<div class="expr"><span class="nm">${h(step.name)}</span> <span class="math">← ${line}</span></div>`;
    const ins = stepInputs(step);
    if (!r.ok) {
      const tables = ins.map((x, k) => (x ? inputTable(x, k) : ''));
      const e = r.errors[0];
      const why =
        status(step) === 'held'
          ? ''
          : `<div class="blocked${e.todo ? ' todo' : ''}"><b>${h(e.msg)}</b><span>${h(e.hint || '')}</span></div>`;
      el.innerHTML = `
        <div class="stage-h">${expr}<div class="say">This step cannot run yet.</div></div>
        <div class="split">
          <div class="col">${tables.join('')}</div>
          <div class="flow">→</div>
          <div class="col">${why}</div>
        </div>`;
      return;
    }

    const used = [new Set(), new Set()];
    const back = [new Map(), new Map()];
    r.lin.forEach((sources, i) =>
      sources.forEach((list, k) =>
        list.forEach((j) => {
          used[k].add(j);
          if (!back[k].has(j)) back[k].set(j, []);
          back[k].get(j).push(i);
        }),
      ),
    );
    hover = { lin: r.lin, back };

    // In a difference, the tuples of the second relation that remove one from the first are struck out.
    const cancel = new Set();
    if (step.op === 'diff') {
      const first = new Set(r.ins[0].rows.map((x) => JSON.stringify(x)));
      r.ins[1].rows.forEach((x, j) => {
        if (first.has(JSON.stringify(x))) cancel.add(j);
      });
    }
    const dims = DIMMING_OPS.includes(step.op);
    const rowClass = (k) => (i) => {
      if (!dims) return '';
      if (step.op === 'diff' && k === 1) return cancel.has(i) ? 'cancel' : '';
      return used[k].has(i) ? '' : 'unused';
    };
    const kept = step.op === 'project' ? new Set(r.plan.idx) : null;
    const renamed = (j) => step.op === 'rename' && r.plan.changed.includes(j);
    const colClass = (j) => {
      if (kept) return kept.has(j) ? 'colon' : 'coloff';
      return renamed(j) ? 'colon' : '';
    };

    const inputs = ins.map((x, k) => inputTable(x, k, { rowClass: rowClass(k), colClass }));
    const result = tableHtml({
      id: 'out',
      title: step.name,
      cols: r.cols,
      rows: r.rows,
      colClass: (j) => (renamed(j) ? 'colon' : ''),
    });
    el.innerHTML = `
      <div class="stage-h">${expr}
        <div class="say">${h(explain(step, r))} Point at a tuple, or tap it, to see where it comes from.</div>
      </div>
      <div class="split">
        <div class="col">${inputs.join('')}</div>
        <div class="flow">→</div>
        <div class="col">${result}</div>
      </div>`;
  }
  function paint(t, i, on, cls) {
    if (!hover) return;
    const mark = (tid, idx) => {
      const tb = document.querySelector('table[data-t="' + tid + '"] tbody');
      if (!tb) return;
      idx.forEach((x) => {
        const tr = tb.children[x];
        if (tr) tr.classList.toggle(cls || 'hl', on);
      });
    };
    mark(t, [i]);
    if (t === 'out') {
      const l = hover.lin[i];
      if (l) {
        mark('in0', l[0]);
        mark('in1', l[1]);
      }
    } else {
      const k = t === 'in0' ? 0 : 1,
        outs = hover.back[k].get(i) || [];
      mark('out', outs);
      outs.forEach((o) => mark(k ? 'in0' : 'in1', hover.lin[o][k ? 0 : 1]));
    }
  }

  // The tree is laid out top-down. Each subtree is as wide as its leaves need, and a node sits
  // centred over its children.
  function treeSvg(root, curId) {
    const ROW = 60;
    const kids = (n) => n.kids || [];
    const kidSpan = (n) => kids(n).reduce((sum, k) => sum + k.span, 0);
    const boxWidth = (n) =>
      n.leaf
        ? Math.max(64, n.name.length * 7.4 + 22)
        : Math.max(58, 30 + Math.min(n.sub.length, 30) * 6.3 + (n.sub ? 10 : 0));

    (function size(n) {
      n.w = boxWidth(n);
      kids(n).forEach(size);
      n.span = Math.max(n.w + 26, kidSpan(n));
    })(root);

    let depth = 0;
    (function place(n, x0, d) {
      depth = Math.max(depth, d);
      n.x = x0 + n.span / 2;
      n.y = 30 + d * ROW;
      let x = x0 + (n.span - kidSpan(n)) / 2;
      for (const k of kids(n)) {
        place(k, x, d + 1);
        x += k.span;
      }
    })(root, 0, 0);

    const out = [];
    (function draw(n) {
      for (const k of kids(n)) {
        out.push(
          `<line class="edge" x1="${n.x}" y1="${n.y + 16}" x2="${k.x}" y2="${k.y - (k.leaf ? 15 : 16)}"/>`,
        );
        draw(k);
      }
      const left = n.x - n.w / 2;
      const count = `<text class="cnt" x="${n.x + n.w / 2 + 5}" y="${n.y + 4}">${n.leaf || n.ok ? n.n : 'error'}</text>`;
      if (n.leaf) {
        out.push(`<g class="leaf">
          <rect class="box" x="${left}" y="${n.y - 15}" width="${n.w}" height="30"/>
          <text x="${n.x}" y="${n.y + 4}" text-anchor="middle" font-size="12.5" font-weight="600">${h(n.name)}</text>${count}
        </g>`);
        return;
      }
      const sub = n.sub.length > 30 ? n.sub.slice(0, 29) + '…' : n.sub;
      const flags = (n.id === curId ? ' cur' : '') + (n.ok ? '' : ' broken');
      out.push(`<g class="node${flags}" data-pick="${n.id}" tabindex="0" role="button">
        <text class="snm" x="${n.x}" y="${n.y - 21}" text-anchor="middle">${h(n.name)}</text>
        <rect class="box" x="${left}" y="${n.y - 16}" width="${n.w}" height="32" rx="2"/>
        <text x="${left + 12}" y="${n.y + 6}"><tspan class="sym">${h(n.sym)}</tspan><tspan class="sub" dx="5" dy="2">${h(sub)}</tspan></text>${count}
      </g>`);
    })(root);

    const width = root.span + 40;
    const height = 56 + depth * ROW;
    return `<svg class="tree" width="${width}" height="${height}" viewBox="-20 0 ${width} ${height}" role="group" aria-label="Query tree">${out.join('')}</svg>`;
  }

  // SQLite is the last script in the page, so it may not have run yet the first time this is called.
  let SQL = null;
  let sqlState = 'idle'; // idle, loading, ready or missing
  let sqlDb = null;
  function loadSqlite() {
    if (sqlState !== 'idle') return;
    if (!window.initSqlJs) {
      if (document.readyState !== 'complete') {
        window.addEventListener('load', loadSqlite, { once: true });
        return;
      }
      sqlState = 'missing';
      renderLower();
      return;
    }
    sqlState = 'loading';
    Promise.resolve()
      .then(() => window.initSqlJs())
      .then((lib) => {
        new lib.Database().close();
        SQL = lib;
        sqlState = 'ready';
      })
      .catch(() => {
        sqlState = 'missing';
      })
      .then(renderLower);
  }
  function sqliteVerdict(text, rows) {
    if (sqlState === 'idle' || sqlState === 'loading') return '<span class="status">Starting SQLite…</span>';
    if (sqlState === 'missing')
      return '<span class="status">SQLite could not start in this browser, so the SQL was not run.</span>';
    try {
      if (!sqlDb) {
        sqlDb = new SQL.Database();
        sqlDb.run(RA.ddl(state.db));
      }
      const res = sqlDb.exec(text);
      const sorted = (list) => list.map((row) => JSON.stringify(row.map(RA.norm))).sort();
      const mine = sorted(rows);
      const theirs = sorted(res.length ? res[0].values : []);
      if (mine.length === theirs.length && mine.every((x, i) => x === theirs[i]))
        return `<span class="status ok">SQLite ran this SQL on the same data and returned the same ${plural(mine.length, 'tuple')}.</span>`;
      return `<span class="status bad">SQLite returned ${plural(theirs.length, 'tuple')} and the algebra returned ${mine.length}. They should agree, so this is a bug in the tool.</span>`;
    } catch (e) {
      return `<span class="status bad">SQLite rejected this SQL. ${h(e.message)}</span>`;
    }
  }
  const SQL_KEYWORDS =
    /\b(WITH|AS|SELECT|DISTINCT|FROM|WHERE|GROUP BY|CROSS JOIN|LEFT JOIN|RIGHT JOIN|FULL JOIN|JOIN|ON|AND|OR|NOT EXISTS|NOT|UNION|INTERSECT|EXCEPT|IS|NULL|COUNT|SUM|AVG|MIN|MAX)\b/g;
  // Quoted text is skipped so a keyword inside a string value is left alone.
  const boldKeywords = (sql) =>
    h(sql).replace(/'(?:[^']|'')*'|[^']+/g, (m) =>
      m[0] === "'" ? m : m.replace(SQL_KEYWORDS, '<span class="k">$1</span>'),
    );

  const TABS = [
    ['tree', 'Query tree'],
    ['expr', 'Expression'],
    ['sql', 'SQL'],
  ];
  let lastSql = '';

  function renderLower() {
    const step = selStep();
    const tabs = TABS.map(
      ([id, label]) =>
        `<button class="tab ${state.tab === id ? 'on' : ''}" role="tab" aria-selected="${state.tab === id}" data-tab="${id}">${label}</button>`,
    );
    const natOption = (sym) => `<option${state.natSym === sym ? ' selected' : ''}>${sym}</option>`;
    const pane = step
      ? paneHtml(step, { natSym: state.natSym })
      : '<p>Add a step to see its query tree, its expression and the SQL that returns the same result.</p>';
    $('lower').innerHTML = `
      <div class="tabs"><div role="tablist">${tabs.join('')}</div>
        <span class="right">
          <button class="btn quiet" data-grow title="Make this panel taller, or put it back">${tall() ? 'Smaller' : 'Taller'}</button>
          <label for="nat-sym">Natural join written as</label>
          <select id="nat-sym">${natOption('*')}${natOption('⋈')}</select>
        </span>
      </div>
      <div class="pane">${pane}</div>`;
  }
  function paneHtml(step, opt) {
    if (state.tab === 'tree') {
      const tree = RA.treeOf(state.steps, results, step.id, opt);
      return `<p>Read the tree from the leaves up. The number beside each node is how many tuples it returns, and clicking a node opens its step.</p>${treeSvg(tree, step.id)}`;
    }
    if (state.tab === 'expr') return expressionHtml(step, opt);

    const r = results.get(step.id);
    const q = r.ok ? RA.sqlFor(state.steps, results, step.id) : null;
    if (!q) return '<p>SQL appears once this step and the steps it uses are valid.</p>';
    lastSql = q.text;
    const parts = q.parts.map((p) => {
      const cur = p.id === step.id && !p.final && q.parts.length > 1;
      return `<span class="part${cur ? ' cur' : ''}">${boldKeywords(p.text)}</span>`;
    });
    return `
      <div class="sqlbar">${sqliteVerdict(q.text, r.rows)}<button class="btn" data-copy="sql">Copy SQL</button></div>
      <pre class="sql" id="sql-text">${parts.join('')}</pre>
      <p>There is one named query per step. DISTINCT appears wherever duplicates could arise, because the algebra works on sets and SQL keeps duplicates unless it is told to remove them.</p>`;
  }
  function expressionHtml(step, opt) {
    // Only the steps this one depends on are listed.
    const needed = new Set();
    (function visit(id) {
      if (needed.has(id)) return;
      needed.add(id);
      const r = results.get(id);
      if (!r) return;
      for (const input of r.ins) if (input.stepId !== undefined) visit(input.stepId);
    })(step.id);
    const lines = state.steps
      .filter((x) => needed.has(x.id))
      .map((x) => {
        const cur = x.id === step.id ? ' cur' : '';
        const line = RA.lineHtml(x, results, opt) || '…';
        return `<span class="nm${cur}">${h(x.name)}</span><span class="math${cur}">←</span><span class="math${cur}">${line}</span>`;
      });
    const whole =
      RA.exprHtml(state.steps, results, step.id, opt) ||
      '<span class="null">Not available until every step it uses is valid.</span>';
    return `
      <h3>As named steps</h3>
      <div class="lines">${lines.join('')}</div>
      <h3>As one expression</h3>
      <div class="big math">${whole}</div>`;
  }

  // Resizable panels
  const mainEl = $('main'),
    stageEl = $('stage'),
    appEl = document.querySelector('.app');
  function tall() {
    const hgt = $('lower').getBoundingClientRect().height,
      m = mainEl.getBoundingClientRect().height;
    return m > 0 && hgt > m * 0.55;
  }
  function applySizes() {
    if (state.sideW) appEl.style.setProperty('--side-w', state.sideW + 'px');
    else appEl.style.removeProperty('--side-w');
    if (state.lowerH) mainEl.style.setProperty('--lower-h', state.lowerH + 'px');
    else mainEl.style.removeProperty('--lower-h');
    const px = (el, side) => Math.round(el.getBoundingClientRect()[side]);
    $('vsplit').setAttribute('aria-valuenow', px(document.querySelector('.side'), 'width'));
    $('hsplit').setAttribute('aria-valuenow', px($('lower'), 'height'));
  }
  function setLower(px) {
    const m = mainEl.getBoundingClientRect().height;
    state.lowerH = px === null ? null : Math.round(Math.max(96, Math.min(px, m - 170)));
    applySizes();
  }
  function setSide(px) {
    state.sideW = px === null ? null : Math.round(Math.max(260, Math.min(px, window.innerWidth * 0.6)));
    applySizes();
  }
  function draggable(el, move, reset, keys) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      el.classList.add('drag');
      document.body.classList.add('dragging');
      const mv = (ev) => move(ev);
      const up = () => {
        el.classList.remove('drag');
        document.body.classList.remove('dragging');
        el.removeEventListener('pointermove', mv);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        save();
        if (el.id === 'hsplit') renderLower();
      };
      el.addEventListener('pointermove', mv);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    });
    el.addEventListener('dblclick', () => {
      reset();
      save();
      renderLower();
    });
    el.addEventListener('keydown', (e) => {
      const d = keys[e.key];
      if (d === undefined) return;
      e.preventDefault();
      move(null, d);
      save();
    });
  }
  draggable(
    $('hsplit'),
    (ev, d) => {
      const r = mainEl.getBoundingClientRect();
      setLower(ev ? r.bottom - ev.clientY - 6 : $('lower').getBoundingClientRect().height + d);
    },
    () => setLower(null),
    { ArrowUp: 28, ArrowDown: -28 },
  );
  draggable(
    $('vsplit'),
    (ev, d) => {
      const r = appEl.getBoundingClientRect();
      setSide(ev ? ev.clientX - r.left : document.querySelector('.side').getBoundingClientRect().width + d);
    },
    () => setSide(null),
    { ArrowRight: 24, ArrowLeft: -24 },
  );

  // Exercises. An answer is checked on COMPANY and on a second set of company data.
  const companies = [RA_DBS.list.company, RA_DBS.companyTwo].map((d) =>
    RA.loadDatabase(d.schema, RA_DBS.dataXml(d), DOMParser),
  );
  const exById = (id) => RA_CONTENT.exercises.find((e) => e.id === id);
  function renderExbar() {
    const el = $('exercise-bar');
    const ex = state.exercise && exById(state.exercise);
    el.className = ex ? 'asks' : '';
    const eg = !ex && state.example && RA_CONTENT.examples.find((e) => e.id === state.example);
    $('ex-count').textContent = Object.keys(state.done).length + '/' + RA_CONTENT.exercises.length;
    if (eg) {
      el.innerHTML = `<div class="exbar">
        <div class="q"><b>Example.</b> ${h(eg.about)} ${h(eg.tryThis || 'Select each step in turn to follow it.')}</div>
        <button class="btn quiet" data-ex="close">Close</button>
      </div>`;
      return;
    }
    if (!ex) {
      el.innerHTML = '';
      return;
    }
    const n = RA_CONTENT.exercises.indexOf(ex) + 1;
    const verdict = state.verdict
      ? `<div class="verdict ${state.verdict.same ? 'good' : 'no'}">${h(state.verdict.text)}</div>`
      : '';
    el.innerHTML = `<div class="exbar">
      <div class="q"><b>Exercise ${n} of ${RA_CONTENT.exercises.length}${state.done[ex.id] ? ' (solved)' : ''}.</b> ${h(ex.prompt)}</div>
      <button class="btn primary" data-ex="check">Check the selected step</button>
      <button class="btn" data-ex="solution">Show a solution</button>
      <button class="btn quiet" data-ex="close">Close</button>
      ${verdict}
    </div>`;
  }
  function checkExercise() {
    const ex = exById(state.exercise),
      step = selStep() || state.steps[state.steps.length - 1];
    if (!step) {
      state.verdict = {
        same: false,
        text: 'Build a query first, then select the step that holds your answer.',
      };
      return renderExbar();
    }
    const r = results.get(step.id);
    if (!r.ok) {
      state.verdict = { same: false, text: step.name + ' has an error, so there is nothing to check yet.' };
      return renderExbar();
    }
    let k = 0;
    const solution = RA_CONTENT.materialise(ex.steps, () => ++k);
    const c = RA.checkAnswer(companies, state.steps, step.id, solution, ex.ordered);
    if (c.same) {
      state.done[ex.id] = true;
      state.verdict = {
        same: true,
        text:
          'Correct. ' +
          step.name +
          ' returns exactly the expected ' +
          plural(r.rows.length, 'tuple') +
          '. There is usually more than one way to write it.',
      };
    } else state.verdict = { same: false, text: 'Not yet. ' + c.msg };
    save();
    renderExbar();
  }
  function renderExList() {
    const items = RA_CONTENT.exercises.map(
      (ex, i) => `<li><button data-start="${ex.id}">
        <span class="tick">${state.done[ex.id] ? '✓' : ''}</span>
        <span><span class="ti">${i + 1}. ${h(ex.title)}</span><span class="pr">${h(ex.prompt)}</span></span>
        <span class="ops">${h(ex.ops)}</span>
      </button></li>`,
    );
    $('ex-list').innerHTML = items.join('');
  }
  function startExercise(id) {
    if (state.dbKey !== 'company') {
      state.dbKey = 'company';
      openDb();
    }
    remember();
    state.exercise = id;
    state.example = null;
    state.verdict = null;
    state.steps = [];
    state.sel = 'rel:' + state.db.order[0];
    recompute();
    render();
    showSelected();
  }

  function renderTop() {
    const dbs = Object.keys(RA_DBS.list).map(
      (k) =>
        `<option value="${k}"${state.dbKey === k ? ' selected' : ''}>${h(RA_DBS.list[k].label)}</option>`,
    );
    if (state.custom)
      dbs.push(
        `<option value="custom"${state.dbKey === 'custom' ? ' selected' : ''}>${h(state.custom.name || 'Your database')} (loaded)</option>`,
      );
    const examples = RA_CONTENT.examples.map((e) => `<option value="${e.id}">${h(e.title)}</option>`);
    $('db-select').innerHTML = dbs.join('');
    $('ex-select').innerHTML = '<option value="">Open a worked example…</option>' + examples.join('');
    $('btn-undo').disabled = !state.past.length;
    $('btn-redo').disabled = !state.future.length;
  }
  function render() {
    $('stage').classList.remove('stale');
    renderTop();
    renderRelations();
    renderQuery();
    renderExbar();
    renderStage();
    renderLower();
  }
  function light() {
    refreshQuery();
    const cur = selStep();
    // While an error is held, the last result stays on screen, dimmed, so the tables do not come and go with every key.
    const keep = !!cur && status(cur) === 'held' && !$('stage').querySelector('.blocked');
    $('stage').classList.toggle('stale', keep);
    if (!keep) {
      renderStage();
      renderLower();
    }
    $('btn-undo').disabled = !state.past.length;
  }
  function toast(t, ms) {
    const el = $('toast');
    el.textContent = t;
    el.classList.add('show');
    clearTimeout(toast.t);
    toast.t = setTimeout(() => el.classList.remove('show'), ms || 1600);
  }
  function copy(text, what) {
    try {
      navigator.clipboard.writeText(text).then(
        () => toast(what + ' copied.'),
        () => toast('Copying is blocked here. Select the text instead.'),
      );
    } catch (e) {
      toast('Copying is blocked here. Select the text instead.');
    }
  }

  // Events. One click handler reads the data- attribute of whatever was clicked.
  document.addEventListener('click', (e) => {
    const t = e.target.closest(
      '[data-rel],[data-pick],[data-add],[data-ins],[data-proj],[data-group],[data-fnadd],[data-fndel],[data-del],[data-expand],[data-tab],[data-copy],[data-ex],[data-start],[data-close],[data-clear],[data-grow],[data-dtab],[data-openq],[data-saveq],[data-fold]',
    );
    if (!t) return;
    const d = t.dataset,
      step = selStep();
    if (d.rel !== undefined) {
      state.sel = 'rel:' + d.rel;
      state.verdict = null;
      save();
      render();
    } else if (d.pick !== undefined) {
      state.sel = 'step:' + d.pick;
      state.verdict = null;
      save();
      render();
      showSelected();
    } else if (d.clear !== undefined) {
      remember();
      state.steps = [];
      state.example = null;
      state.verdict = null;
      state.sel = 'rel:' + state.db.order[0];
      recompute();
      render();
      showSelected();
      toast('Query cleared. Undo brings it back.', 2600);
    } else if (d.grow !== undefined) {
      const m = mainEl.getBoundingClientRect().height;
      setLower(tall() ? null : m * 0.72);
      save();
      renderLower();
    } else if (d.fold !== undefined) {
      const folded = $('relations').classList.toggle('folded');
      t.setAttribute('aria-expanded', !folded);
      t.textContent = folded ? 'Show' : 'Hide';
    } else if (d.openq !== undefined) $('file-query').click();
    else if (d.saveq !== undefined) saveQuery();
    else if (d.dtab) showDtab(d.dtab);
    else if (d.add) addStep(d.add);
    else if (d.ins !== undefined) {
      const f = $(t.closest('[data-insert]').dataset.insert),
        a = f.selectionStart === null ? f.value.length : f.selectionStart,
        b = f.selectionEnd === null ? a : f.selectionEnd;
      const pre = f.value.slice(0, a),
        ins = (pre && !/\s$/.test(pre) ? ' ' : '') + d.ins + ' ';
      f.value = pre + ins + f.value.slice(b);
      f.focus();
      f.selectionStart = f.selectionEnd = a + ins.length;
      remember();
      step.args.cond = f.value;
      hold();
      recompute();
      light();
    } else if (d.proj !== undefined) {
      remember();
      const i = step.args.attrs.findIndex((x) => x.toLowerCase() === d.proj.toLowerCase());
      if (i >= 0) step.args.attrs.splice(i, 1);
      else step.args.attrs.push(d.proj);
      recompute();
      render();
    } else if (d.group !== undefined) {
      remember();
      const i = step.args.group.findIndex((x) => x.toLowerCase() === d.group.toLowerCase());
      if (i >= 0) step.args.group.splice(i, 1);
      else step.args.group.push(d.group);
      recompute();
      render();
    } else if (d.fnadd !== undefined) {
      remember();
      step.args.fns.push({ fn: 'COUNT', attr: '', as: '' });
      recompute();
      render();
    } else if (d.fndel !== undefined) {
      remember();
      step.args.fns.splice(Number(d.fndel), 1);
      recompute();
      render();
    } else if (d.del !== undefined) {
      remember();
      const at = state.steps.indexOf(step);
      state.steps.splice(at, 1);
      const nx = state.steps[Math.max(0, at - 1)];
      state.sel = nx ? 'step:' + nx.id : 'rel:' + state.db.order[0];
      recompute();
      render();
    } else if (d.expand !== undefined) {
      const next = RA.expand(
        state.steps,
        results,
        step.id,
        () => state.nextId++,
        (() => {
          const made = [];
          return () => {
            const taken = new Set(
              state.steps
                .map((s) => s.name.toLowerCase())
                .concat(
                  made,
                  state.db.order.map((n) => n.toLowerCase()),
                ),
            );
            for (let i = 1; ; i++) {
              const n = 'T' + i;
              if (!taken.has(n.toLowerCase())) {
                made.push(n.toLowerCase());
                return n;
              }
            }
          };
        })(),
      );
      if (next) {
        const before = results.get(step.id),
          after = RA.evaluate(state.db, next).get(step.id);
        if (!after.ok) {
          const e = after.errors[0];
          toast('Not rewritten. ' + e.msg + ' ' + e.hint, 7000);
          return;
        }
        remember();
        state.steps = next;
        recompute();
        render();
        if (RA.compare(after, before, true).same) toast('The same result, written with basic operators.');
        else
          toast(
            'Not the same result this time, because there is a NULL in the data. Division never matches a NULL, and difference treats two NULLs as equal.',
            9000,
          );
      }
    } else if (d.tab) {
      state.tab = d.tab;
      save();
      renderLower();
      if (d.tab === 'sql') loadSqlite();
    } else if (d.copy === 'sql') copy(lastSql, 'SQL');
    else if (d.copy === 'ddl') copy(RA.ddl(state.db), 'CREATE TABLE and INSERT statements');
    else if (d.ex === 'check') checkExercise();
    else if (d.ex === 'solution') {
      const ex = exById(state.exercise);
      loadSteps(ex.steps, true);
      state.exercise = ex.id;
      state.verdict = {
        same: false,
        text: 'This is one solution. Step through it, then try writing it another way.',
      };
      renderExbar();
    } else if (d.ex === 'close') {
      state.exercise = null;
      state.example = null;
      state.verdict = null;
      save();
      renderExbar();
    } else if (d.start) {
      $('dlg-ex').close();
      startExercise(d.start);
    } else if (d.close !== undefined) t.closest('dialog').close();
  });
  document.addEventListener('keydown', (e) => {
    if (tourAt >= 0) {
      if (e.key === 'Escape') {
        e.preventDefault();
        tourEnd();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        tourGo(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        tourGo(-1);
      }
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('svg .node')) {
      e.preventDefault();
      state.sel = 'step:' + e.target.dataset.pick;
      render();
    }
    const typing = e.target.matches && e.target.matches('input, textarea, select');
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) {
      e.preventDefault();
      e.shiftKey ? travel(state.future, state.past) : travel(state.past, state.future);
    }
  });
  let typed = null;
  $('query').addEventListener('input', (e) => {
    const step = selStep(),
      d = e.target.dataset;
    if (!step || e.target.tagName !== 'INPUT') return;
    if (typed !== e.target) {
      remember();
      typed = e.target;
    }
    if (d.name !== undefined) step.name = e.target.value.trim();
    else if (d.arg) step.args[d.arg] = e.target.value;
    else if (d.ren !== undefined) {
      const list = (step.args.attrs = (step.args.attrs || []).filter(
        (x) => x.from.toLowerCase() !== d.ren.toLowerCase(),
      ));
      if (e.target.value.trim()) list.push({ from: d.ren, to: e.target.value.trim() });
    } else if (d.fnas !== undefined) step.args.fns[Number(d.fnas)].as = e.target.value;
    hold();
    recompute();
    light();
  });
  $('query').addEventListener('focusout', () => {
    typed = null;
  });
  $('query').addEventListener('change', (e) => {
    const step = selStep(),
      d = e.target.dataset;
    if (!step || e.target.tagName !== 'SELECT') return;
    remember();
    if (d.in !== undefined) {
      step.in[Number(d.in)] = e.target.value;
      if (step.op === 'project') step.args.attrs = [];
      if (step.op === 'agg') step.args.group = [];
    } else if (d.fn !== undefined) step.args.fns[Number(d.fn)].fn = e.target.value;
    else if (d.fnattr !== undefined) step.args.fns[Number(d.fnattr)].attr = e.target.value;
    recompute();
    render();
  });
  // Pointing at a tuple lights it up, and so does moving to it with the keyboard. Tab enters a table,
  // the arrows move along its tuples and Enter keeps one lit.
  for (const [type, on] of [
    ['mouseover', true],
    ['focusin', true],
    ['mouseout', false],
    ['focusout', false],
  ])
    $('stage').addEventListener(type, (e) => {
      const tr = e.target.closest('tbody tr');
      if (tr) paint(tr.closest('table').dataset.t, Number(tr.dataset.i), on);
    });
  $('stage').addEventListener('keydown', (e) => {
    const tr = e.target.closest('tbody tr');
    if (!tr) return;
    const to = { ArrowDown: tr.nextElementSibling, ArrowUp: tr.previousElementSibling }[e.key];
    if (to) {
      tr.tabIndex = -1;
      to.tabIndex = 0;
      to.focus();
    } else if (e.key === 'Enter' || e.key === ' ') tr.click();
    else return;
    e.preventDefault();
  });
  $('stage').addEventListener('click', (e) => {
    const tr = e.target.closest('tbody tr');
    if (!tr || !hover) return;
    const t = tr.closest('table').dataset.t,
      i = Number(tr.dataset.i),
      same = pinned && pinned.t === t && pinned.i === i;
    if (pinned) paint(pinned.t, pinned.i, false, 'pin');
    pinned = same ? null : { t, i };
    if (pinned) paint(t, i, true, 'pin');
  });
  $('lower').addEventListener('change', (e) => {
    if (e.target.id === 'nat-sym') {
      state.natSym = e.target.value;
      save();
      render();
    }
  });
  $('db-select').addEventListener('change', (e) => {
    remember();
    state.dbKey = e.target.value;
    state.exercise = null;
    state.example = null;
    state.verdict = null;
    state.steps = [];
    openDb();
    state.sel = 'rel:' + state.db.order[0];
    recompute();
    render();
  });
  $('ex-select').addEventListener('change', (e) => {
    const ex = RA_CONTENT.examples.find((x) => x.id === e.target.value);
    if (!ex) return;
    if (state.dbKey !== 'company') {
      state.dbKey = 'company';
      openDb();
    }
    state.exercise = null;
    state.example = ex.id;
    loadSteps(ex.steps, true);
  });
  $('btn-undo').addEventListener('click', () => travel(state.past, state.future));
  $('btn-redo').addEventListener('click', () => travel(state.future, state.past));
  $('btn-exercises').addEventListener('click', () => {
    renderExList();
    $('dlg-ex').showModal();
  });

  // Schema and data dialog
  function showDtab(t) {
    ['view', 'schema', 'data'].forEach((k) => {
      $('dpane-' + k).hidden = k !== t;
    });
    document.querySelectorAll('[data-dtab]').forEach((b) => {
      b.classList.toggle('on', b.dataset.dtab === t);
      b.setAttribute('aria-selected', b.dataset.dtab === t);
    });
  }
  function renderDbView() {
    const db = state.db;
    const tuples = db.order.reduce((n, name) => n + rel(name).rows.length, 0);
    const sections = db.order.map((name) => {
      const r = rel(name);
      const sig = r.attrs.map((a) => `<span class="${keyClass(a)}">${h(a.name)}</span>`);
      const rows = r.attrs.map((a) => {
        const target = a.fkRel ? a.fkRel + '.' + a.fkAttr : a.fk;
        const key = [a.pk ? 'primary key' : '', a.fk ? 'refers to ' + h(target) : '']
          .filter(Boolean)
          .join(', ');
        return `<tr><td>${h(a.name)}</td><td>${a.type}</td><td>${key}</td><td class="d">${h(a.desc)}</td></tr>`;
      });
      return `<section class="relsec">
        <header><h3>${h(name)}</h3><span class="sig">(${sig.join(', ')})</span></header>
        <details>
          <summary>What each attribute means</summary>
          <table class="attrs">
            <thead><tr><th>Attribute</th><th>Type</th><th>Key</th><th>Meaning</th></tr></thead>
            <tbody>${rows.join('')}</tbody>
          </table>
        </details>
        <details open>
          <summary>${plural(r.rows.length, 'tuple')}</summary>
          <div class="scroll cap">${gridHtml({ id: 'view', cols: r.cols, rows: r.rows, attrs: r.attrs })}</div>
        </details>
      </section>`;
    });
    $('dpane-view').innerHTML = `
      <p><b>${h(db.name)}</b> has ${plural(db.order.length, 'relation')} and ${plural(tuples, 'tuple')}. Underlined attributes form the primary key and dotted ones refer to another relation. To change the database, edit the schema file or the data file in the other two tabs and press Apply changes. Load a database, in the top bar, opens your own files.</p>
      ${sections.join('')}`;
  }
  function fillData() {
    const x = sourceXml();
    $('xml-schema').value = x.schema;
    $('xml-data').value = x.data;
    $('xml-msg').textContent = state.db.problems.length
      ? state.db.problems.join(' ')
      : RA_DBS.list[state.dbKey]
        ? RA_DBS.list[state.dbKey].note
        : 'This is the database you loaded.';
    $('xml-reset').hidden = state.dbKey !== 'custom';
    renderDbView();
  }
  $('btn-data').addEventListener('click', () => {
    fillData();
    showDtab('view');
    $('dlg-data').showModal();
  });
  for (const [input, area] of [
    ['file-schema', 'xml-schema'],
    ['file-data', 'xml-data'],
  ])
    $(input).addEventListener('change', (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        $(area).value = r.result;
        $('xml-msg').textContent = f.name + ' is loaded into the box. Press Apply changes to use it.';
      };
      r.readAsText(f);
    });
  // Makes the given XML the current database. Throws what RA.loadDatabase throws and changes nothing if it does.
  // A schema that is already open or comes from a saved query was accepted before, so its names are not checked again.
  function applyDatabase(schema, data, saved) {
    const db = RA.loadDatabase(schema, data, DOMParser);
    if (!saved && schema !== sourceXml().schema) RA.checkNames(db);
    remember();
    state.custom = { schema, data, name: db.name };
    state.dbKey = 'custom';
    state.exercise = null;
    state.example = null;
    state.verdict = null;
    state.db = db;
    cache.clear();
    sqlDb = null;
    // A query written for relations this database does not have would only show errors, so it is cleared.
    const known = (ref) => !ref.startsWith('rel:') || rel(ref.slice(4));
    if (!state.steps.every((st) => st.in.every(known))) state.steps = [];
    if (!selStep()) state.sel = 'rel:' + db.order[0];
    recompute();
    render();
    return db;
  }
  const dbSummary = (db) =>
    db.name +
    ' has ' +
    plural(db.order.length, 'relation') +
    ' and ' +
    plural(
      db.order.reduce((n, r) => n + db.rel[r.toLowerCase()].rows.length, 0),
      'tuple',
    ) +
    '.';

  // Load a database takes a schema file, a data file, or both picked together. The root element says which is which.
  $('btn-load').addEventListener('click', () => $('file-db').click());
  $('file-db').addEventListener('change', async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    if (!files.length) return;
    let schema = '',
      data = '';
    const extra = [];
    for (const f of files) {
      const text = await f.text();
      const root = new DOMParser().parseFromString(text, 'text/xml').documentElement.nodeName.toLowerCase();
      if (root === 'data' && !data) data = text;
      else if (root !== 'data' && !schema) schema = text;
      else extra.push(f.name);
    }
    // A data file on its own goes with the schema that is already open.
    if (!schema) schema = sourceXml().schema;
    try {
      const db = applyDatabase(schema, data);
      const notes = []
        .concat(
          extra.length
            ? [
                extra.join(' and ') +
                  ' was not used, because one schema file and one data file load at a time.',
              ]
            : [],
        )
        .concat(
          db.problems.length
            ? [plural(db.problems.length, 'thing') + ' to check, listed in Schema and data.']
            : [],
        );
      toast(dbSummary(db) + (notes.length ? ' ' + notes.join(' ') : ''), notes.length ? 7000 : 2600);
    } catch (err) {
      if (!err.ra) throw err;
      // The files open in the dialog with the message, so the XML can be fixed in place.
      fillData();
      $('xml-schema').value = schema;
      $('xml-data').value = data;
      $('xml-msg').textContent = 'Not loaded. ' + err.message + ' ' + (err.hint || '');
      showDtab(data && /tuple|data file/i.test(err.message) ? 'data' : 'schema');
      $('dlg-data').showModal();
    }
  });

  // A saved query is a JSON file. Steps name their inputs, the way the worked examples are written.
  function saveQuery() {
    const nameOf = (ref) =>
      !ref ? '' : ref.startsWith('rel:') ? ref.slice(4) : (stepOf(Number(ref.slice(5))) || { name: '' }).name;
    const file = {
      format: 'relational-algebra-query',
      version: 1,
      database: state.db.name,
      steps: state.steps.map((st) => ({ name: st.name, op: st.op, in: st.in.map(nameOf), args: st.args })),
    };
    // A loaded database travels with the query. A sample database is named, and the page already has it.
    if (state.dbKey === 'custom' && state.custom) {
      file.schema = state.custom.schema;
      file.data = state.custom.data;
    } else file.sample = state.dbKey;
    const last = selStep() || state.steps[state.steps.length - 1];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(file, null, 2) + '\n'], { type: 'application/json' }),
    );
    a.download = (state.db.name + '-' + last.name).toLowerCase().replace(/[^a-z0-9_-]+/g, '-') + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  // The file comes from outside, so every field is checked and rebuilt before the engine sees it.
  function readQueryFile(text) {
    const bad = (msg) => Object.assign(new Error(msg), { ra: true });
    let f = null;
    try {
      f = JSON.parse(text);
    } catch (e) {
      // handled below with the other files that are not saved queries
    }
    if (!f || f.format !== 'relational-algebra-query' || !Array.isArray(f.steps) || f.steps.length > 500)
      throw bad('This file is not a query saved from this page.');
    const str = (v) => (typeof v === 'string' ? v : '');
    const list = (v) => (Array.isArray(v) ? v : []);
    const steps = f.steps.map((st, n) => {
      if (!st || !Object.hasOwn(RA.OPS, st.op))
        throw bad('Step ' + (n + 1) + ' of this file uses an operation this page does not have.');
      const o = RA.OPS[st.op];
      const a = st.args || {};
      let args = {};
      if (o.cond) args = { cond: str(a.cond) };
      else if (st.op === 'project') args = { attrs: list(a.attrs).map(str).filter(Boolean) };
      else if (st.op === 'rename')
        args = {
          rel: str(a.rel),
          attrs: list(a.attrs)
            .filter((m) => m && str(m.from) && str(m.to))
            .map((m) => ({ from: m.from, to: m.to })),
        };
      else if (st.op === 'agg') {
        const fns = list(a.fns)
          .filter((x) => x && Object.hasOwn(RA.FNS, x.fn))
          .map((x) => ({ fn: x.fn, attr: str(x.attr), as: str(x.as) }));
        args = {
          group: list(a.group).map(str).filter(Boolean),
          fns: fns.length ? fns : [{ fn: 'COUNT', attr: '', as: '' }],
        };
      }
      return {
        name: str(st.name),
        op: st.op,
        in: Array.from({ length: o.arity }, (_, k) => str(list(st.in)[k])),
        args,
      };
    });
    return {
      steps,
      database: str(f.database),
      sample: str(f.sample),
      schema: str(f.schema),
      data: str(f.data),
    };
  }
  $('file-query').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const q = readQueryFile(await file.text());
      if (q.schema) applyDatabase(q.schema, q.data, true);
      else if (Object.hasOwn(RA_DBS.list, q.sample) && q.sample !== state.dbKey) {
        state.dbKey = q.sample;
        openDb();
      }
      state.exercise = null;
      state.example = null;
      loadSteps(q.steps, true);
      const other = q.database && !sameName(q.database, state.db.name);
      toast(
        'Opened ' + file.name + '.' + (other ? ' It was saved for the ' + q.database + ' database.' : ''),
        other ? 6000 : 2600,
      );
    } catch (err) {
      if (!err.ra) throw err;
      toast('Not opened. ' + err.message + ' ' + (err.hint || ''), 7000);
    }
  });

  $('xml-apply').addEventListener('click', () => {
    try {
      const db = applyDatabase($('xml-schema').value, $('xml-data').value);
      renderDbView();
      showDtab('view');
      $('xml-reset').hidden = false;
      $('xml-msg').textContent = db.problems.length
        ? 'Applied, with ' + plural(db.problems.length, 'thing') + ' to check. ' + db.problems.join(' ')
        : 'Applied. ' + dbSummary(db);
    } catch (err) {
      if (!err.ra) throw err;
      $('xml-msg').textContent = 'Not applied. ' + err.message + ' ' + (err.hint || '');
    }
  });
  $('xml-reset').addEventListener('click', () => {
    remember();
    state.custom = null;
    state.dbKey = 'company';
    openDb();
    if (!selStep()) state.sel = 'rel:' + state.db.order[0];
    recompute();
    render();
    fillData();
    showDtab('view');
  });

  // The walkthrough runs on the join example. Each entry points at one part of the page.
  const TOUR = [
    {
      title: 'A short tour',
      text: 'You build a relational algebra query here one step at a time and see what each step does to the data. The tour uses one query, the name and address of everyone who works for the Research department.',
    },
    {
      target: '#relations',
      title: 'The database',
      text: 'These are the relations you can query, with the number of tuples in each. Underlined attributes form the primary key and dotted ones are foreign keys. Click a relation to look at its tuples.',
    },
    {
      target: '#query .steps',
      title: 'A query is a list of steps',
      text: 'Each step applies one operation and gives its result a name. RESEARCH_DEPT picks the Research row of DEPARTMENT, RESEARCH_EMPS joins it with EMPLOYEE, and RESULT keeps three attributes. A later step can use any earlier name. Click a step to open it.',
    },
    {
      target: '.step.sel',
      title: 'Editing a step',
      text: 'The open step shows what its operation needs. A join needs two relations and a condition that says which tuples match. Type the condition or click the attribute names under it, which are listed by relation. Results update as you type. When you stop typing, a mistake gets a message that says how to fix it.',
    },
    {
      target: '#stage',
      title: 'Input and result',
      text: 'The inputs come first and the result is after the arrow. Tuples the operation did not use are dimmed. Point at a tuple, or tap it, to highlight the tuples it came from or went into. The sentence above the tables gives the counts.',
    },
    {
      target: '.addbar',
      title: 'Adding a step',
      text: 'Choose an operation to apply to whatever is selected, which can be a relation or a step. A join, a set operation or a division then asks for its second relation. Save writes the query to a file and Open reads one back. Start over clears the query and Undo brings it back.',
    },
    {
      target: '#lower',
      title: 'Tree, expression and SQL',
      text: 'This panel shows the query as a tree, as an expression, and as SQL that returns the same tuples. The SQL is run in SQLite on the same data to check that the two agree. Drag the bar above the panel to resize it. The bar beside the left panel works the same way.',
    },
    {
      target: '.tools',
      title: 'Examples, exercises and your own data',
      text: 'Open a worked example to step through it. Exercises has ten questions and checks your result against the expected tuples. Load a database opens your own schema and data files. Schema and data shows the whole database and lets you edit it.',
    },
    {
      target: '#query .steps li:first-child',
      title: 'Try a change',
      text: 'Open RESEARCH_DEPT and change Research to Administration in its condition. The steps after it change too. The Walkthrough button replays this tour.',
    },
  ];

  let tourAt = -1,
    tourKeep = null;
  function tourPlace() {
    const st = TOUR[tourAt],
      el = st.target && document.querySelector(st.target),
      hole = $('tour-hole'),
      card = $('tour-card');
    $('tour-n').textContent = tourAt + 1 + ' of ' + TOUR.length;
    $('tour-title').textContent = st.title;
    $('tour-text').textContent = st.text;
    $('tour-back').disabled = tourAt === 0;
    $('tour-next').textContent = tourAt === TOUR.length - 1 ? 'Done' : 'Next';
    const vw = window.innerWidth,
      vh = window.innerHeight;
    if (el) el.scrollIntoView({ block: narrow.matches ? 'start' : 'nearest' });
    const cw = card.offsetWidth,
      ch = card.offsetHeight;
    let L = vw / 2,
      T = vh / 2,
      R = L,
      B = T;
    if (el) {
      const r = el.getBoundingClientRect();
      L = Math.max(4, r.left - 6);
      T = Math.max(4, r.top - 6);
      R = Math.min(vw - 4, r.right + 6);
      B = Math.min(narrow.matches ? vh - ch - 28 : vh - 4, r.bottom + 6);
    }
    hole.className = 'tour-hole' + (el ? '' : ' none');
    Object.assign(hole.style, {
      left: L + 'px',
      top: T + 'px',
      width: Math.max(0, R - L) + 'px',
      height: Math.max(0, B - T) + 'px',
    });
    const fit = (x, lo, hi) => Math.max(lo, Math.min(x, hi));
    let x = (vw - cw) / 2,
      y = (vh - ch) / 2;
    if (el) {
      if (R + 14 + cw <= vw - 12) {
        x = R + 14;
        y = fit(T, 12, vh - ch - 12);
      } else if (L - 14 - cw >= 12) {
        x = L - 14 - cw;
        y = fit(T, 12, vh - ch - 12);
      } else if (B + 14 + ch <= vh - 12) {
        x = fit(L, 12, vw - cw - 12);
        y = B + 14;
      } else if (T - 14 - ch >= 12) {
        x = fit(R - cw, 12, vw - cw - 12);
        y = T - 14 - ch;
      } else {
        x = vw - cw - 18;
        y = vh - ch - 18;
      }
    }
    card.style.left = x + 'px';
    card.style.top = y + 'px';
    $('tour-next').focus({ preventScroll: true });
  }
  function tourStart() {
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    const eg = RA_CONTENT.examples[3];
    const fresh =
      state.dbKey === 'company' &&
      state.example === eg.id &&
      state.steps.length === eg.steps.length &&
      !state.exercise;
    tourKeep = fresh
      ? null
      : {
          dbKey: state.dbKey,
          steps: JSON.stringify(state.steps),
          sel: state.sel,
          example: state.example,
          exercise: state.exercise,
        };
    if (state.dbKey !== 'company') {
      state.dbKey = 'company';
      openDb();
    }
    state.steps = RA_CONTENT.materialise(eg.steps, () => state.nextId++);
    state.sel = 'step:' + state.steps[1].id;
    state.example = eg.id;
    state.exercise = null;
    state.verdict = null;
    state.tab = 'tree';
    tourAt = 0;
    recompute();
    render();
    $('tour').hidden = false;
    tourPlace();
  }
  function tourGo(d) {
    const n = tourAt + d;
    if (n < 0) return;
    if (n >= TOUR.length) return tourEnd();
    tourAt = n;
    if (!selStep() || selStep() !== state.steps[1]) {
      state.sel = 'step:' + state.steps[1].id;
      render();
    }
    tourPlace();
  }
  function tourEnd() {
    $('tour').hidden = true;
    tourAt = -1;
    if (tourKeep) {
      if (tourKeep.dbKey !== state.dbKey) {
        state.dbKey = tourKeep.dbKey;
        try {
          openDb();
        } catch (e) {
          state.dbKey = 'company';
          openDb();
        }
      }
      state.steps = JSON.parse(tourKeep.steps);
      state.sel = tourKeep.sel;
      state.example = tourKeep.example;
      state.exercise = tourKeep.exercise;
      tourKeep = null;
      recompute();
      render();
    }
    $('btn-tour').focus();
  }
  $('btn-tour').addEventListener('click', tourStart);
  $('tour-next').addEventListener('click', () => tourGo(1));
  $('tour-back').addEventListener('click', () => tourGo(-1));
  $('tour-skip').addEventListener('click', tourEnd);
  window.addEventListener('resize', () => {
    if (tourAt >= 0) tourPlace();
  });

  // Start
  const had = restore();
  try {
    openDb();
  } catch (e) {
    state.dbKey = 'company';
    state.custom = null;
    openDb();
  }
  if (!had) {
    state.steps = RA_CONTENT.materialise(RA_CONTENT.examples[3].steps, () => state.nextId++);
    state.sel = 'step:' + state.steps[1].id;
    state.example = RA_CONTENT.examples[3].id;
  }
  applySizes();
  recompute();
  render();
  if (!narrow.matches) {
    showSelected();
    document.fonts.ready.then(showSelected); // the page grows a little when its own fonts arrive
  }
  if (FEEDBACK_URL) {
    $('lnk-feedback').href = FEEDBACK_URL;
    $('lnk-feedback').hidden = false;
  }
  if (state.tab === 'sql') loadSqlite();
  else (window.requestIdleCallback || ((f) => setTimeout(f, 800)))(loadSqlite);
})();
