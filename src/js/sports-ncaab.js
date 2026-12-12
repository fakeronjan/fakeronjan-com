// College basketball: /ncaam (KENYON) and /ncaaw (HOLDSCLAW) share this file; each page's
// data-source names its repo. Standings + Team Summary, ported from sports-ncaafb.js (SALAAM),
// with a conference dropdown instead of pills (31-33 conferences a season).
// Data tables arrive as {cols, rows} (field names once, rows as arrays); rowsOf() zips them back.
(function () {
  var page = document.getElementById("sportPage");
  var BASE = page.dataset.source + "/data";

  // Rating scale, per page (data-scale on #sportPage): default = the model note's "elite", cap
  // above the all-time best, like every fleet page (NCAAM 20/48, NCAAW 35/60)
  var SCALE = (page.dataset.scale || "20,48").split(",").map(Number);
  var BAR_D = SCALE[0], BAR_CAP = SCALE[1];
  var ALL = "all";

  var state = {
    seasonsIndex: null,
    disruptedSeasons: {},
    season: null,          // seasons/<year>.json: {season, snapshots: [{date, label}]}
    snapCache: {},         // "year/date" -> [team rows]
    prevSeasonFinal: null, // {slug: rank} from the prior season's last snapshot
    standingsConf: ALL,
    teamsIndex: null,
    nameToSlug: {},
    teamCache: {},         // slug -> teams/<slug>.json
    teamSeasonCache: {},   // "slug/year" -> rows
    tsConf: ALL,
    tsView: "cross",
  };

  function rowsOf(d) {
    return d.rows.map(function (r) {
      var o = {};
      d.cols.forEach(function (c, i) { o[c] = r[i]; });
      return o;
    });
  }
  function getJson(path) {
    return fetch(BASE + path).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }

  // ── formatting helpers, as on the other fleet pages ──────────────────────

  function fmtDate(ds) {
    var d = new Date(ds + "T00:00:00");
    return (d.getUTCMonth() + 1) + "/" + d.getUTCDate() + "/" + d.getUTCFullYear();
  }

  function fmtRecordSmart(reg, playoff, fallback) {
    var top = fmtRecord(reg || fallback);
    var pm = playoff ? playoff.match(/^(\d+)-(\d+)$/) : null;
    var hasPlayoffs = pm && (parseInt(pm[1], 10) + parseInt(pm[2], 10) > 0);
    if (!hasPlayoffs) return top;
    return top + '<div class="sub-line">' + playoff + "</div>";
  }

  // Seasons are stored as the calendar year of the NCAA tournament (e.g. 2025 =
  // the 2024-25 season, which finished in April 2025). Display as "2024-25", like NBA/NHL.
  function fmtSeason(s) {
    var n = parseInt(s, 10);
    if (isNaN(n)) return s;
    var yy = String(n).slice(-2);
    return (n - 1) + "-" + yy;
  }

  function fmtRecord(rec) {
    if (!rec || rec === "-") return "0-0";
    var m = rec.match(/^(\d+)-(\d+)$/);
    if (!m) return rec;
    var w = parseInt(m[1], 10), l = parseInt(m[2], 10);
    if (w + l === 0) return rec;
    var pct = (w / (w + l)).toFixed(3).replace(/^0/, "");
    return rec + ' <span class="dim-pct">(' + pct + ")</span>";
  }

  // Conference name -> compact badge label, like SALAAM's CONF_SHORT (same abbreviations)
  var CONF_SHORT = { "Big Ten": "B1G", "Ind": "IND", "American": "AAC", "CUSA": "C-USA", "Sun Belt": "SBC" };
  function shortConf(c) { return CONF_SHORT[c] || c; }

  // Conference badge - gold+trophy when the team won that season's conference
  // title (the official regular-season title, shared on ties), plain pill otherwise.
  function confBadge(rawConf, isChamp) {
    if (!rawConf) return "";
    var conf = shortConf(rawConf);
    return isChamp
      ? '<span class="finish-badge finish-champion">' + conf + " 🏆</span>"
      : '<span class="finish-badge conf-pill">' + conf + "</span>";
  }

  // Tournament column: how far the team got (as of the snapshot) in the NCAA tournament, or in
  // the NIT (WNIT on the women's page: data-nit on #sportPage), in the fleet's finish-badge
  // styles. 👑 / 🥈 like SALAAM's CFP honors; the NIT title gets 🏆 like NBA's Cup.
  var NIT = page.dataset.nit || "NIT";
  var ROUND_LABEL = { F4: "Final 4\uFE0F\u20E3", E8: "Elite 8\uFE0F\u20E3", S16: "Sweet 16", R32: "R32", R64: "R64", FF: "First Four" };
  function tournamentBadge(code) {
    if (!code) return "";
    if (code === "CH") return '<span class="finish-badge finish-champion">NCAA 👑</span>';
    if (code === "RU") return '<span class="finish-badge finish-runner">NCAA 🥈</span>';
    if (code === "NIT-CH") return '<span class="finish-badge finish-champion">' + NIT + " 🏆</span>";
    if (code === "NIT-RU") return '<span class="finish-badge finish-runner">' + NIT + " 🥈</span>";
    if (code.indexOf("NIT-") === 0) {
      var r = code.slice(4);
      return '<span class="finish-badge finish-appearance">' + NIT + "-" + (r === "SF" ? "Semi" : r) + "</span>";
    }
    if (code === "F4") return '<span class="finish-badge finish-bronze">' + ROUND_LABEL.F4 + "</span>";   // bronze, after gold and silver
    if (ROUND_LABEL[code]) return '<span class="finish-badge finish-appearance">' + ROUND_LABEL[code] + "</span>";
    return "";
  }

  // Odds and projection cells, copied from the NBA page (fmtOddsPair, fmtProj, projBar)
  function oddsPct(v) {
    if (v == null) return "-";
    var x = v * 100;
    if (x <= 0) return "-";
    if (x < 0.5) return "&lt;1%";
    if (x >= 99.5 && x < 100) return "&gt;99%";
    return Math.round(x) + "%";
  }
  function fmtOddsPair(po, poRank, title, titleRank) {
    if (po == null && title == null) return "-";
    var sep = ' <span class="odds-sep">|</span> ';
    var rk = function (r) { return r == null ? "-" : r; };
    return '<div class="od-val">' + oddsPct(po) + sep + oddsPct(title) + '</div>' +
      '<div class="od-rank">' + rk(poRank) + sep + rk(titleRank) + "</div>";
  }
  function fmtProj(t) {
    if (!t.proj) return "-";
    var n = t.proj_games;
    return '<div class="od-val">' + t.proj[1] + "-" + (n - t.proj[1]) + "</div>" +
      projBar(t.proj, n, "wins");
  }
  function projBar(q, n, unit) {
    var pct = function (v) { return Math.max(0, Math.min(100, v / n * 100)); };
    var lo = pct(q[0]), hi = pct(q[2]), MIN = 26;
    var a = lo, b = hi;
    if (b - a < MIN) {
      var mid = (a + b) / 2;
      a = Math.max(0, Math.min(100 - MIN, mid - MIN / 2)); b = a + MIN;
    }
    var lab = function (x, v) { return '<span class="proj-lab" style="left:' + x.toFixed(2) + '%">' + v + "</span>"; };
    return '<div class="proj-wrap"><div class="proj-bar" aria-label="' + q[0] + " to " + q[2] + " " + unit + '">' +
      '<span class="proj-band" style="left:' + lo.toFixed(2) + "%;width:" + (hi - lo).toFixed(2) + '%"></span>' +
      '<span class="proj-med" style="left:calc(' + pct(q[1]).toFixed(2) + '% - 1px)"></span></div>' +
      '<div class="proj-labs">' + (q[0] === q[2] ? lab((lo + hi) / 2, q[0]) : lab(a, q[0]) + lab(b, q[2])) + "</div></div>";
  }
  var PROJ_TITLE = "Median record from simulating the rest of the regular season with current ratings. The bar shows the 10th to 90th percentile of wins.";
  var TOURNEY_ODDS_TITLE = "Probability of making the NCAA tournament, from simulating the rest of the season, the conference tournaments, and the selection committee with current ratings. Probability of winning the national championship, from simulating the rest of the season and the NCAA tournament with current ratings. League-wide probabilities sum to 100%.";

  function fmtOD(rating, rank) {
    if (rating == null) return '<span class="sport-dim-dash">-</span>';
    var r = rating.toFixed(2);
    if (rank == null) return '<div class="od-val">' + r + "</div>";
    return '<div class="od-val">' + r + '</div><div class="od-rank">' + rank + "</div>";
  }

  function fmtRankMove(rank, prevRank) {
    if (prevRank == null || prevRank === rank) return String(rank);
    var delta = prevRank - rank;
    var cls = delta > 0 ? "rank-move-up" : "rank-move-down";
    var arrow = delta > 0 ? "&#9650;" : "&#9660;";
    return rank + ' <span class="rank-move ' + cls + '">' + arrow + Math.abs(delta) + "</span>";
  }

  function barScale(ratings) {
    var m = 0;
    ratings.forEach(function (r) { m = Math.max(m, Math.abs(r || 0)); });
    return Math.min(BAR_CAP, Math.max(BAR_D, m));
  }

  function ratingBar(rating, scaleMax) {
    var S = scaleMax || BAR_D;
    var clipped = Math.max(-S, Math.min(S, rating));
    var widthPct = (Math.abs(clipped) / (2 * S)) * 100;
    var leftPct = clipped >= 0 ? 50 : 50 - widthPct;
    return (
      '<div class="rating-bar-wrap"><span class="rating-cell">' + rating.toFixed(2) + '</span>' +
      '<div class="rating-bar-track"><div class="rating-bar-center-line"></div>' +
      '<div class="rating-bar-fill ' + (rating >= 0 ? "bar-pos" : "bar-neg") + '" style="left:' +
      leftPct.toFixed(1) + '%;width:' + widthPct.toFixed(1) + '%"></div></div></div>'
    );
  }

  var LAST_MATCH_RE = /^([WL])\s+(\d+\s*-\s*\d+)\s+(vs\.?(?:\s*\(N\))?|@)\s+(.+)$/;

  function renderLastMatch(raw, season, isStale) {
    if (!raw) return "-";
    var rc = raw[0] === "W" ? "result-W" : raw[0] === "L" ? "result-L" : "";
    if (rc && isStale) rc += "-stale";
    var m = raw.match(LAST_MATCH_RE);
    if (!m) return '<span class="' + rc + '">' + raw + "</span>";
    var slug = state.nameToSlug[m[4].trim()];
    var oppHtml = slug
      ? '<span class="team-link linked" data-team-slug="' + slug + '" data-season="' + season + '">' + m[4] + "</span>"
      : m[4];
    return '<span class="' + rc + '">' + m[1] + " " + m[2] + " " + m[3] + " " + oppHtml + "</span>";
  }

  function seasonTag(season) {
    var info = state.disruptedSeasons[String(season)];
    if (!info) return "";
    return '<div class="season-tag-line"><span class="short-season-tag tag-' + (info.category || "labor") + '" title="' +
      info.note + '">' + info.tag.toUpperCase() + "</span></div>";
  }

  function updateDisruptedNote(elId, seasons) {
    var el = document.getElementById(elId);
    if (!el) return;
    var seen = {}, items = [];
    seasons.forEach(function (s) {
      var key = String(s), info = state.disruptedSeasons[key];
      if (seen[key] || !info) return;
      seen[key] = true;
      items.push('<li><span class="short-season-tag tag-' + (info.category || "labor") + '">' + info.tag.toUpperCase() + "</span>" + info.note + "</li>");
    });
    el.hidden = !items.length;
    el.innerHTML = items.length ? "<strong>Disrupted seasons in this view:</strong><ul>" + items.join("") + "</ul>" : "";
  }

  function showNote(id, on) {
    var el = document.getElementById(id);
    if (el) el.hidden = !on;
  }

  function buildPills(containerId, current, onSelect, options) {
    var wrap = document.getElementById(containerId);
    wrap.innerHTML = "";
    options.forEach(function (o) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "pill" + (o.value === current ? " active" : "");
      b.textContent = o.label;
      b.dataset.value = o.value;
      b.addEventListener("click", function () {
        wrap.querySelectorAll(".pill").forEach(function (x) { x.classList.remove("active"); });
        b.classList.add("active");
        onSelect(o.value);
      });
      wrap.appendChild(b);
    });
  }

  // Conference dropdown: "All conferences" plus the given conferences, A-Z.
  // Major conferences first, in SALAAM's order (ACC, Big Ten, Big 12, Pac-12, SEC, Big East), each
  // era's name beside its successor's; the rest A to Z below a divider. Only names in `confs` show.
  var MAJOR_CONFS = ["ACC", "Big Ten", "Big 12", "Big 8", "Pac-12", "Pac-10", "SEC", "Big East", "SWC"];

  function fillConfSelect(sel, confs, current) {
    var opt = function (c) { return '<option value="' + c + '">' + c + "</option>"; };
    var majors = MAJOR_CONFS.filter(function (c) { return confs.indexOf(c) !== -1; });
    var rest = confs.filter(function (c) { return MAJOR_CONFS.indexOf(c) === -1; })
      .sort(function (a, b) { return a.toLowerCase() < b.toLowerCase() ? -1 : 1; });
    var list = majors.concat(rest);
    sel.innerHTML = '<option value="' + ALL + '">All conferences</option>' + majors.map(opt).join("") +
      (majors.length && rest.length ? '<option disabled>──────────</option>' : "") + rest.map(opt).join("");
    sel.value = list.indexOf(current) !== -1 ? current : ALL;
    return sel.value;
  }

  // ── tabs and links ──────────────────────────────────────────────────

  function activateTab(tabName) {
    document.querySelectorAll(".sport-tab").forEach(function (b) { b.classList.remove("active"); });
    document.querySelectorAll(".sport-view").forEach(function (v) { v.hidden = true; v.classList.remove("active"); });
    var btn = document.querySelector('.sport-tab[data-tab="' + tabName + '"]');
    var view = document.getElementById(tabName);
    if (btn) btn.classList.add("active");
    if (view) { view.hidden = false; view.classList.add("active"); }
  }

  function seasonLinkClick(season) {
    if (!season) return;
    activateTab("standings");
    seasonSelect.value = season;
    loadSeason(Number(season)).then(function () { writeUrl(true); });
  }

  var TS_VIEW_OPTS = [
    { value: "cross", label: "All season summary" },
    { value: "single", label: "All games within one season" },
  ];
  function onTsView(v) {
    state.tsView = v;
    tsSeasonSelect.hidden = v !== "single";
    tsDateTypeSelect.hidden = v !== "cross";
    renderTeamTable();
    writeUrl();
  }

  function teamLinkClick(slug, season) {
    if (!slug) return;
    activateTab("team-summary");
    state.tsConf = ALL;
    tsConfSelect.value = ALL;
    populateTeamSelect();
    tsTeamSelect.value = slug;
    var wantSingle = season != null && season !== "";
    state.tsView = wantSingle ? "single" : "cross";
    buildPills("tsViewPills", state.tsView, onTsView, TS_VIEW_OPTS);
    tsSeasonSelect.hidden = !wantSingle;
    tsDateTypeSelect.hidden = wantSingle;
    loadTeam(slug, wantSingle ? String(season) : null).then(function () { writeUrl(true); });
  }

  function attachLinks(root) {
    root.querySelectorAll(".team-cell.linked, .team-link.linked").forEach(function (el) {
      if (window.TeamColors) TeamColors.decorate(el, "CBB");   // team-color circle
      el.addEventListener("click", function (e) {
        e.stopPropagation();
        teamLinkClick(el.dataset.teamSlug, el.dataset.season);
      });
    });
    root.querySelectorAll("[data-season-link].linked").forEach(function (el) {
      el.addEventListener("click", function (e) {
        e.stopPropagation();
        seasonLinkClick(el.dataset.seasonLink);
      });
    });
  }

  document.getElementById("cbbTabs").addEventListener("click", function (e) {
    var btn = e.target.closest(".sport-tab");
    if (!btn) return;
    activateTab(btn.dataset.tab);
    writeUrl(true);
  });

  // ═══════════════════════════════ Standings ═══════════════════════════════

  var seasonSelect = document.getElementById("cbbSeason");
  var dateSelect = document.getElementById("cbbDate");
  var confSelect = document.getElementById("cbbConf");
  var countEl = document.getElementById("cbbCount");
  var standingsTableWrap = document.getElementById("cbbStandingsTable");

  function loadSnapshot(season, date) {
    var key = season + "/" + date;
    if (state.snapCache[key]) return Promise.resolve(state.snapCache[key]);
    return getJson("/seasons/" + key + ".json").then(function (d) {
      state.snapCache[key] = rowsOf(d);
      return state.snapCache[key];
    });
  }

  function loadPrevSeasonFinal(year) {
    return getJson("/seasons/" + (year - 1) + ".json")
      .then(function (d) { return loadSnapshot(year - 1, d.snapshots[d.snapshots.length - 1].date); })
      .then(function (teams) {
        var map = {};
        teams.forEach(function (t) { map[t.team] = { rank: t.rank, confRank: t.conf_rank, conf: t.conference }; });
        return map;
      })
      .catch(function () { return null; });
  }

  function renderStandings() {
    var snaps = state.season.snapshots, idx = Number(dateSelect.value), season = state.season.season;
    var prevP = idx > 0 ? loadSnapshot(season, snaps[idx - 1].date) : Promise.resolve(null);
    return Promise.all([loadSnapshot(season, snaps[idx].date), prevP]).then(function (res) {
      var all = res[0], prevSnap = res[1], prevDate = idx > 0 ? snaps[idx - 1].date : null;
      // Tournament column once the season's NCAA tournament has started (hidden in the regular season)
      var hasTourney = all.some(function (t) { return t.ncaa_round; });
      var hasProj = all.some(function (t) { return t.proj; });
      var hasOdds = all.some(function (t) { return t.title_odds != null; });
      var prevByTeam = {};
      if (prevSnap) prevSnap.forEach(function (t) { prevByTeam[t.team] = { rank: t.rank, confRank: t.conf_rank, conf: t.conference }; });
      else if (state.prevSeasonFinal) prevByTeam = state.prevSeasonFinal;

      var confs = {};
      all.forEach(function (t) { if (t.conference) confs[t.conference] = 1; });
      state.standingsConf = fillConfSelect(confSelect, Object.keys(confs), state.standingsConf);
      var teams = all.filter(function (t) { return state.standingsConf === ALL || t.conference === state.standingsConf; });
      countEl.textContent = teams.length + " team" + (teams.length !== 1 ? "s" : "");
      var barSc = barScale(teams.map(function (t) { return t.rating; }));

      var rows = teams.map(function (t) {
        var isStale = !!(prevDate && t.last_match_date && t.last_match_date <= prevDate);
        var prev = prevByTeam[t.team];
        var prevConfRank = prev && prev.conf === t.conference ? prev.confRank : null;
        return (
          "<tr>" +
          '<td class="col-rank">' + fmtRankMove(t.rank, prev ? prev.rank : null) + "</td>" +
          '<td class="col-rank col-hide-mobile">' + fmtRankMove(t.conf_rank, prevConfRank) + "</td>" +
          '<td class="team-cell linked" data-team-slug="' + t.team + '" data-season="' + season + '">' + t.display_name + "</td>" +
          '<td class="col-hide-mobile">' + confBadge(t.conference, !!t.conference_champ) + "</td>" +
          '<td class="col-record">' + fmtRecordSmart(t.regular_record, t.playoff_record, t.record) + "</td>" +
          "<td>" + ratingBar(t.rating, barSc) + "</td>" +
          '<td class="rating-cell col-od col-hide-mobile">' + fmtOD(t.rating_o, t.rank_o) + "</td>" +
          '<td class="rating-cell col-od col-hide-mobile">' + fmtOD(t.rating_d, t.rank_d) + "</td>" +
          (hasProj ? '<td class="rating-cell col-od col-hide-mobile">' + fmtProj(t) + "</td>" : "") +
          (hasOdds ? '<td class="rating-cell col-od col-hide-mobile">' + fmtOddsPair(t.tourney_odds, t.tourney_odds_rank, t.title_odds, t.title_odds_rank) + "</td>" : "") +
          '<td class="col-last-match">' + renderLastMatch(t.last_match, season, isStale) +
          (t.last_match_date ? '<div class="sub-line-italic">' + t.last_match_date + "</div>" : "") + "</td>" +
          (hasTourney ? '<td class="col-hide-mobile col-honors">' + tournamentBadge(t.ncaa_round) + "</td>" : "") +
          "</tr>"
        );
      }).join("");

      standingsTableWrap.innerHTML =
        '<table class="sport-table"><thead><tr>' +
        '<th class="col-rank">OVR #</th><th class="col-rank col-hide-mobile">Conf #</th><th>Team</th>' +
        '<th class="col-hide-mobile">Conf</th><th class="col-record">W-L (Pct)</th><th>Rating</th>' +
        '<th class="col-hide-mobile col-od">OFF</th><th class="col-hide-mobile col-od">DEF</th>' +
        (hasProj ? '<th class="col-hide-mobile col-od" title="' + PROJ_TITLE + '">Proj Record</th>' : "") +
        (hasOdds ? '<th class="col-hide-mobile col-od" title="' + TOURNEY_ODDS_TITLE + '">Tournament / Title Odds</th>' : "") +
        '<th class="col-last-match">Last Game</th>' + (hasTourney ? '<th class="col-hide-mobile col-honors">Tournament</th>' : "") +
        "</tr></thead><tbody>" + rows + "</tbody></table>";
      attachLinks(standingsTableWrap);
    }).catch(function () {
      standingsTableWrap.innerHTML = '<p class="sport-error">Could not load standings</p>';
    });
  }

  function populateDateSelect() {
    var snaps = state.season.snapshots;
    dateSelect.innerHTML = snaps.map(function (s, i) {
      return '<option value="' + i + '">' + s.date + (s.label ? " | " + s.label : "") + "</option>";
    }).reverse().join("");
    dateSelect.value = String(snaps.length - 1);
  }

  function loadSeason(year) {
    return Promise.all([getJson("/seasons/" + year + ".json"), loadPrevSeasonFinal(year)])
      .then(function (res) {
        state.season = res[0];
        state.prevSeasonFinal = res[1];
        populateDateSelect();
        updateDisruptedNote("cbbDisrupted", [year]);
        showNote("cbbWarmup", year === state.seasonsIndex.seasons[state.seasonsIndex.seasons.length - 1]);
        showNote("cbbD1Only", year <= (state.seasonsIndex.d1_only_records_through || 0));
        return renderStandings();
      })
      .catch(function () {
        standingsTableWrap.innerHTML = '<p class="sport-error">Could not load season data</p>';
      });
  }

  seasonSelect.addEventListener("change", function () {
    loadSeason(Number(seasonSelect.value)).then(function () { writeUrl(); });
  });
  dateSelect.addEventListener("change", function () { renderStandings(); writeUrl(); });
  confSelect.addEventListener("change", function () { state.standingsConf = confSelect.value; renderStandings(); writeUrl(); });

  // ═══════════════════════════════ Team Summary ═══════════════════════════════

  var tsConfSelect = document.getElementById("tsConfSelect");
  var tsTeamSelect = document.getElementById("tsTeamSelect");
  var tsSeasonSelect = document.getElementById("tsSeasonSelect");
  var tsDateTypeSelect = document.getElementById("tsDateTypeSelect");
  var tsChartWrap = document.getElementById("tsChartWrap");
  var tsChart = document.getElementById("tsChart");
  var tsTableWrap = document.getElementById("tsTableWrap");

  function populateTeamSelect() {
    if (!state.teamsIndex) return;
    var filtered = state.tsConf === ALL
      ? state.teamsIndex
      : state.teamsIndex.filter(function (t) { return t.all_conferences.indexOf(state.tsConf) !== -1; });
    tsTeamSelect.innerHTML = '<option value="">- Select a team -</option>' + filtered.map(function (t) {
      var priors = t.historical_names || [];
      var label = priors.length ? t.display_name + " (" + priors.join(" / ") + ")" : t.display_name;
      return '<option value="' + t.slug + '">' + label + "</option>";
    }).join("");
  }

  function loadTeamsIndex() {
    return getJson("/teams_index.json")
      .then(function (data) {
        state.teamsIndex = data;
        var confs = {};
        data.forEach(function (t) {
          state.nameToSlug[t.display_name] = t.slug;
          (t.historical_names || []).forEach(function (h) { state.nameToSlug[h] = t.slug; });
          t.all_conferences.forEach(function (c) { confs[c] = 1; });
        });
        state.tsConf = fillConfSelect(tsConfSelect, Object.keys(confs), state.tsConf);
        populateTeamSelect();
      })
      .catch(function () { tsTeamSelect.innerHTML = "<option>Could not load teams</option>"; });
  }

  // teams/<slug>.json: per season, its display name, conference and the flagged rows
  // (Selection Sunday "eor", season's last day "final"; the current season's latest row).
  function loadTeam(slug, wantSeason) {
    if (!slug) return Promise.resolve();
    var p = state.teamCache[slug] ? Promise.resolve(state.teamCache[slug]) : getJson("/teams/" + slug + ".json").then(function (d) {
      Object.keys(d.seasons).forEach(function (s) { d.seasons[s].rows = rowsOf({ cols: d.cols, rows: d.seasons[s].rows }); });
      state.teamCache[slug] = d;
      return d;
    });
    tsTableWrap.innerHTML = '<p class="sport-loading">Loading team data...</p>';
    return p.then(function (d) {
      var seasons = Object.keys(d.seasons).sort().reverse();
      var prev = wantSeason || tsSeasonSelect.value;
      tsSeasonSelect.innerHTML = seasons.map(function (s) { return '<option value="' + s + '">' + fmtSeason(s) + "</option>"; }).join("");
      tsSeasonSelect.value = prev && seasons.indexOf(prev) !== -1 ? prev : (seasons[0] || "");
      return renderTeamTable();
    }).catch(function () {
      tsTableWrap.innerHTML = '<p class="sport-error">Could not load team data</p>';
    });
  }

  function loadTeamSeason(slug, season) {
    var key = slug + "/" + season;
    if (state.teamSeasonCache[key]) return Promise.resolve(state.teamSeasonCache[key]);
    return getJson("/teams/" + key + ".json").then(function (d) {
      state.teamSeasonCache[key] = rowsOf(d);
      return state.teamSeasonCache[key];
    });
  }

  function summaryRow(d, s, flag) {
    var rows = d.seasons[s].rows;
    var hit = rows.filter(function (r) { return r[flag]; })[0];
    return hit || null;   // a season in progress has neither yet, so it isn't listed (like NBA)
  }

  function renderTeamTable() {
    var slug = tsTeamSelect.value;
    var d = state.teamCache[slug];
    if (!slug || !d) return Promise.resolve();
    var isSingle = state.tsView === "single";
    var p;
    if (isSingle) {
      var s = tsSeasonSelect.value;
      p = loadTeamSeason(slug, s).then(function (rows) {
        var prevSeason = d.seasons[String(Number(s) - 1)];
        var prevFinal = prevSeason ? summaryRow(d, String(Number(s) - 1), "final") : null;
        return rows.map(function (g, i) {
          var prevRow = i > 0 ? rows[i - 1] : prevFinal;
          return Object.assign({}, g, {
            season: s, display_name: d.seasons[s].display_name, conference: d.seasons[s].conference,
            _isStale: !!(g.last_match_date && g.last_match_date !== g.date),
            _prevRank: prevRow ? prevRow.rank : null,
            _prevConfRank: prevRow && (i > 0 || (prevSeason && prevSeason.conference === d.seasons[s].conference)) ? prevRow.conf_rank : null,
          });
        });
      });
    } else {
      var flag = tsDateTypeSelect.value === "eor" ? "eor" : "final";
      var out = [];
      Object.keys(d.seasons).sort().forEach(function (s) {
        var r = summaryRow(d, s, flag);
        if (r) out.push(Object.assign({}, r, { season: s, display_name: d.seasons[s].display_name, conference: d.seasons[s].conference }));
      });
      p = Promise.resolve(out);
    }
    return p.then(function (rows) {
      drawChart(rows, isSingle);
      var lastD1 = state.seasonsIndex.d1_only_records_through || 0;
      showNote("tsD1Only", rows.some(function (g) { return Number(g.season) <= lastD1; }));
      var seasonsList = isSingle ? [tsSeasonSelect.value] : rows.map(function (g) { return g.season; });
      updateDisruptedNote("tsDisruptedTop", isSingle ? seasonsList : []);
      updateDisruptedNote("tsDisruptedBottom", isSingle ? [] : seasonsList);
      var barSc = barScale(rows.map(function (g) { return g.rating; }));
      var hasTourney = rows.some(function (g) { return g.ncaa_round; });
      var hasProj = rows.some(function (g) { return g.proj; });
      var hasOdds = rows.some(function (g) { return g.title_odds != null; });
      var html = rows.slice().reverse().map(function (g) {
        var era = g.display_name !== d.display_name ? g.display_name : "";
        // All-seasons view: the team's circle for that year beside the season.
        var dot = !isSingle && window.TeamColors ? TeamColors.dot("CBB", d.team, g.season) : "";
        var seasonText = dot ? '<span class="tc-glue">' + dot + fmtSeason(g.season) + "</span>" : fmtSeason(g.season);
        var seasonCell = era ? seasonText + '<div class="sub-line-italic">' + era + "</div>" : seasonText;
        var dateLabel = g.eor ? "End of regular season" : g.final ? "End of playoffs" : "";
        var dateCell = dateLabel ? g.date + '<div class="sub-line-italic">' + dateLabel + "</div>" : g.date;
        return (
          "<tr>" +
          '<td class="col-rank linked" data-season-link="' + g.season + '">' + seasonCell + (isSingle ? "" : seasonTag(g.season)) + "</td>" +
          '<td class="col-hide-mobile">' + dateCell + "</td>" +
          '<td class="col-last-match">' + renderLastMatch(g.last_match, g.season, !!g._isStale) + "</td>" +
          '<td class="col-record">' + fmtRecordSmart(g.regular_record, g.playoff_record, g.record) + "</td>" +
          '<td class="col-rank">' + fmtRankMove(g.rank, g._prevRank) + "</td>" +
          '<td class="col-rank col-hide-mobile">' + fmtRankMove(g.conf_rank, g._prevConfRank) + "</td>" +
          "<td>" + ratingBar(g.rating, barSc) + "</td>" +
          '<td class="rating-cell col-od col-hide-mobile">' + fmtOD(g.rating_o, g.rank_o) + "</td>" +
          '<td class="rating-cell col-od col-hide-mobile">' + fmtOD(g.rating_d, g.rank_d) + "</td>" +
          (hasProj ? '<td class="rating-cell col-od col-hide-mobile">' + fmtProj(g) + "</td>" : "") +
          (hasOdds ? '<td class="rating-cell col-od col-hide-mobile">' + fmtOddsPair(g.tourney_odds, g.tourney_odds_rank, g.title_odds, g.title_odds_rank) + "</td>" : "") +
          '<td class="col-hide-mobile">' + confBadge(g.conference, !!g.conference_champ) + "</td>" +
          (hasTourney ? '<td class="col-hide-mobile col-honors">' + tournamentBadge(g.ncaa_round) + "</td>" : "") +
          "</tr>"
        );
      }).join("");
      tsTableWrap.innerHTML =
        '<table class="sport-table"><thead><tr>' +
        '<th class="col-rank">Season</th><th class="col-hide-mobile">Date</th><th class="col-last-match">Last Game</th>' +
        '<th class="col-record">W-L (Pct)</th><th class="col-rank">OVR #</th><th class="col-rank col-hide-mobile">Conf #</th>' +
        '<th>Rating</th><th class="col-hide-mobile col-od">OFF</th><th class="col-hide-mobile col-od">DEF</th>' +
        (hasProj ? '<th class="col-hide-mobile col-od" title="' + PROJ_TITLE + '">Proj Record</th>' : "") +
        (hasOdds ? '<th class="col-hide-mobile col-od" title="' + TOURNEY_ODDS_TITLE + '">Tournament / Title Odds</th>' : "") +
        '<th class="col-hide-mobile">Conf</th>' + (hasTourney ? '<th class="col-hide-mobile col-honors">Tournament</th>' : "") +
        "</tr></thead><tbody>" + html + "</tbody></table>";
      attachLinks(tsTableWrap);
    }).catch(function () {
      tsTableWrap.innerHTML = '<p class="sport-error">Could not load team data</p>';
    });
  }

  // Rating-over-time chart, the football page's (cyan above zero, pink below).
  function drawChart(rows, isSingle) {
    if (rows.length < 2) { tsChartWrap.hidden = true; return; }
    tsChartWrap.hidden = false;
    var W = tsChart.parentElement.clientWidth - 32, H = 180;
    tsChart.setAttribute("viewBox", "0 0 " + W + " " + H);
    var D_DEFAULT = BAR_D, D_CAP = BAR_CAP, peak = 0;
    rows.forEach(function (r) { peak = Math.max(peak, Math.abs(r.rating || 0)); });
    var CHART_MAX = Math.min(D_CAP, Math.max(D_DEFAULT, peak * 1.12)), CHART_MIN = -CHART_MAX;
    var CTOP = 10, CBOT = 152;
    function px(i) { return (i / (rows.length - 1)) * (W - 20) + 10; }
    function py(r) { return CBOT - ((Math.max(CHART_MIN, Math.min(CHART_MAX, r)) - CHART_MIN) / (CHART_MAX - CHART_MIN)) * (CBOT - CTOP); }
    var zeroY = py(0);
    var points = rows.map(function (r, i) { return px(i).toFixed(1) + "," + py(r.rating).toFixed(1); }).join(" ");

    // Team colors when every season has them (js/team-colors.js); otherwise
    // the usual cyan/pink line.
    var tc = tsTeamSelect.value && window.TeamColors ? TeamColors.chartLine("CBB", tsTeamSelect.value, rows, px, py, zeroY, H) : null;
    var useTeam = !!tc;

    function ctxLine(v) {
      var y = py(v).toFixed(1), col = useTeam ? "var(--muted)" : (v > 0 ? "var(--accent)" : "var(--accent-2)");
      return '<line x1="10" y1="' + y + '" x2="' + (W - 10).toFixed(1) + '" y2="' + y +
        '" stroke="' + col + '" stroke-width="1" stroke-dasharray="3,3" stroke-opacity="0.55"/>' +
        '<text x="12" y="' + (py(v) - 3).toFixed(1) + '" font-size="9" fill="' + col + '">' + (v > 0 ? "+" : "") + v + "</text>";
    }
    var clipMarks = [];
    var _rs = -1, _rd = 0;
    function flushClip(end) {
      if (_rs < 0) return;
      var midI = Math.round((_rs + end) / 2);
      var tri = _rd > 0 ? "▲" : "▼";
      var ty = _rd > 0 ? CTOP + 8 : CBOT - 2;
      clipMarks.push('<text x="' + px(midI).toFixed(1) + '" y="' + ty + '" font-size="9" fill="var(--muted)" text-anchor="middle">' + tri + "</text>");
      _rs = -1; _rd = 0;
    }
    rows.forEach(function (r, i) {
      var d = r.rating > CHART_MAX ? 1 : (r.rating < CHART_MIN ? -1 : 0);
      if (d !== _rd) { flushClip(i - 1); if (d !== 0) { _rs = i; _rd = d; } }
    });
    flushClip(rows.length - 1);

    var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    var ticks = [], xlabels = [];
    var seen = {};
    var lastX = -99;
    rows.forEach(function (r, i) {
      var key = isSingle ? r.date.substring(0, 7) : r.date.substring(0, 4);
      var label = isSingle ? MONTHS[parseInt(r.date.substring(5, 7), 10) - 1] : r.date.substring(0, 4);
      if (!seen[key]) {
        seen[key] = true;
        var x = parseFloat(px(i).toFixed(1));
        if (x - lastX >= 24) {
          lastX = x;
          ticks.push('<line x1="' + x + '" y1="' + (CBOT + 2) + '" x2="' + x + '" y2="' + (CBOT + 6) + '" stroke="var(--muted)" stroke-width="1"/>');
          xlabels.push('<text x="' + x + '" y="' + (CBOT + 16) + '" font-size="9" fill="var(--muted)" text-anchor="middle">' + label + "</text>");
        }
      }
    });

    var trophies = [];
    rows.forEach(function (r, i) {
      if (!r.ncaa_status || !r.final) return;
      var emoji = r.ncaa_status === 2 ? "👑" : "🥈";
      var titleText = (r.ncaa_status === 2 ? "National Champion (" : "National Runner-Up (") + r.season + ")";
      var x = px(i);
      var y = Math.max(14, py(r.rating) - 12);
      trophies.push(
        '<g style="cursor:help"><title>' + titleText + '</title>' +
        '<rect x="' + (x - 9).toFixed(1) + '" y="' + (y - 12).toFixed(1) + '" width="18" height="18" fill="transparent"/>' +
        '<text x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" font-size="14" text-anchor="middle" pointer-events="none">' + emoji + "</text></g>"
      );
    });

    tsChart.innerHTML =
      '<defs><linearGradient id="lineGrad" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="' + H + '">' +
      '<stop offset="' + (zeroY / H - 0.0001).toFixed(4) + '" stop-color="var(--accent)"/>' +
      '<stop offset="' + (zeroY / H + 0.0001).toFixed(4) + '" stop-color="var(--accent-2)"/></linearGradient>' + (tc ? tc.defs : "") + "</defs>" +
      ctxLine(D_DEFAULT) + ctxLine(-D_DEFAULT) +
      '<line x1="10" y1="' + zeroY.toFixed(1) + '" x2="' + (W - 10).toFixed(1) + '" y2="' + zeroY.toFixed(1) + '" stroke="var(--muted)" stroke-width="1" stroke-dasharray="4,3"/>' +
      '<line x1="10" y1="' + (CBOT + 2) + '" x2="' + (W - 10).toFixed(1) + '" y2="' + (CBOT + 2) + '" stroke="var(--muted)" stroke-width="1"/>' +
      ticks.join("") + xlabels.join("") +
      (tc ? tc.lines : '<polyline points="' + points + '" fill="none" stroke="url(#lineGrad)" stroke-width="2.5" stroke-linejoin="round"/>') +
      clipMarks.join("") + trophies.join("");
  }

  tsConfSelect.addEventListener("change", function () { state.tsConf = tsConfSelect.value; populateTeamSelect(); writeUrl(); });
  tsTeamSelect.addEventListener("change", function () { loadTeam(tsTeamSelect.value).then(function () { writeUrl(); }); });
  tsSeasonSelect.addEventListener("change", function () { renderTeamTable(); writeUrl(); });
  tsDateTypeSelect.addEventListener("change", function () { renderTeamTable(); writeUrl(); });


  // ═══════════════════════════════ National Champions ═══════════════════════════════
  // Ported from sports-ncaafb.js: champion and runner-up with their ratings, the title game's
  // score, and (college basketball only) the other two Final Four teams by name.

  var historyTableWrap = document.getElementById("historyTableWrap");
  var historyConfSelect = document.getElementById("historyConf");
  state.historyConf = ALL;

  function loadChampions() {
    return getJson("/champions.json")
      .then(function (data) {
        state.championsData = data;
        var confs = {};
        (data.NCAA || []).forEach(function (e) {
          [e.champion, e.runner_up].concat(e.final_four || []).filter(Boolean).forEach(function (t) { if (t.conference) confs[t.conference] = 1; });
        });
        state.historyConf = fillConfSelect(historyConfSelect, Object.keys(confs), state.historyConf);
        renderChampions();
      })
      .catch(function () {
        historyTableWrap.innerHTML = '<p class="sport-error">Could not load champions</p>';
      });
  }

  function teamLink(slug, label, season) {
    return '<span class="team-link linked" data-team-slug="' + slug + '" data-season="' + season + '">' + label + "</span>";
  }

  function teamNameHtml(t, season) {
    var conf = confBadge(t.conference, !!t.conference_champ);
    var cnt = t.title_count
      ? ' <span class="dim-pct">(' + t.title_count + " 👑)</span>"
      : t.runner_up_count
      ? ' <span class="dim-pct">(' + t.runner_up_count + " 🥈)</span>"
      : "";
    return '<div class="sport-champ-name">' + teamLink(t.team, t.display_name || t.team, season) + cnt + "</div><div class=\"sport-champ-conf\">" + conf + "</div>";
  }

  // 5-cell single-team row (team / Rating[+OVR rank] / OFF[+rank] / DEF[+rank] / W-L)
  function teamCells(t, bg, season) {
    if (!t) return '<td class="' + bg + ' sport-dim-dash" style="text-align:center" colspan="5">-</td>';
    return (
      '<td class="' + bg + ' team-cell">' + teamNameHtml(t, season) + "</td>" +
      '<td class="' + bg + ' rating-cell col-od">' + fmtOD(t.rating, t.rank) + "</td>" +
      '<td class="' + bg + ' rating-cell col-od col-hide-mobile">' + fmtOD(t.rating_o, t.rank_o) + "</td>" +
      '<td class="' + bg + ' rating-cell col-od col-hide-mobile">' + fmtOD(t.rating_d, t.rank_d) + "</td>" +
      '<td class="' + bg + ' col-hide-mobile col-record">' + fmtRecordSmart(t.regular_record, t.playoff_record, t.record) + "</td>"
    );
  }

  // The other two Final Four teams: names only, one per line
  function finalFourCell(e) {
    var teams = e.final_four || [];
    if (!teams.length) return '<td class="sport-dim-dash" style="text-align:center">-</td>';
    return '<td class="team-cell">' + teams.map(function (t) {
      return '<div class="sport-champ-name">' + teamLink(t.team, t.display_name, e.season) + "</div>";
    }).join("") + "</td>";
  }

  function renderChampions() {
    if (!state.championsData) return;
    var entries = state.championsData.NCAA || [];
    if (state.historyConf !== ALL) {
      entries = entries.filter(function (e) {
        var confs = [e.champion, e.runner_up].concat(e.final_four || []).filter(Boolean).map(function (t) { return t.conference; });
        return confs.indexOf(state.historyConf) !== -1;
      });
    }
    if (!entries.length) {
      historyTableWrap.innerHTML = '<p class="sport-loading">No champions for this filter</p>';
      return;
    }
    updateDisruptedNote("championsDisrupted", entries.map(function (e) { return e.season; }));

    var rows = entries.map(function (e) {
      var seasonCell = '<td class="season-cell linked" data-season-link="' + e.season + '">' + fmtSeason(e.season) + seasonTag(e.season) + "</td>";
      if (e.no_series) {
        // 2019-20: the tournament was cancelled (SAKIC's 2004-05 row, MLB's 1994)
        return '<tr class="sport-strike-row">' + seasonCell +
          '<td colspan="12" class="sport-strike-note">NCAA tournament cancelled because of COVID-19</td></tr>';
      }
      return "<tr>" + seasonCell + teamCells(e.champion, "col-champ", e.season) +
        '<td class="divider-col">' + (e.final_score || '<span class="sport-dim-dash">-</span>') + "</td>" +
        teamCells(e.runner_up, "col-ru", e.season) + finalFourCell(e) + "</tr>";
    }).join("");

    historyTableWrap.innerHTML =
      '<table class="sport-table"><thead><tr>' +
      '<th class="col-rank">Season</th>' +
      '<th class="col-champ">Champion</th><th class="col-champ col-od">Rating</th>' +
      '<th class="col-champ col-hide-mobile col-od">OFF</th><th class="col-champ col-hide-mobile col-od">DEF</th>' +
      '<th class="col-champ col-hide-mobile col-record">W-L</th>' +
      '<th class="divider-col">Score</th>' +
      '<th class="col-ru">Runner-Up</th><th class="col-ru col-od">Rating</th>' +
      '<th class="col-ru col-hide-mobile col-od">OFF</th><th class="col-ru col-hide-mobile col-od">DEF</th>' +
      '<th class="col-ru col-hide-mobile col-record">W-L</th>' +
      "<th>Final Four</th>" +
      "</tr></thead><tbody>" + rows + "</tbody></table>";
    attachLinks(historyTableWrap);
  }

  historyConfSelect.addEventListener("change", function () { state.historyConf = historyConfSelect.value; renderChampions(); writeUrl(); });

  // ═══════════════════════════════ GOAT Table ═══════════════════════════════

  var goatNoteEl = document.getElementById("goatNote");
  var goatTableWrap = document.getElementById("goatTableWrap");
  var goatConfSelect = document.getElementById("goatConf");
  state.goatMode = "ps";
  state.goatMetric = "react";
  state.goatConf = ALL;

  function loadGoat() {
    var names = ["goat_rs", "goat_ps", "goat_rs_o", "goat_rs_d", "goat_ps_o", "goat_ps_d"];
    return Promise.all(names.map(function (n) { return getJson("/" + n + ".json"); })).then(function (res) {
      state.goatData = { rs: res[0], ps: res[1], rs_o: res[2], rs_d: res[3], ps_o: res[4], ps_d: res[5] };
      var confs = {};
      res.forEach(function (list) { list.forEach(function (t) { if (t.conference) confs[t.conference] = 1; }); });
      state.goatConf = fillConfSelect(goatConfSelect, Object.keys(confs), state.goatConf);
      renderGoat();
    }).catch(function () {
      goatTableWrap.innerHTML = '<p class="sport-error">Could not load GOAT table</p>';
    });
  }

  function goatPick() {
    if (state.goatMetric === "o") {
      return { data: state.goatData[state.goatMode === "rs" ? "rs_o" : "ps_o"], field: "rating_o", header: "Offense" };
    }
    if (state.goatMetric === "d") {
      return { data: state.goatData[state.goatMode === "rs" ? "rs_d" : "ps_d"], field: "rating_d", header: "Defense" };
    }
    return { data: state.goatData[state.goatMode], field: "rating", header: "Rating" };
  }

  function renderGoat() {
    if (!state.goatData) return;
    var pick = goatPick();
    var GOAT_METRICS = [
      { field: "rating", label: "Rating" },
      { field: "rating_o", label: "OFF" },
      { field: "rating_d", label: "DEF" },
    ];
    var data = pick.data;
    goatNoteEl.textContent = "Top " + data.length + " single-season ratings · " +
      (state.goatMode === "rs" ? "end of regular season, all teams" : "end of playoffs, champions only");
    var teams = state.goatConf === ALL ? data : data.filter(function (t) { return t.conference === state.goatConf; });
    updateDisruptedNote("goatDisrupted", teams.map(function (t) { return t.season; }));
    var barSc = barScale(teams.map(function (t) { return t[pick.field]; }));

    var rows = teams.map(function (t) {
      var metricCells = GOAT_METRICS.map(function (m) {
        return m.field === pick.field
          ? '<td class="col-od">' + ratingBar(t[m.field], barSc) + "</td>"
          : '<td class="rating-cell col-od col-hide-mobile">' + fmtOD(t[m.field], null) + "</td>";
      }).join("");
      return (
        "<tr>" +
        '<td class="col-rank">' + t.rank + "</td>" +
        '<td class="col-rank linked" data-season-link="' + t.season + '">' + fmtSeason(t.season) + seasonTag(t.season) + "</td>" +
        '<td class="team-cell linked" data-team-slug="' + t.team + '" data-season="' + t.season + '">' + t.display_name + "</td>" +
        '<td class="col-hide-mobile">' + confBadge(t.conference, !!t.conference_champ) + "</td>" +
        '<td class="col-hide-mobile col-record">' + fmtRecordSmart(t.regular_record, t.playoff_record, t.record) + "</td>" +
        metricCells +
        '<td class="col-hide-mobile col-honors">' + tournamentBadge(t.finish) + "</td>" +
        "</tr>"
      );
    }).join("");

    var headerCells = GOAT_METRICS.map(function (m) {
      return '<th class="col-od' + (m.field === pick.field ? "" : " col-hide-mobile") + '">' + m.label + "</th>";
    }).join("");

    goatTableWrap.innerHTML =
      '<table class="sport-table"><thead><tr>' +
      '<th class="col-rank">All-time rank</th><th class="col-rank">Season</th><th>Team</th>' +
      '<th class="col-hide-mobile">Conf</th><th class="col-hide-mobile col-record">W-L</th>' +
      headerCells +
      '<th class="col-hide-mobile col-honors">Tournament</th>' +
      "</tr></thead><tbody>" + rows + "</tbody></table>";
    attachLinks(goatTableWrap);
  }

  goatConfSelect.addEventListener("change", function () { state.goatConf = goatConfSelect.value; renderGoat(); writeUrl(); });
  buildPills("goatMetricPills", state.goatMetric, function (v) { state.goatMetric = v; renderGoat(); writeUrl(); }, [
    { value: "react", label: "Rating (overall)" }, { value: "o", label: "Offense only" }, { value: "d", label: "Defense only" },
  ]);
  buildPills("goatModePills", state.goatMode, function (v) { state.goatMode = v; renderGoat(); writeUrl(); }, [
    { value: "rs", label: "End of regular season" }, { value: "ps", label: "End of playoffs" },
  ]);

  // ═══════════════════════════════ URL state ═══════════════════════════════

  // ═══════════════════════════════ Daily Matchups ═══════════════════════════════
  // Every Division I game of a day, previewed from the ratings going into it: win probability, line,
  // O/U, and each team's tournament and title odds with a win and with a loss; then the score and
  // whether the pick was right. The college port of the NBA page's Daily Matchups (sports-nba.js).
  // Data: daily_matchups/<season>.json ({cols, rows} plus each team's name and school that season).

  var MODEL = page.dataset.model;
  var dmNav = document.getElementById("cbbDmNav");
  var dmNote = document.getElementById("dmNote");
  var dmSeasonSelect = document.getElementById("dmSeasonSelect");
  var dmDaySelect = document.getElementById("dmDaySelect");
  var dmConfSelect = document.getElementById("dmConfSelect");
  var dmSortPills = document.getElementById("dmSortPills");
  var dmStamp = document.getElementById("dmStamp");
  var dmWrap = document.getElementById("dmWrap");
  state.dmSeasons = {};
  state.dmSort = "juice";
  state.dmConf = ALL;
  try { if (localStorage.getItem(MODEL.toLowerCase() + "DmSort") === "tipoff") state.dmSort = "tipoff"; } catch (e) {}
  function syncDmSortPills() {
    dmSortPills.querySelectorAll(".pill").forEach(function (p) { p.classList.toggle("active", p.dataset.dmsort === state.dmSort); });
  }
  syncDmSortPills();
  dmSortPills.addEventListener("click", function (e) {
    var btn = e.target.closest(".pill");
    if (!btn || btn.dataset.dmsort === state.dmSort) return;
    state.dmSort = btn.dataset.dmsort;
    try { localStorage.setItem(MODEL.toLowerCase() + "DmSort", state.dmSort); } catch (err) {}
    syncDmSortPills();
    renderDailyMatchups();
    writeUrl();
  });

  var DM_QUALITY_TITLE = "How good and how even the matchup is: both teams' ratings and how close " + MODEL + " has the game. 0-100, ranked against every game.";
  var DM_STAKES_TITLE = "How much the result swings both teams' tournament and title odds. 0-100, ranked against every game.";
  var DM_JUICE_TITLE = "Quality and Stakes combined (their geometric mean). A game needs both to score high.";

  function dmPct(v) {
    if (v == null) return "-";
    if (v === 0) return "0%";
    return oddsPct(v);
  }
  function dmDayLabel(ds) {
    var p = ds.split("-");
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    return d.toLocaleDateString("en-US", { weekday: "short" }) + " " + (+p[1]) + "/" + (+p[2]) + "/" + p[0];
  }
  // Tip-off in the viewer's own time zone (data is UTC). Games with no listed time show nothing.
  function dmTipoff(g) {
    if (!g.kickoff) return "";
    return new Date(g.kickoff).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZoneName: "short" });
  }
  // The postseason line and tip-off; each dot stays on the line with the word before it
  function dmKickLine(g) {
    var parts = (g.post ? g.post.split(" · ") : []).concat(dmTipoff(g) ? [dmTipoff(g)] : []);
    return parts.join("&nbsp;· ");
  }
  function dmShown(d, slug) { return d.names[slug] || slug; }
  function dmSchool(d, slug) { return d.schools[slug] || dmShown(d, slug); }
  function dmPick(g) {
    var home = g.p_home >= 0.5;
    return { team: home ? g.home : g.away, p: home ? g.p_home : 1 - g.p_home, home: home };
  }
  function dmLine(d, g) {
    if (Math.abs(g.line) < 0.25) return "Pick'em";
    return dmSchool(d, g.line > 0 ? g.home : g.away) + " by " + Math.abs(g.line);
  }
  function dmCorrect(g) {
    if (!g.result || g.result.home === g.result.away) return null;
    return (g.p_home >= 0.5) === (g.result.home > g.result.away);
  }
  function dmPctOf(rec) {
    var m = rec.match(/^(\d+)-(\d+)$/);
    if (!m) return 0.5;
    var w = +m[1], l = +m[2];
    return w + l ? w / (w + l) : 0.5;
  }

  // {cols, rows} -> days of game objects
  function dmDays(raw) {
    var days = [], byDate = {};
    rowsOf(raw).forEach(function (r) {
      var s = { home: { po_win: r.h_fw, po_loss: r.h_fl, title_win: r.h_tw, title_loss: r.h_tl },
                away: { po_win: r.a_fw, po_loss: r.a_fl, title_win: r.a_tw, title_loss: r.a_tl } };
      var hasStakes = [r.h_fw, r.h_tw, r.a_fw, r.a_tw].some(function (v) { return v != null; });
      var g = { home: r.home, away: r.away, hconf: r.hconf, aconf: r.aconf, neutral: !!r.neutral,
                home_record: r.home_record, away_record: r.away_record, home_rank: r.home_rank, away_rank: r.away_rank,
                p_home: r.p_home, line: r.line, total: r.total, kickoff: r.kickoff, post: r.post,
                stakes: hasStakes ? s : null, quality: r.quality, stakes_score: r.stakes_score, juice: r.juice,
                result: r.home_pts == null ? null : { home: r.home_pts, away: r.away_pts } };
      if (!byDate[r.date]) { byDate[r.date] = { date: r.date, games: [] }; days.push(byDate[r.date]); }
      byDate[r.date].games.push(g);
    });
    days.forEach(function (x) { x.playoffs = x.games.some(function (g) { return g.post && g.post.indexOf("NCAA") === 0; }); });
    return days;
  }

  function loadDailyMatchups() {
    return getJson("/daily_matchups/index.json")
      .then(function (idx) {
        if (!idx.seasons || !idx.seasons.length) return;
        state.dmIndex = idx;
        dmNav.hidden = false;
        dmSeasonSelect.innerHTML = idx.seasons.map(function (y) { return '<option value="' + y + '">' + fmtSeason(y) + "</option>"; }).join("");
        dmSeasonSelect.onchange = function () { loadDmSeason(Number(dmSeasonSelect.value)).then(function () { writeUrl(); }); };
        dmDaySelect.onchange = function () { renderDailyMatchups(); writeUrl(); };
        dmConfSelect.onchange = function () { state.dmConf = dmConfSelect.value; renderDailyMatchups(); writeUrl(); };
        return loadDmSeason(idx.seasons[0]);
      })
      .catch(function () {});
  }

  // Default day: today if there are games, else the latest day on or before today, else the first day.
  function dmDefaultDay(d) {
    var now = new Date();
    var today = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0") + "-" + String(now.getDate()).padStart(2, "0");
    var pick = d.days[0].date;
    d.days.forEach(function (x) { if (x.date <= today) pick = x.date; });
    return pick;
  }

  function loadDmSeason(season) {
    var have = state.dmSeasons[season];
    var p = have ? Promise.resolve(have) : getJson("/daily_matchups/" + season + ".json").then(function (raw) {
      return { season: raw.season, days: dmDays(raw), names: raw.names, schools: raw.schools, labels: raw.labels || {} };
    });
    return p.then(function (d) {
      state.dmSeasons[season] = d;
      state.dmSeason = season;
      dmSeasonSelect.value = String(season);
      // Same format as the Standings date dropdown: ISO date, with the Standings' labels on its key days
      dmDaySelect.innerHTML = d.days.slice().reverse().map(function (x) {
        return '<option value="' + x.date + '">' + (d.labels[x.date] ? x.date + " | " + d.labels[x.date] : x.date) + "</option>";
      }).join("");
      dmDaySelect.value = dmDefaultDay(d);
      var confs = {};
      d.days.forEach(function (x) { x.games.forEach(function (g) { if (g.hconf) confs[g.hconf] = 1; if (g.aconf) confs[g.aconf] = 1; }); });
      var list = Object.keys(confs).filter(function (c) { return c !== "Ind"; }).sort();
      dmConfSelect.innerHTML = '<option value="' + ALL + '">All conferences</option>' + list.map(function (c) { return '<option value="' + c + '">' + c + "</option>"; }).join("");
      if (state.dmConf !== ALL && !confs[state.dmConf]) state.dmConf = ALL;
      dmConfSelect.value = state.dmConf;
      renderDailyMatchups();
    });
  }

  // School names, as SALAAM's Weekly Matchups (the full name, with mascot, on hover)
  function dmTeamLink(d, slug) {
    return '<span class="team-link linked" data-team-slug="' + slug + '" data-season="' + d.season + '" title="' + dmShown(d, slug).replace(/"/g, "&quot;") + '">' + dmSchool(d, slug) + "</span>";
  }

  function dmStakesLines(g, key, ps) {
    if (!g.stakes) return '<span class="wm-dim">-</span>';
    return ["away", "home"].map(function (side) {
      var s = g.stakes[side];
      if (key === "po") {
        if (s.po_win == null) return side === "away" ? '<span class="wm-dim">-</span>' : "";
        return '<div class="wm-stake">' + dmPct(s.po_win) + ' <span class="wm-dim">/</span> ' + dmPct(s.po_loss) + "</div>";
      }
      var loss = ps && s.title_loss === 0 ? "out" : dmPct(s.title_loss);
      return '<div class="wm-stake">' + dmPct(s.title_win) + ' <span class="wm-dim">/</span> ' + loss + "</div>";
    }).join("");
  }

  function dmResult(d, g) {
    if (!g.result) return '<span class="wm-dim">-</span>';
    var ok = dmCorrect(g);
    var mark = ok == null ? "&nbsp;" : (ok ? '<span class="wc-w">&#10003;</span>' : '<span class="wc-l">&#10007;</span>');
    function wl(us, them) { return us > them ? ' <span class="wc-w">W</span>' : ' <span class="wc-l">L</span>'; }
    return "<div>" + dmSchool(d, g.away) + " " + g.result.away + wl(g.result.away, g.result.home) + "</div>" +
      "<div>" + dmSchool(d, g.home) + " " + g.result.home + wl(g.result.home, g.result.away) + "</div>" +
      (dmKickLine(g) ? '<div class="wm-mark-line sub-line-italic">' + mark + "</div>" : "");
  }

  function renderDailyMatchups() {
    var d = state.dmSeasons[state.dmSeason];
    if (!d) return;
    var date = dmDaySelect.value;
    var day = d.days.filter(function (x) { return x.date === date; })[0];
    if (!day) return;
    var ps = day.playoffs;
    var conf = state.dmConf;
    var inConf = function (g) { return conf === ALL || g.hconf === conf || g.aconf === conf; };
    dmNote.textContent = "Win probability, line, and O/U for every Division I game from " + MODEL + "'s ratings going into the day. " +
      "Stakes show each team's tournament and title odds with a win and with a loss.";

    // The pick record: this day, and the season through it (regular season and NCAA tournament split once
    // the view reaches the tournament), within the conference picked
    function tally(days) {
      var w = 0, l = 0;
      days.forEach(function (x) { x.games.filter(inConf).forEach(function (g) { var c = dmCorrect(g); if (c === true) w++; else if (c === false) l++; }); });
      return [w, l];
    }
    var thisDay = tally([day]);
    var season = tally(d.days.filter(function (x) { return x.date <= date && !x.playoffs; }));
    var tourney = tally(d.days.filter(function (x) { return x.date <= date && x.playoffs; }));
    var stamp = '<span class="wc-md-label">' + MODEL + " pick record</span>";
    if (season[0] + season[1]) stamp += '<span class="wc-result">' + fmtSeason(d.season) + (ps ? " regular season" : " season") + " <b>" + season[0] + "-" + season[1] + "</b></span>";
    if (ps && tourney[0] + tourney[1]) stamp += '<span class="wc-result">' + fmtSeason(d.season) + " NCAA Tournament <b>" + tourney[0] + "-" + tourney[1] + "</b></span>";
    if (thisDay[0] + thisDay[1]) stamp += '<span class="wc-result">' + dmDayLabel(date) + " <b>" + thisDay[0] + "-" + thisDay[1] + "</b></span>";
    dmStamp.innerHTML = stamp;

    var byJuice = function (a, b) {
      var ja = a.juice == null ? -1 : a.juice, jb = b.juice == null ? -1 : b.juice;
      return jb - ja || (b.quality || 0) - (a.quality || 0);
    };
    var games = day.games.filter(inConf).sort(byJuice);
    // Markers: the game of the day (top Juice) and upset-watch picks (the pick has the worse record).
    // Set before any re-sort so both sorts mark the same games.
    var gotd = games[0] && games[0].juice != null ? games[0] : null;
    if (state.dmSort === "tipoff") {
      games.sort(function (a, b) {
        var ka = a.kickoff || "", kb = b.kickoff || "";
        return ka < kb ? -1 : ka > kb ? 1 : byJuice(a, b);
      });
    }
    function isUpset(g) {
      if (g.post) return false;
      var pk = dmPick(g);
      return dmPctOf(pk.home ? g.home_record : g.away_record) < dmPctOf(pk.home ? g.away_record : g.home_record);
    }
    var nUpset = games.filter(isUpset).length;
    dmStamp.innerHTML += (gotd ? '<span class="wm-legend">&#11088; Game of the day</span>' : "") +
      (nUpset ? '<span class="wm-legend" title="' + MODEL + ' favors the team with the worse record">&#9889; Upset watch</span>' : "");

    // Tournament odds: shown while the day's games can still move them (the regular season and
    // conference tournaments; the NCAA tournament's field is set)
    var showPo = games.some(function (g) { return g.stakes && (g.stakes.home.po_win != null || g.stakes.away.po_win != null); });
    function num(v) { return v == null ? '<span class="wm-dim">-</span>' : v; }
    var rows = games.map(function (g) {
      var pk = dmPick(g);
      var mark = (g === gotd ? "&#11088;" : "") + (isUpset(g) ? "&#9889;" : "");
      var kick = dmKickLine(g);
      return '<tr' + (g === gotd ? ' class="wm-gotw"' : "") + ">" +
        '<td class="wm-mark">' + mark + "</td>" +
        '<td class="wm-matchup"><div><span class="wm-at"></span><span class="wm-rank">' + (g.away_rank || "") + "</span>" + dmTeamLink(d, g.away) + ' <span class="wm-dim">' + g.away_record + "</span></div>" +
        '<div><span class="wm-at">' + (g.neutral ? "vs." : "@") + '</span><span class="wm-rank">' + (g.home_rank || "") + "</span>" + dmTeamLink(d, g.home) + ' <span class="wm-dim">' + g.home_record + "</span></div>" +
          (kick ? '<div class="wm-kick sub-line-italic">' + kick + "</div>" : "") + "</td>" +
        '<td class="col-od col-hide-mobile">' + num(g.quality) + "</td>" +
        '<td class="col-od col-hide-mobile">' + num(g.stakes_score) + "</td>" +
        '<td class="col-od wm-juice">' + num(g.juice) + "</td>" +
        '<td class="col-od"><div class="od-val">' + dmSchool(d, pk.team) + '</div><div class="od-rank">' + dmPct(pk.p) + "</div></td>" +
        '<td class="col-hide-mobile">' + dmLine(d, g) + "</td>" +
        '<td class="col-od col-hide-mobile">' + (g.total != null ? g.total.toFixed(1) : "-") + "</td>" +
        (showPo ? "<td>" + dmStakesLines(g, "po", ps) + "</td>" : "") +
        '<td class="' + (ps ? "" : "col-hide-mobile") + '">' + dmStakesLines(g, "title", ps) + "</td>" +
        '<td class="wm-result">' + dmResult(d, g) + "</td>" +
        "</tr>";
    }).join("");
    dmWrap.innerHTML = games.length ?
      '<table class="sport-table wm-table"><thead><tr>' +
      '<th class="wm-mark"></th>' + "<th>Matchup</th>" +
      '<th class="col-od col-hide-mobile" title="' + DM_QUALITY_TITLE + '">Quality</th>' +
      '<th class="col-od col-hide-mobile" title="' + DM_STAKES_TITLE + '">Stakes</th>' +
      '<th class="col-od" title="' + DM_JUICE_TITLE + '">Juice</th>' +
      '<th class="col-od">' + MODEL + ' pick</th><th class="col-hide-mobile">' + MODEL + ' Line</th><th class="col-od col-hide-mobile">' + MODEL + " O/U</th>" +
      (showPo ? '<th title="Tournament odds with a win / with a loss">Tournament Odds (W/L)</th>' : "") +
      '<th class="' + (ps ? "" : "col-hide-mobile") + '" title="Title odds with a win / with a loss">Title Odds (W/L)</th>' +
      "<th>Result</th></tr></thead><tbody>" + rows + "</tbody></table>" :
      '<p class="sport-note">No games for this conference on this day</p>';
    attachLinks(dmWrap);
  }

  var U = window.SportUrl;
  var url = null;
  function writeUrl(push) { if (url) url.write(push); }
  function confSlug(c) { return c.toLowerCase().replace(/[^a-z0-9]+/g, "-"); }
  function confFromSlug(sel, s) {
    var hit = Array.prototype.filter.call(sel.options, function (o) { return o.value !== ALL && confSlug(o.value) === s; })[0];
    return hit ? hit.value : ALL;
  }

  var URL_TABS = {
    "daily-matchups": {
      query: function (add) {
        var d = state.dmSeasons[state.dmSeason];
        if (!d) return;
        if (state.dmSeason !== state.dmIndex.seasons[0]) add("season", state.dmSeason);
        if (dmDaySelect.value !== dmDefaultDay(d)) add("date", dmDaySelect.value);
        if (state.dmConf !== ALL) add("conf", confSlug(state.dmConf));
        if (state.dmSort === "tipoff") add("sort", "tipoff");
      },
      apply: function (p) {
        if (!state.dmIndex) return;
        var season = U.seasonFrom(p.get("season"), state.dmIndex.seasons);
        // The link sets the sort for this visit without touching the saved preference.
        state.dmSort = p.get("sort") === "tipoff" ? "tipoff" : "juice";
        syncDmSortPills();
        return loadDmSeason(season).then(function () {
          var date = p.get("date");
          if (U.hasOption(dmDaySelect, date)) dmDaySelect.value = date;
          state.dmConf = confFromSlug(dmConfSelect, p.get("conf"));
          dmConfSelect.value = state.dmConf;
          renderDailyMatchups();
        });
      },
    },
    "league-history": {
      query: function (add) {
        if (state.historyConf !== ALL) add("conf", confSlug(state.historyConf));
      },
      apply: function (p) {
        state.historyConf = confFromSlug(historyConfSelect, p.get("conf"));
        historyConfSelect.value = state.historyConf;
        if (state.championsData) renderChampions();
      },
    },
    "goat": {
      query: function (add) {
        if (state.goatMode === "rs") add("mode", "rs");
        if (state.goatMetric !== "react") add("metric", state.goatMetric);
        if (state.goatConf !== ALL) add("conf", confSlug(state.goatConf));
      },
      apply: function (p) {
        state.goatMode = p.get("mode") === "rs" ? "rs" : "ps";
        state.goatMetric = U.pick(p.get("metric"), ["o", "d"], "react");
        state.goatConf = confFromSlug(goatConfSelect, p.get("conf"));
        goatConfSelect.value = state.goatConf;
        U.setPills("goatModePills", state.goatMode);
        U.setPills("goatMetricPills", state.goatMetric);
        if (state.goatData) renderGoat();
      },
    },
    "standings": {
      query: function (add) {
        if (!state.season) return;
        var snaps = state.season.snapshots, i = Number(dateSelect.value);
        if (state.season.season !== U.optionNumbers(seasonSelect)[0]) add("season", state.season.season);
        if (snaps[i] && i !== snaps.length - 1) add("date", snaps[i].date);
        if (state.standingsConf !== ALL) add("conf", confSlug(state.standingsConf));
      },
      apply: function (p) {
        var season = U.seasonFrom(p.get("season"), U.optionNumbers(seasonSelect));
        seasonSelect.value = String(season);
        var load = state.season && state.season.season === season ? Promise.resolve() : loadSeason(season);
        return load.then(function () {
          if (!state.season) return;
          var snaps = state.season.snapshots, i = snaps.length - 1, date = p.get("date");
          snaps.forEach(function (s, j) { if (s.date === date) i = j; });
          dateSelect.value = String(i);
          // the conference list is the snapshot's own; match the link's slug once it's filled
          state.standingsConf = ALL;
          return renderStandings().then(function () {
            var c = confFromSlug(confSelect, p.get("conf"));
            if (c !== ALL) { state.standingsConf = c; return renderStandings(); }
          });
        });
      },
    },
    "team-summary": {
      query: function (add) {
        if (tsTeamSelect.value) add("team", tsTeamSelect.value);
        if (state.tsView === "single") {
          add("view", "single");
          if (tsTeamSelect.value && tsSeasonSelect.value) add("season", tsSeasonSelect.value);
        } else if (tsDateTypeSelect.value === "eor") {
          add("snap", "eor");
        }
        if (state.tsConf !== ALL) add("conf", confSlug(state.tsConf));
      },
      apply: function (p) {
        state.tsConf = confFromSlug(tsConfSelect, p.get("conf"));
        tsConfSelect.value = state.tsConf;
        populateTeamSelect();
        state.tsView = p.get("view") === "single" ? "single" : "cross";
        U.setPills("tsViewPills", state.tsView);
        tsSeasonSelect.hidden = state.tsView !== "single";
        tsDateTypeSelect.hidden = state.tsView !== "cross";
        tsDateTypeSelect.value = p.get("snap") === "eor" ? "eor" : "eos";
        var slug = p.get("team");
        if (!slug || !U.hasOption(tsTeamSelect, slug)) {
          tsTeamSelect.value = "";
          tsChartWrap.hidden = true;
          document.getElementById("tsDisruptedTop").hidden = true;
          document.getElementById("tsDisruptedBottom").hidden = true;
          tsTableWrap.innerHTML = '<p class="sport-loading">Select a team above</p>';
          return Promise.resolve();
        }
        tsTeamSelect.value = slug;
        return loadTeam(slug, p.get("season"));
      },
    },
  };

  // ═══════════════════════════════ init ═══════════════════════════════

  url = U.create({ tabs: URL_TABS, activateTab: activateTab });
  U.steppers();   // ◀ ▶ around every Season / Date dropdown (sports-url.js)

  buildPills("tsViewPills", state.tsView, onTsView, TS_VIEW_OPTS);
  tsSeasonSelect.hidden = true;

  Promise.all([getJson("/seasons_index.json"), loadTeamsIndex()]).then(function (res) {
    var data = res[0];
    state.seasonsIndex = data;
    state.disruptedSeasons = data.disrupted_seasons || {};
    document.getElementById("cbbDateRange").textContent = "Ratings include games from " + fmtDate(data.first_date) + " to " + fmtDate(data.last_date);
    if (data.generated_at) {
      var refreshed = new Date(data.generated_at);
      document.getElementById("cbbRefreshed").textContent = "Last refreshed: " + refreshed.toLocaleString(undefined, {
        year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
      });
    }
    seasonSelect.innerHTML = data.seasons.map(function (y) { return '<option value="' + y + '">' + fmtSeason(y) + "</option>"; }).join("");
    seasonSelect.value = String(data.seasons[0]);
    var ready = {
      "standings": loadSeason(data.seasons[0]),
      "daily-matchups": loadDailyMatchups(),
      "team-summary": Promise.resolve(),
      "league-history": loadChampions(),
      "goat": loadGoat(),
    };
    url.start(ready, [ready["standings"]]);
  }).catch(function () {
    standingsTableWrap.innerHTML = '<p class="sport-error">Could not load standings</p>';
  });
})();
