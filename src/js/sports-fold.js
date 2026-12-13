/* Fleet tables on tablets and phones: fold secondary columns into others so no table
   scrolls sideways (approved 12/9/2026, gallery "Fleet tables on phones").

   Each rule names a table by its wrap and its columns by header text. Below the rule's
   width, a "moved" column shows as a small line under another column's cell, "merged"
   columns stack as lines in one column, and "hidden" columns step out. Above it, the
   table is unchanged. The page scripts render tables as before; this file watches for
   new rows and folds them, so it needs no change in any page script.

   Column spec: header text the column starts with ("Last Game"), alternatives split by
   "|", "~" for "contains", "#2" for the second match. A moved column may name its own,
   narrower width (under: [src, dst, all, label, 640]): it moves only below that; a sixth
   item limits it to tables with that column. ".name" matches a header by class instead of text. */
(function () {
  var RULES = [
    // Standings: Last Game under the team (13 sites); European soccer also puts the league there
    { sel: '#zdStandingsTable', at: 1100, under: [['League', 'Club'], ['Last Match', 'Club']] },
    { sel: '[id$="StandingsTable"]', at: 1100, under: [['Last Game|Last Match', 'Team|Club|Country']] },
    // Team Summary: the date and Last Game under the season
    { sel: '#tsTableWrap', at: 1100, under: [['Date|Week', 'Season'], ['Last Game|Last Match', 'Season']] },
    // NCAAM/NCAAW March Madness: the record (race) or region and results (bracket) under the team, from
    // 1300px, and on phones the race's rating too; names wrapping below 1500 (school names run long)
    { sel: '#mmWrap', at: 1300, under: [['W-L', 'Team'], ['Region', 'Team'], ['Results', 'Team'], ['Rating', 'Team', false, 'Rating', 640, 'W-L']], names: 1500 },
    // Playoff odds, CFP, World Cup odds: the series results under the team
    { sel: '#poWrap, #wcOddsWrap', at: 1100, under: [['Results', 'Team|Country']], names: 640 },
    // League history, gold/silver/bronze: one Podium column
    { sel: '#historyTableWrap', at: 1300, when: has('Gold'),
      merge: { cols: ['Gold', 'Silver', 'Bronze'], labels: ['🥇', '🥈', '🥉'], head: 'Podium' }, hideAfter: 'Silver', names: 640 },
    { sel: '#historyTableWrap', at: 1300, when: has('3rd Place'),
      merge: { cols: ['Champion', 'Runner-Up', '3rd Place'], labels: ['1st', '2nd', '3rd'], head: 'Podium' }, hideAfter: 'Runner-Up', names: 640 },
    // NCAAM/NCAAW: the runner-up and the other two Final Four teams under the champion
    { sel: '#historyTableWrap', at: 1300, when: has('Final Four'),
      under: [['Runner-Up', 'Champion'], ['Final Four', 'Champion', false, 'Final Four']], hideAfter: 'Runner-Up', names: 1500 },
    // League history, champion and runner-up: the runner-up under the champion, its stats out
    { sel: '#historyTableWrap', at: 1300, under: [['Runner-Up', 'Champion']], hideAfter: 'Runner-Up', names: 640 },
    // League history lists: the right-hand team (runner-up, or champion in the runner-up lists) under the
    // left-hand one, its rating and both records out; on phones, a rating that isn't the list's sort
    // column (matchup lists, the playoff leap's from-to) under the team too, and the score or series under the season
    { sel: '#historyRankTableWrap', at: 1100, names: 640, hide: ['.col-ru', 'W-L'],
      under: [['.col-ru', '.col-champ'], ['Rating', '.col-champ', false, 'Rating', 640, 'Quality'],
              ['Rating', '.col-champ', false, 'Rating', 640, 'Pred. Diff'], ['Rating', 'Champion', false, '', 640, 'Rating Increase'],
              ['Score|Series', 'Season', false, '', 640]] },
    // NCAAM/NCAAW Matchups: the same, from 1300px, names wrapping below 1500 (school names run long)
    { sel: '[data-model] #dmWrap', at: 1300, under: [['Juice', 'Matchup', false, 'Juice'], ['~Odds (W/L)', '~ pick', true]], names: 1500 },
    // Matchups: Juice under the matchup, the odds under the pick
    { sel: '#dmWrap, #wmWrap', at: 1100, under: [['Juice', 'Matchup', false, 'Juice'], ['~Odds (W/L)', '~ pick', true]] },
    // GOAT seasons: league/conference under the club
    { sel: '#goatTableWrap', at: 640, under: [['League|Conf', 'Club|Team|Country']] },
    // Tennis Champions: a line per Slam
    { sel: '#tournamentTableMWrap, #tournamentTableWWrap', at: 1100,
      merge: { cols: ['~Australian Open', '~French Open', '~Wimbledon', '~US Open'], labels: ['AO', 'FO', 'W', 'USO'], head: 'Champions' } },
    // The Challenge champions: all four finalists stacked
    { sel: '#championsTableWrap', at: 1100, names: 1100,
      merge: { cols: ["Men's Champion", "Women's Champion", "Men's Runner-Up", "Women's Runner-Up"], labels: ['🥇♂', '🥇♀', '🥈♂', '🥈♀'], head: 'Finalists' } },
    // Sports hub
    { sel: '#city-droughts .sport-table-wrap', at: 1100, under: [['Previous Championship', 'City']], hide: ['Season-Years'], names: 1100 },
    { sel: '#goat-table .sport-table-wrap', at: 1100, under: [['Top Window', 'City']], hide: ['Year'], names: 1100 },
    { sel: '#cross-sport-rankings .sport-table-wrap', at: 640, names: 640 },
    // The Challenge GOAT: seasons and finals under the player
    { sel: '#goatTableM, #goatTableF', at: 640, under: [['Sn', 'Player', false, 'Sn'], ['Finals', 'Player', false, 'Finals']], names: 640 },
    // The Challenge standings: names wrap
    { sel: '#standingsTableM, #standingsTableF', at: 1100, names: 1100 }
  ];

  function has(text) {
    return function (heads) { return heads.some(function (h) { return h.indexOf(text) === 0; }); };
  }
  function norm(el) { return el.textContent.replace(/\s+/g, ' ').trim(); }

  // indexes of the columns a spec names (all of them when all is set, else the first)
  function find(heads, spec, all, ths) {
    var parts = spec.split('#'), nth = +parts[1] || 1, alts = parts[0].split('|'), out = [];
    for (var a = 0; a < alts.length && !out.length; a++) {
      var t = alts[a], k = 0;
      for (var i = 0; i < heads.length; i++) {
        var hit = t.charAt(0) === '.' ? !!(ths && ths[i].classList.contains(t.slice(1)))
          : t.charAt(0) === '~' ? heads[i].indexOf(t.slice(1)) >= 0 : heads[i].indexOf(t) === 0;
        if (hit && (all || ++k === nth)) { out.push(i); if (!all) break; }
      }
    }
    return out;
  }

  function sub(cell, cls, label) {
    var d = document.createElement('div');
    d.className = 'fold-sub ' + cls + (cell.classList.contains('col-hide-mobile') ? ' col-hide-mobile' : '');
    d.innerHTML = (label ? '<span class="fold-lab">' + label + '</span>' : '') + cell.innerHTML;
    return d;
  }

  function fold(table, rule) {
    var hr = table.tHead && table.tHead.rows;
    if (!hr || !hr.length) return;
    var ths = [].slice.call(hr[hr.length - 1].cells), heads = ths.map(norm);
    if (rule.when && !rule.when(heads)) return false;
    var moves = [], gone = [], merge = null, narrow = {};
    (rule.under || []).forEach(function (u) {
      var dst = find(heads, u[1], false, ths)[0];
      if (dst == null || (u[5] && !has(u[5])(heads))) return;
      find(heads, u[0], u[2], ths).forEach(function (s) { moves.push([s, dst, u[3], u[4]]); gone.push(s); if (u[4]) narrow[s] = u[4]; });
    });
    var hidden = [];
    (rule.hide || []).forEach(function (h) { hidden = hidden.concat(find(heads, h, true, ths)); });
    if (rule.hideAfter) {
      var from = find(heads, rule.hideAfter)[0];
      if (from != null) for (var i = from + 1; i < ths.length; i++) hidden.push(i);
    }
    if (rule.merge) {
      merge = rule.merge.cols.map(function (c) { return find(heads, c)[0]; });
      if (merge.some(function (i) { return i == null; })) merge = null;
      else gone = gone.concat(merge.slice(1));
    }
    var headRow = hr[hr.length - 1];
    if (!headRow.dataset.fold) {
      headRow.dataset.fold = '1';
      gone.forEach(function (i) { ths[i].classList.add(narrow[i] ? 'fold-src-' + narrow[i] : 'fold-src'); });
      hidden.forEach(function (i) { ths[i].classList.add('fold-hide'); });
      if (merge) {
        var th = ths[merge[0]];
        th.innerHTML = '<span class="fold-wide">' + th.innerHTML + '</span><span class="fold-narrow">' + rule.merge.head + '</span>';
      }
    }
    var rows = table.tBodies.length ? [].slice.call(table.tBodies[0].rows) : [];
    for (var b = 1; b < table.tBodies.length; b++) rows = rows.concat([].slice.call(table.tBodies[b].rows));
    rows.forEach(function (r) {
      // cells by the column they start in; a row may stop short of the header (a World Cup
      // year with no third-place match) or span columns with a placeholder
      if (r.dataset.fold) return;
      var c = {}, pos = 0;
      [].forEach.call(r.cells, function (x) { x._foldSpan = [pos, pos + x.colSpan]; c[pos] = x; pos += x.colSpan; });
      if (pos > ths.length) return;
      r.dataset.fold = '1';
      moves.forEach(function (m) { if (c[m[0]] && c[m[1]]) c[m[1]].appendChild(sub(c[m[0]], 'fold-under' + (m[3] ? ' fold-sub-' + m[3] : ''), m[2])); });
      if (merge && c[merge[0]]) {
        var first = c[merge[0]];
        first.insertAdjacentHTML('afterbegin', '<span class="fold-lab">' + rule.merge.labels[0] + '</span>');
        merge.slice(1).forEach(function (i, j) { if (c[i]) first.appendChild(sub(c[i], 'fold-line', rule.merge.labels[j + 1])); });
      }
      var out = {};
      gone.forEach(function (i) { out[i] = narrow[i] ? 'fold-src-' + narrow[i] : 'fold-src'; });
      hidden.forEach(function (i) { out[i] = out[i] || 'fold-hide'; });
      [].forEach.call(r.cells, function (x) {
        var cls = null;
        for (var i = x._foldSpan[0]; i < x._foldSpan[1]; i++) { if (!out[i]) return; cls = out[i]; }
        x.classList.add(cls);
      });
    });
    return true;
  }

  // Cells may wrap on tablets and phones, but only at spaces: a season (2025-26), record
  // (26-4-4) or name (Saint-Germain) never splits at its hyphen
  var HYPHENED = /\S+-\S+/g;
  function keepHyphens(root) {
    var tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = [], n;
    while ((n = tw.nextNode())) {
      if (n.nodeValue.indexOf('-') > 0 && !n.parentElement.closest('.nobr, [class*="tag"]')) nodes.push(n);   // badges keep their own wrapping
    }
    nodes.forEach(function (t) {
      var text = t.nodeValue;
      HYPHENED.lastIndex = 0;
      if (!HYPHENED.test(text)) return;
      var frag = document.createDocumentFragment(), last = 0;
      text.replace(HYPHENED, function (m, at) {
        if (at > last) frag.appendChild(document.createTextNode(text.slice(last, at)));
        var sp = document.createElement('span');
        sp.className = 'nobr';
        sp.textContent = m;
        frag.appendChild(sp);
        last = at + m.length;
      });
      if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
      t.parentNode.replaceChild(frag, t);
    });
  }
  function nobr() {
    [].forEach.call(document.querySelectorAll('.sport-table tr:not([data-nobr])'), function (r) {
      r.setAttribute('data-nobr', '1');
      keepHyphens(r);
    });
  }

  function run() {
    nobr();
    RULES.forEach(function (rule) {
      [].forEach.call(document.querySelectorAll(rule.sel), function (wrap) {
        if (wrap.dataset.foldRule && wrap.dataset.foldRule !== String(RULES.indexOf(rule))) return;
        [].forEach.call(wrap.querySelectorAll('table'), function (t) {
          if (fold(t, rule) === false) return;
          wrap.dataset.foldRule = String(RULES.indexOf(rule));
          wrap.classList.add('fold-at-' + rule.at);
          if (rule.names) wrap.classList.add('fold-names-' + rule.names);
        });
      });
    });
  }

  var queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () { queued = false; run(); });
  }
  function start() {
    run();
    new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
