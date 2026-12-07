/* Checks for the app's calculations. Open tests.html with the app served (python3 -m http.server).
   Read-only: these checks never call db.put, so opening the page on the phone leaves the log alone.
   Add a check here with every feature or fix. */
(async () => {
  const results = [];
  const check = (name, got, want) => results.push({ name, ok: JSON.stringify(got) === JSON.stringify(want), got, want });

  // Wait for app.js to open storage and load the exercise library.
  for (let n = 0; !Object.keys(library).length && n < 100; n++) await new Promise(r => setTimeout(r, 50));
  check('exercise library loads', Object.keys(library).length > 200, true);
  // Use defaults, not this device's saved choices. In memory only: nothing is saved.
  db.meta = {};

  const item = (ex, w, extra = {}) => ({ ex, unit: exercise(ex).unit, side: exercise(ex).side, sets: [{ v: 5, w, done: false }, { v: 5, w, done: false }], ...extra });
  const steps = i => warmups(i).map(x => (x.done ? '✓' : '') + (x.bar ? 'bar' : show(x.w, i.lb)) + '×' + x.v).join(' ');

  /* ---------- Warm-ups ---------- */
  check('warm-up: squat 100 kg', steps(item('back-squat', 100)), 'bar×10 40×5 60×3 80×2');
  check('warm-up: deadlift starts from the floor', steps(item('deadlift', 140)), '55×5 85×3 112.5×2');
  check('warm-up: trap bar deadlift', steps(item('trap-bar-deadlift', 140)), '55×5 85×3 112.5×2');
  check('warm-up: bench 60 kg', steps(item('bench-press', 60)), 'bar×10 25×5 35×3 47.5×2');
  check('warm-up: light bench drops close steps', steps(item('bench-press', 40)), 'bar×10 25×3 32.5×2');
  check('warm-up: none when working with the empty bar', steps(item('bench-press', 20)), '');
  check('warm-up: squat 225 lb', steps(item('back-squat', toKg(225, true), { lb: true })), 'bar×10 90×5 135×3 180×2');
  check('warm-up: none without a working weight', steps(item('back-squat', null)), '');
  check('warm-up: none for arms', steps(item('curl-7s', 30)), '');
  check('warm-up: none for one-leg lifts', steps(item('reverse-lunge', 60)), '');
  check('warm-up: none for dumbbells', steps(item('db-bench-press', 30)), '');
  check('warm-up: plan can turn it off', steps(item('back-squat', 100, { warmup: false })), '');
  check('warm-up: plan can turn it on', steps(item('db-bench-press', 30, { warmup: true })).length > 0, true);
  check('warm-up: logged steps stay, the rest follow the weight', steps(item('back-squat', 120, { warm: [{ w: 20, v: 10, bar: true }, { w: 40, v: 5 }] })), '✓bar×10 ✓40×5 72.5×3 95×2');
  check('warm-up: bar shows once after switching kg to lb', steps(item('back-squat', 100, { lb: true, warm: [{ w: 20, v: 10, bar: true }] })).split(' ').filter(s => s.includes('bar')).length, 1);
  check('warm-ups never count as work sets', doneSets(item('back-squat', 100, { warm: [{ w: 20, v: 10, bar: true }] })).length, 0);

  /* ---------- Plates ---------- */
  check('plates: bench 60 kg', perSide(item('bench-press', 60), 60), '20 per side');
  check('plates: squat 100 kg', perSide(item('back-squat', 100), 100), '25 + 15 per side');
  check('plates: squat 102.5 kg', perSide(item('back-squat', 102.5), 102.5), '25 + 15 + 1.25 per side');
  check('plates: trap bar 140 kg', perSide(item('trap-bar-deadlift', 140), 140), '25 + 25 + 5 + 2.5 per side');
  check('plates: squat 225 lb', perSide(item('back-squat', toKg(225, true), { lb: true }), toKg(225, true)), '45 + 45 per side');
  check('plates: bench 135 lb', perSide(item('bench-press', toKg(135, true), { lb: true }), toKg(135, true)), '45 per side');
  check('plates: empty bar', perSide(item('bench-press', 20), 20), 'Empty bar');
  check('plates: says when a weight cannot be loaded exactly', perSide(item('bench-press', 61), 61), '20 per side, 1 kg short');
  check('plates: none for dumbbells', perSide(item('db-bench-press', 30), 30), '');
  check('plates: none below the bar', perSide(item('bench-press', 15), 15), '');

  /* ---------- Rest timer ---------- */
  check('rest: squat 3:00', restFor(item('back-squat', 100)), 180);
  check('rest: bench 2:00', restFor(item('bench-press', 60)), 120);
  check('rest: face pull 0:45', restFor(item('face-pull', 20)), 45);
  check('rest: plan note wins', restFor(item('face-pull', 20, { note: 'Rest 75 s' })), 75);
  check('rest: none in prep', restFor(item('back-squat', 100, { part: 'Prep' })), 0);
  check('rest: unknown exercise gets 1:00', restFor(item('not-an-exercise', 10)), 60);
  const ss = { items: [{ ss: 'A1', sets: [{ done: true }] }, { ss: 'A2', sets: [{ done: false }] }] };
  check('rest: none between superset pairs', midSuperset(ss, ss.items[0]), true);
  check('rest: after the last of a superset', midSuperset(ss, ss.items[1]), false);

  /* ---------- Weights and text ---------- */
  check('kg to lb and back', show(toKg(135, true), true), 135);
  check('snap to loadable lb', show(snap(toKg(133, true), true), true), 135);
  check('snap to loadable kg', snap(61.2, false), 60);
  check('sets text', setsText([{ v: 5, w: 100 }, { v: 5, w: 100 }, { v: 3, w: 105 }], { unit: 'reps' }), '2×5 at 100 kg, 3 at 105 kg');
  check('clock', clock(150), '2:30');
  check('American spelling in the set editor', editor({ unit: 'm', sets: [] }, { v: 20 }, 0).includes('Meters'), true);
  check('escape typed text', esc('<b>"x"</b>'), '&lt;b&gt;&quot;x&quot;&lt;/b&gt;');

  /* ---------- Your own exercises ---------- */
  check('own exercises: every unit on offer works in the set editor', UNITS.every(([u, t]) => editor({ unit: u, sets: [] }, { v: 1 }, 0).includes(u === 'reps' ? 'Reps' : t)), true);
  check('own exercises: sides match the library', SIDES.map(x => x[0]).filter(Boolean).every(sd => Object.values(library).some(e => e.side === sd)), true);

  /* ---------- Progress ---------- */
  const rr = (t, id) => { const r = readRaw(t, id); return r && [r.w == null ? null : round(r.w, 1), r.v, r.s]; };
  check('notes: 3x5 at 100 kg', rr('3x5 at 100 kg'), [100, 5, null]);
  check('notes: 225 lb x 3', rr('225 lb x 3'), [102.1, 3, null]);
  check('notes: 5 @ 100kg', rr('5 @ 100kg'), [100, 5, null]);
  check('notes: 3×8 with 22.5kg', rr('3×8 with 22.5kg'), [22.5, 8, null]);
  check('notes: heaviest of several, with its own reps', rr('3x5 100kg, 1x3 110kg'), [110, 3, null]);
  check('notes: kg right before x2', rr('BSS 3x8 @27.5kgx2'), [27.5, 8, null]);
  check('notes: a bare @ weight is kg', rr('SL DB RDL 3x6 @20 opp hand'), [20, 6, null]);
  check('notes: @x2 is one in each hand, not reps', rr('BSS 3x6/leg @12.5x2 // @15x2 // @15x2'), [15, 6, null]);
  check('notes: reps from the heaviest part', rr('Keiser Seated Knee Extension @39 x10 // @32 x12 // @25 x15 // @11 x30 (failure)'), [39, 10, null]);
  check('notes: capital X is sets', rr('BSS @20x2 x8/leg // @25x2 x8/leg X2'), [25, 8, null]);
  check('notes: x2 after a weight is sets', rr('Lat pulldowns 3x8 @32 // @41 x2'), [41, 8, null]);
  check('notes: a bare @ weight takes the unit of the note', rr('4x8 @135lbs // @185lbs // @205 X2 // x6 @225'), [102.1, 6, null]);
  check('notes: med balls are lb unless written', [rr('Med Ball slams (explosive) 3x10 @15', 'med-ball-slam'), rr('SL RDL ball-drop 3x8 @5kg ball', 'med-ball-slam')], [[6.8, 10, null], [5, 8, null]]);
  check('notes: @40s is a weight, not seconds', rr('small barbell row @40s 10, supine grip @40s x10'), [40, 10, null]);
  check('notes: @2x12kg is 12 kg', rr('slider rev lunge @2x12kg 3x10B'), [12, 10, null]);
  check('notes: reps per arm or leg, or first in the note', [rr('20 face pulls /arm'), rr('sl full rom knee extension 10 /leg')], [[null, 20, null], [null, 10, null]]);
  check('notes: 3x45s plank', rr('3x45s'), [null, 45, 45]);
  check('notes: nothing clear', rr('felt strong today'), null);
  check('notes: a number without a unit is not a weight', rr('100x5')[0], null);

  // Made-up workouts, in memory only, then the real ones are put back.
  const realSessions = db.sessions;
  const ses = (id, date, items) => ({ id, date, status: 'done', items });
  db.sessions = {
    a: ses('a', '2026-10-01', [{ ex: 'back-squat', raw: '3x5 at 95 kg' }]),
    b: ses('b', '2026-10-08', [{ ex: 'back-squat', raw: 'heavy singles, 3 of them' }, { ex: 'back-squat', raw: 'felt good' }, { ex: 'back-squat', raw: 'warmup bw x10' }]),
    c: ses('c', '2026-11-01', [{ ex: 'back-squat', unit: 'reps', sets: [{ v: 5, w: 100, done: true }, { v: 3, w: 105, done: true }, { v: 5, w: 110, done: false }] }]),
    d: ses('d', '2026-12-01', [{ ex: 'back-squat', unit: 'reps', test: true, sets: [{ v: 1, w: 130, done: true }] }])
  };
  const pr = progress('back-squat');
  check('progress: one point per workout, oldest first', pr.pts.map(p => [p.date, p.y, p.v, p.fromText]), [['2026-10-01', 95, 5, true], ['2026-11-01', 105, 3, false], ['2026-12-01', 130, 1, false]]);
  check('progress: unclear notes are listed, not guessed; no numbers or bodyweight are not unclear', pr.unread.map(u => u.text), ['heavy singles, 3 of them']);
  check('progress: tests are kept for comparing', pr.tests.length, 1);
  check('progress: headline', /Heaviest set: 130 kg × 1.*Up 35 kg since Oct 1/.test(progressBlock('back-squat')), true);
  check('progress: chart draws hollow dots for notes', (progressBlock('back-squat').match(/class="hollow"/g) || []).length, 1);
  db.sessions = { e: ses('e', '2026-11-01', [{ ex: 'plank', unit: 's', sets: [{ v: 45, done: true }] }]), f: ses('f', '2026-11-08', [{ ex: 'plank', unit: 's', sets: [{ v: 60, done: true }] }]) };
  check('progress: timed holds chart seconds', progress('plank').pts.map(p => p.y), [45, 60]);
  db.sessions = {
    l: ses('l', '2026-11-01', [{ ex: 'pogo', raw: '50 pogos' }, { ex: 'triangle-stretch', raw: '2x45s' }, { ex: 'preacher-curl', also: ['biceps-curl'], raw: 'preacher curls 12 @32; alt biceps curl 6ea @12.5' }]),
    m: ses('m', '2026-11-08', [{ ex: 'pogo', raw: '60 pogos' }, { ex: 'triangle-stretch', raw: '2x60s' }, { ex: 'preacher-curl', raw: 'preacher curls 10 @36' }])
  };
  check('progress: no chart for reps-only work or stretches', [progressBlock('pogo'), progressBlock('triangle-stretch')], ['', '']);
  check('progress: a shared note charts only its first exercise', [progress('preacher-curl').pts.map(p => p.y), progress('biceps-curl').pts.length], [[32, 36], 0]);
  check('progress: lifts you load still chart', progressBlock('preacher-curl').includes('<svg'), true);
  /* ---------- Bests and max sets ---------- */
  const sq5 = (w, v, extra = {}) => ({ v, w, done: true, ...extra });
  db.sessions = {
    g: ses('g', '2026-09-01', [{ ex: 'back-squat', unit: 'reps', sets: [sq5(100, 5), sq5(100, 5), { v: 5, w: 120, done: false }] }]),
    h: ses('h', '2026-09-08', [{ ex: 'back-squat', unit: 'reps', warm: [{ w: 140, v: 1 }], sets: [sq5(110, 3), sq5(95, 8)] }]),
    i: ses('i', '2026-09-15', [{ ex: 'back-squat', unit: 'reps', sets: [sq5(100, 5), sq5(80, 12, { max: true })] }, { ex: 'back-squat', raw: '1x1 at 200 kg' }]),
    j: ses('j', '2026-09-22', [{ ex: 'chin-up', unit: 'reps', sets: [sq5(null, 9, { max: true }), sq5(null, 11, { max: true })] }])
  };
  const bs = bests('back-squat');
  check('bests: e1rm', [e1rm(100, 5), e1rm(140, 1), e1rm(60, 12), e1rm(null, 5)], [116.67, 140, null, null]);
  check('bests: heaviest for each rep count, repeats dropped', bs.reps.map(r => [r.n, r.set.w, r.set.v, r.set.date]), [[3, 110, 3, '2026-09-08'], [5, 100, 5, '2026-09-01'], [8, 95, 8, '2026-09-08'], [10, 80, 12, '2026-09-15']]);
  check('bests: ties go to the first time', bs.reps[1].set.date, '2026-09-01');
  check('bests: estimated 1-rep max', [round(bs.est.e, 1), bs.est.w, bs.est.v], [121, 110, 3]);
  check('bests: notes and warm-ups and unlogged sets are not bests', bs.reps.some(r => r.set.w >= 120), false);
  check('bests: max sets listed with the best', [bs.maxes.length, bs.best.v], [1, 12]);
  const cb = bests('chin-up');
  check('max sets: bodyweight, newest first, most reps is best', [cb.maxes.map(x => x.v), cb.best.v, cb.reps.length, cb.est], [[9, 11], 11, 0, null]);
  check('bests: screen shows both tables', ['Bests', 'Estimated 1-rep max', '121 kg', 'Max sets', '80 kg × 12'].every(t => bestsBlock('back-squat').includes(t)), true);
  db.sessions.k = ses('k', '2026-09-29', [{ ex: 'back-squat', unit: 'reps', lb: true, sets: [sq5(toKg(225, true), 5)] }]);
  check('bests: lb display from the latest workout', /225 lb/.test(bestsBlock('back-squat')), true);
  check('bests: nothing for exercises never logged', bestsBlock('plank'), '');
  db.sessions = realSessions;
  check('progress: real workouts put back', db.sessions === realSessions, true);

  /* ---------- Edit list ---------- */
  const order = l => l.map(x => x.ex + (x.part ? ':' + x.part : '')).join(' ');
  const list = () => [{ ex: 'a', part: 'Warm-up' }, { ex: 'b', part: 'Main' }, { ex: 'c', part: 'Main' }, { ex: 'd', part: 'Main' }];
  let l = list(); moveItem(l, 2, -1); check('edit: move up', order(l), 'a:Warm-up c:Main b:Main d:Main');
  l = list(); moveItem(l, 2, 1); check('edit: move down', order(l), 'a:Warm-up b:Main d:Main c:Main');
  l = list(); moveItem(l, 1, -1); check('edit: moving up out of a part joins the part above first', order(l), 'a:Warm-up b:Warm-up c:Main d:Main');
  l = list(); moveItem(l, 1, -1); moveItem(l, 1, -1); check('edit: then moves within it', order(l), 'b:Warm-up a:Warm-up c:Main d:Main');
  l = list(); check('edit: the first cannot move up', [moveItem(l, 0, -1), order(l)], [false, order(list())]);
  l = list(); check('edit: the last cannot move down', moveItem(l, 3, 1), false);
  const logged = { ex: 'back-squat', unit: 'reps', sets: [{ v: 5, w: 100, done: true }] }; l = [{ ex: 'x', unit: 'reps', sets: [] }, logged]; moveItem(l, 1, -1);
  check('edit: logged sets move with their exercise', l[0] === logged && l[0].sets[0].done, true);
  // Dragging: the screen order of headings ({ part }) and rows ({ n }) becomes the new list.
  const P = part => ({ part }), N = n => ({ n });
  check('drag: drop lower in the same part', order(placeItems(list(), [P('Warm-up'), N(0), P('Main'), N(2), N(3), N(1)])), 'a:Warm-up c:Main d:Main b:Main');
  check('drag: drop below a heading joins that part', order(placeItems(list(), [P('Warm-up'), N(0), N(3), P('Main'), N(1), N(2)])), 'a:Warm-up d:Warm-up b:Main c:Main');
  check('drag: drop at the top', order(placeItems(list(), [P('Warm-up'), N(2), N(0), P('Main'), N(1), N(3)])), 'c:Warm-up a:Warm-up b:Main d:Main');
  check('drag: nothing lost if the screen is out of step', order(placeItems(list(), [P('Main'), N(1), N(2)])), order(list()));
  l = [logged, { ex: 'x', unit: 'reps', sets: [] }]; l = placeItems(l, [P(''), N(1), N(0)]);
  check('drag: logged sets move with their exercise', l[1] === logged && l[1].sets[0].done, true);
  check('drag: every row has a grip, and there are no Up or Down buttons', [(arrangeList({ items: list().map(i => ({ ...i, unit: 'reps', sets: [] })) }).match(/class="grip"/g) || []).length, /data-act="ex-move"/.test(arrangeList({ items: list().map(i => ({ ...i, unit: 'reps', sets: [] })) }))], [4, false]);
  check('edit: no Swap once sets are logged', arrangeRow({ items: [logged] }, logged).includes('data-act="ex-swap"'), false);

  /* ---------- Max sets ---------- */
  const chin = sets => ({ ex: 'chin-up', unit: 'reps', side: '', bw: true, sets }); // bw: no weight from this device's history
  const plan5 = () => chin([3, 3, 3, 3, 3].map(v => ({ v, w: null })));
  let ci = plan5(); ci.sets = ci.sets.slice(0, 3); withMax(ci, 'first');
  check('max: plan a max set, then 3×3', setsText(ci.sets, ci), 'max, 3×3');
  check('max: it is found again as first', [splitMax(ci).at, splitMax(ci).work.length], ['first', 3]);
  ci = plan5(); withMax(ci, 'last'); check('max: or last', setsText(ci.sets, ci), '5×3, max');
  withMax(ci, ''); check('max: and taken off', setsText(ci.sets, ci), '5×3');
  check('max: 3×max stays one group of max sets', splitMax(chin([{ v: null }, { v: null }, { v: null }])).at, '');
  check('max: none for timed holds', splitMax({ unit: 's', sets: [{ v: null }, { v: 30 }] }).at, '');
  ci = plan5(); ci.sets = ci.sets.slice(0, 3); withMax(ci, 'first');
  const logIt = itemFrom(ci);
  check('max: the workout knows which set is max', logIt.sets.map(x => !!x.max), [true, false, false, false]);
  logIt.sets.forEach((x, n) => { x.done = true; if (n === 0) x.v = 7; });
  check('max: logged reps are kept and marked', setsText(doneSets(logIt), logIt), '7 (max), 3×3');
  const cf = itemFrom(ci); changeSet(cf, 0, 'v', 6); check('max: reps on a max set never carry to the others', cf.sets.map(x => x.v), [6, 3, 3, 3]);
  const cf2 = itemFrom(ci); changeSet(cf2, 1, 'v', 4); check('max: a change to a work set skips the max set', cf2.sets.map(x => x.v), [null, 4, 4, 4]);
  /* ---------- Carrying a change forward ---------- */
  const blank5 = unit => ({ ex: 'shuttle-5-10-5', unit, side: '', sets: Array.from({ length: 5 }, () => ({ v: null, w: null, done: false })) });
  let sh = blank5('s'); changeSet(sh, 0, 'v', 5.2); check('carry: one shuttle time does not fill in the others', sh.sets.map(x => x.v), [5.2, null, null, null, null]);
  sh = blank5('cm'); changeSet(sh, 1, 'v', 48); check('carry: nor a jump in cm', sh.sets.map(x => x.v), [null, 48, null, null, null]);
  const plank = { ex: 'plank', unit: 's', side: '', sets: [30, 30, 30].map(v => ({ v, w: null, done: false })) }; changeSet(plank, 0, 'v', 40);
  check('carry: a planned hold still carries', plank.sets.map(x => x.v), [40, 40, 40]);
  const sq = { ex: 'back-squat', unit: 'reps', side: '', sets: [5, 5, 5].map(v => ({ v, w: 100, done: false })) }; changeSet(sq, 0, 'w', 102.5); changeSet(sq, 0, 'v', 4);
  check('carry: weights and reps still carry', sq.sets.map(x => [x.w, x.v]), [[102.5, 4], [102.5, 4], [102.5, 4]]);
  const blankW = { ex: 'goblet-squat', unit: 'reps', side: '', sets: [8, 8].map(v => ({ v, w: null, done: false })) }; changeSet(blankW, 0, 'w', 24);
  check('carry: a first weight still fills in the rest', blankW.sets.map(x => x.w), [24, 24]);
  check('max: old sets with reps are not max', isMax({ v: 5 }, { unit: 'reps' }), false);

  /* ---------- Backups (only files that are refused, so nothing is written) ---------- */
  const toastText = () => $('#toast').textContent;
  await importData('not json'); check('backup: refuses a file that is not JSON', toastText(), 'That file isn’t a training file.');
  await importData(JSON.stringify({ app: 'training-log', format: 1, plan: [], exercises: [], sessions: [{ id: 's-x', date: '2026-01-01', items: [{ ex: 'back-squat', sets: [], warm: [{ w: '<img>', v: 5 }] }] }] }));
  check('backup: refuses damaged warm-ups', toastText(), 'That file is damaged, so nothing was changed.');

  const bad = results.filter(r => !r.ok);
  $('#result').textContent = bad.length ? `${bad.length} of ${results.length} checks failed` : `All ${results.length} checks passed`;
  $('#result').className = bad.length ? 'fail' : 'pass';
  $('#list').innerHTML = [...bad, ...results.filter(r => r.ok)].map(r => `<li class="${r.ok ? 'pass' : 'fail'}">${r.ok ? '✓' : '✗'} ${esc(r.name)}${r.ok ? '' : ` <code>got ${esc(JSON.stringify(r.got))}, want ${esc(JSON.stringify(r.want))}</code>`}</li>`).join('');
  document.title = $('#result').textContent;
})();
