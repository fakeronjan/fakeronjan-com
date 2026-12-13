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
    state.userPickedTab = true;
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
      // Reserve the Top Rivals card's space before the chart measures its width (as SALAAM)
      if (state.rvIndex) tsRivals.hidden = false;
      drawChart(rows, isSingle);
      renderTopRivals(slug, isSingle ? tsSeasonSelect.value : "all");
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

  var HIST_KEY = "NCAA";
  function histSlug(t) { return t.team; }
  function histSeasonInner(e) { return fmtSeason(e.season) + seasonTag(e.season); }
  var HIST_COPY = {
    bestChamps: "Top 10 champions by overall Rating. The strongest teams ever to win a national title.",
    worstChamps: "Bottom 10 champions by overall Rating. The weakest teams ever to win a national title.",
    bestLosers: "Top 10 runner-ups by overall Rating. The strongest teams ever to lose a national title game.",
    worstLosers: "Bottom 10 runner-ups by overall Rating. The weakest teams ever to lose a national title game.",
    bestOff: "Top 10 champions by Offense rating. The most explosive offenses ever to win a national title.",
    worstOff: "Bottom 10 champions by Offense rating. The weakest offenses ever to ride a championship defense.",
    bestDef: "Top 10 champions by Defense rating. The most suffocating defenses ever to win a national title.",
    worstDef: "Bottom 10 champions by Defense rating. The weakest defenses ever to win on the back of an elite offense.",
    bestMatchup: "Top 10 by pre-final matchup quality. Formula: max(Rating) + 2 × min(Rating), which weights the weaker team double to reward balanced strength over one-sided star power.",
    worstMatchup: "Bottom 10 by pre-final matchup quality. Formula: max(Rating) + 2 × min(Rating), which weights the weaker team double to penalize lopsided matchups over evenly-mediocre ones.",
    closest: "Top 10 by smallest pre-final rating gap. Signed diff is from the champion's POV (negative = upset).",
    blowout: "Top 10 by largest pre-final rating gap. The biggest predicted mismatches, regardless of who actually won.",
    upsets: function (n) { return n + " national title games where the model picked the loser by pre-final rating. Sorted from biggest upset down."; },
    repeat: function (n, s) { return n + " repeat-championship runs (" + s + " total seasons across consecutive titles)."; },
    rematches: function (g, m, k) { return g + " national title game rematch groups (" + m + " total meetings). A group continues as long as the same two teams meet again within " + k + " years."; },
    leap: "Top 10 champions by rating gained from Selection Sunday to the end of the tournament. The teams that leveled up the most over their title run.",
    leapSub: "Season &rarr; Tournament",
    favorites: "Top 10 champions based on odds to win it all on Selection Sunday",
    longShots: "Bottom 10 champions based on odds to win it all on Selection Sunday",
  };
  // ── League History lists (port of DILLON's sports-nfl.js) ────────────────
  // The pro sites' 18 lists for the national title game. A champion row is one
  // champion of one season: a split-title season's co-champion is its own row
  // (with no runner-up), and a season with no title game (college football's
  // poll era, 1982-1997) appears in the champion lists only.

  var historyRankNote = document.getElementById("historyRankNote");
  var historyRankTableWrap = document.getElementById("historyRankTableWrap");
  var PRE_FINAL_MODES = ["best-matchup", "worst-matchup", "closest", "blowout", "upset"];
  var OFF_MODES = ["best-off-champs", "worst-off-champs"];
  var DEF_MODES = ["best-def-champs", "worst-def-champs"];

  function preFinalView(t) { return t && Object.assign({}, t, { rating: t.rating_pre, rank: t.rank_pre, playoff_record: t.playoff_record_pre }); }
  function offView(t) { return t && Object.assign({}, t, { rating: t.rating_o, rank: t.rank_o }); }
  function defView(t) { return t && Object.assign({}, t, { rating: t.rating_d, rank: t.rank_d }); }
  function fmtSigned(n) { return (n >= 0 ? "+" : "") + n.toFixed(2); }
  function flipScore(s) {
    var m = s && s.match(/^(\d+)-(\d+)$/);
    return m ? m[2] + "-" + m[1] : s;
  }
  function countStr(t) {
    if (t.title_count) return ' <span class="dim-pct">(' + t.title_count + " 👑)</span>";
    if (t.runner_up_count) return ' <span class="dim-pct">(' + t.runner_up_count + " 🥈)</span>";
    return "";
  }

  // One row per champion: [{e, champ, ru, score}], newest first; co-champions get ru null.
  function champRows() {
    var out = [];
    (state.championsData[HIST_KEY] || []).forEach(function (e) {
      if (!e.champion) return;
      out.push({ e: e, season: e.season, champ: e.champion, ru: e.runner_up || null, score: e.final_score || "" });
      if (e.co_champion) out.push({ e: e, season: e.season, champ: e.co_champion, ru: null, score: "" });
    });
    return out;
  }
  // Title games: seasons with a champion and a runner-up who met.
  function titleGames() {
    return (state.championsData[HIST_KEY] || []).filter(function (e) { return e.champion && e.runner_up && e.final_score; });
  }

  function rankSeasonCell(e) {
    return '<td class="season-cell linked" data-season-link="' + e.season + '">' + histSeasonInner(e) + "</td>";
  }

  function rankTeamBlock(t, bg, season, sortReact) {
    if (!t) return '<td class="' + bg + ' sport-dim-dash" style="text-align:center" colspan="3">-</td>';
    var label = t.display_name || t.team;
    var slug = histSlug(t);
    var teamTd = slug
      ? '<td class="' + bg + ' team-cell linked" data-team-slug="' + slug + '" data-season="' + season + '">' + label + countStr(t) + "</td>"
      : '<td class="' + bg + ' team-cell">' + label + countStr(t) + "</td>";
    var reactClass = bg + " rating-cell col-od" + (sortReact ? " sort-col" : "");
    return (
      teamTd +
      '<td class="' + reactClass + '">' + fmtOD(t.rating, t.rank) + "</td>" +
      '<td class="' + bg + ' col-hide-mobile col-record">' + fmtRecordSmart(t.regular_record, t.playoff_record) + "</td>"
    );
  }

  function renderRankingTable(rows, mode, metricLabel) {
    var showCombined = mode === "matchup";
    var showDiff = mode === "spread";
    var isPre = showCombined || showDiff;
    var loserFocal = mode === "loser-vs-champ";
    var leftLabel = loserFocal ? "Runner-Up" : "Champion";
    var rightLabel = loserFocal ? "Champion" : "Runner-Up";
    var preTag = isPre ? '<div class="sub-line">(pre-final)</div>' : "";
    var metricHeader = showCombined
      ? '<th class="sort-col">Quality' + preTag + "</th>"
      : showDiff
      ? '<th class="sort-col">Pred. Diff' + preTag + "</th>"
      : "";
    var label = metricLabel || "Rating";
    var sortLeftReact = !isPre;
    var leftReactHeader = sortLeftReact
      ? '<th class="col-champ col-od sort-col">' + label + "</th>"
      : '<th class="col-champ col-od">' + label + preTag + "</th>";

    var head =
      '<th class="col-rank">#</th><th class="col-rank">Season</th>' +
      '<th class="col-champ">' + leftLabel + "</th>" +
      leftReactHeader +
      '<th class="col-champ col-hide-mobile col-record">W-L</th>' +
      '<th class="divider-col">Score</th>' +
      '<th class="col-ru">' + rightLabel + "</th>" +
      '<th class="col-ru col-od">' + label + preTag + "</th>" +
      '<th class="col-ru col-hide-mobile col-record">W-L</th>' +
      metricHeader;

    var body = rows.map(function (e, i) {
      var leftTeam = loserFocal ? e.loser : e.champ;
      var rightTeam = loserFocal ? e.champ : e.loser;
      var metricCell = "";
      if (showCombined) {
        metricCell = '<td class="sort-col rating-cell">' + e.quality.toFixed(2) + "</td>";
      } else if (showDiff) {
        var cls = e.diff >= 0 ? "bar-pos" : "bar-neg";
        metricCell = '<td class="sort-col rating-cell ' + cls + '">' + fmtSigned(e.diff) + "</td>";
      }
      var displayScore = loserFocal ? flipScore(e.score) : e.score;
      return (
        "<tr>" +
        '<td class="col-rank">' + (i + 1) + "</td>" +
        rankSeasonCell(e) +
        rankTeamBlock(leftTeam, "col-champ", e.season, sortLeftReact) +
        '<td class="divider-col">' + (displayScore || '<span class="sport-dim-dash">-</span>') + "</td>" +
        rankTeamBlock(rightTeam, "col-ru", e.season, false) +
        metricCell +
        "</tr>"
      );
    }).join("");

    return '<table class="sport-table"><thead><tr>' + head + "</tr></thead><tbody>" + body + "</tbody></table>";
  }

  function renderRankings(rankType) {
    if (!state.championsData) return;
    if (rankType === "repeat-champs") return renderRepeatChamps();
    if (rankType === "rematches") return renderRematches();
    if (rankType === "biggest-leap") return renderBiggestLeap();
    if (rankType === "biggest-favorites") return renderTitleOddsList("high");
    if (rankType === "longest-shots") return renderTitleOddsList("low");

    var isOff = OFF_MODES.indexOf(rankType) !== -1;
    var isDef = DEF_MODES.indexOf(rankType) !== -1;
    var isPre = PRE_FINAL_MODES.indexOf(rankType) !== -1;
    var champList = ["best-champs", "worst-champs", "best-off-champs", "worst-off-champs", "best-def-champs", "worst-def-champs"].indexOf(rankType) !== -1;
    var metricLabel = isOff ? "Offense" : isDef ? "Defense" : "Rating";
    var view = isPre ? preFinalView : isOff ? offView : isDef ? defView : function (t) { return t; };

    // Champion lists rank every champion; runner-up and matchup lists need a title game.
    var base = champList ? champRows() : titleGames().map(function (e) {
      return { e: e, season: e.season, champ: e.champion, ru: e.runner_up, score: e.final_score };
    });
    var rows = base.map(function (b) {
      var c = view(b.champ), r = view(b.ru);
      if (c.rating == null || (!champList && (!r || r.rating == null))) return null;
      var hi = r ? Math.max(c.rating, r.rating) : c.rating;
      var lo = r ? Math.min(c.rating, r.rating) : c.rating;
      return { season: b.season, era: b.e.era, score: b.score, champ: c, loser: r, quality: hi + 2 * lo, diff: r ? c.rating - r.rating : 0 };
    }).filter(Boolean);

    var sorted, note, mode;
    switch (rankType) {
      case "best-champs":
        sorted = rows.slice().sort(function (a, b) { return b.champ.rating - a.champ.rating; }).slice(0, 10);
        note = HIST_COPY.bestChamps; mode = "team-vs-opp"; break;
      case "worst-champs":
        sorted = rows.slice().sort(function (a, b) { return a.champ.rating - b.champ.rating; }).slice(0, 10);
        note = HIST_COPY.worstChamps; mode = "team-vs-opp"; break;
      case "best-losers":
        sorted = rows.slice().sort(function (a, b) { return b.loser.rating - a.loser.rating; }).slice(0, 10);
        note = HIST_COPY.bestLosers; mode = "loser-vs-champ"; break;
      case "worst-losers":
        sorted = rows.slice().sort(function (a, b) { return a.loser.rating - b.loser.rating; }).slice(0, 10);
        note = HIST_COPY.worstLosers; mode = "loser-vs-champ"; break;
      case "best-off-champs":
        sorted = rows.slice().sort(function (a, b) { return b.champ.rating - a.champ.rating; }).slice(0, 10);
        note = HIST_COPY.bestOff; mode = "team-vs-opp"; break;
      case "worst-off-champs":
        sorted = rows.slice().sort(function (a, b) { return a.champ.rating - b.champ.rating; }).slice(0, 10);
        note = HIST_COPY.worstOff; mode = "team-vs-opp"; break;
      case "best-def-champs":
        sorted = rows.slice().sort(function (a, b) { return b.champ.rating - a.champ.rating; }).slice(0, 10);
        note = HIST_COPY.bestDef; mode = "team-vs-opp"; break;
      case "worst-def-champs":
        sorted = rows.slice().sort(function (a, b) { return a.champ.rating - b.champ.rating; }).slice(0, 10);
        note = HIST_COPY.worstDef; mode = "team-vs-opp"; break;
      case "best-matchup":
        sorted = rows.slice().sort(function (a, b) { return b.quality - a.quality; }).slice(0, 10);
        note = HIST_COPY.bestMatchup; mode = "matchup"; break;
      case "worst-matchup":
        sorted = rows.slice().sort(function (a, b) { return a.quality - b.quality; }).slice(0, 10);
        note = HIST_COPY.worstMatchup; mode = "matchup"; break;
      case "closest":
        sorted = rows.slice().sort(function (a, b) { return Math.abs(a.diff) - Math.abs(b.diff); }).slice(0, 10);
        note = HIST_COPY.closest; mode = "spread"; break;
      case "blowout":
        sorted = rows.slice().sort(function (a, b) { return Math.abs(b.diff) - Math.abs(a.diff); }).slice(0, 10);
        note = HIST_COPY.blowout; mode = "spread"; break;
      case "upset":
        sorted = rows.filter(function (r) { return r.diff < 0; }).sort(function (a, b) { return a.diff - b.diff; });
        note = HIST_COPY.upsets(sorted.length); mode = "spread"; break;
      default:
        sorted = []; note = ""; mode = "team-vs-opp";
    }

    historyRankNote.textContent = note;
    historyRankTableWrap.innerHTML = sorted.length ? renderRankingTable(sorted, mode, metricLabel) : '<p class="sport-loading">No data</p>';
    attachLinks(historyRankTableWrap);
  }

  var PAIR_HEAD =
    '<th class="col-rank">Season</th><th class="col-champ">Champion</th>' +
    '<th class="col-champ col-od">Rating</th>' +
    '<th class="col-champ col-hide-mobile col-record">W-L</th>' +
    '<th class="divider-col">Score</th>' +
    '<th class="col-ru">Runner-Up</th><th class="col-ru col-od">Rating</th>' +
    '<th class="col-ru col-hide-mobile col-record">W-L</th>';

  function pairRow(x, isPairEnd) {
    var rowClass = isPairEnd ? ' class="row-group-end"' : "";
    return (
      "<tr" + rowClass + ">" +
      rankSeasonCell(x.e) +
      rankTeamBlock(x.champ, "col-champ", x.season, false) +
      '<td class="divider-col">' + (x.score || '<span class="sport-dim-dash">-</span>') + "</td>" +
      rankTeamBlock(x.ru, "col-ru", x.season, false) +
      "</tr>"
    );
  }

  // Consecutive titles by the same team (a co-title counts).
  function renderRepeatChamps() {
    var rows = champRows().slice().sort(function (a, b) { return a.season - b.season; });
    var byTeam = {};
    rows.forEach(function (x) { (byTeam[histSlug(x.champ) || x.champ.team] = byTeam[histSlug(x.champ) || x.champ.team] || []).push(x); });
    var runs = [];
    Object.keys(byTeam).forEach(function (k) {
      var list = byTeam[k], current = [list[0]];
      for (var i = 1; i < list.length; i++) {
        if (list[i].season - list[i - 1].season === 1) current.push(list[i]);
        else { if (current.length >= 2) runs.push(current); current = [list[i]]; }
      }
      if (current.length >= 2) runs.push(current);
    });
    runs.sort(function (a, b) { return b[b.length - 1].season - a[a.length - 1].season; });

    var totalSeasons = runs.reduce(function (sum, r) { return sum + r.length; }, 0);
    historyRankNote.textContent = HIST_COPY.repeat(runs.length, totalSeasons);
    if (!runs.length) {
      historyRankTableWrap.innerHTML = '<p class="sport-loading">No repeat champions in this dataset</p>';
      return;
    }
    var body = runs.map(function (run) {
      var rev = run.slice().reverse();
      return rev.map(function (x, i) { return pairRow(x, i === rev.length - 1); }).join("");
    }).join("");
    historyRankTableWrap.innerHTML = '<table class="sport-table"><thead><tr>' + PAIR_HEAD + "</tr></thead><tbody>" + body + "</tbody></table>";
    attachLinks(historyRankTableWrap);
  }

  function renderRematches() {
    var REMATCH_GAP_THRESHOLD = 5;
    var entries = titleGames()
      .filter(function (e) { return e.champion.rating != null && e.runner_up.rating != null; })
      .sort(function (a, b) { return a.season - b.season; });

    function pairKey(e) { return [histSlug(e.champion) || e.champion.team, histSlug(e.runner_up) || e.runner_up.team].sort().join("|"); }
    var meetingsByPair = {};
    entries.forEach(function (e) {
      var k = pairKey(e);
      (meetingsByPair[k] = meetingsByPair[k] || []).push(e);
    });

    var groups = [];
    Object.keys(meetingsByPair).forEach(function (k) {
      var list = meetingsByPair[k];
      var current = [list[0]];
      for (var i = 1; i < list.length; i++) {
        var gap = list[i].season - list[i - 1].season;
        if (gap > REMATCH_GAP_THRESHOLD) {
          if (current.length >= 2) groups.push(current);
          current = [list[i]];
        } else {
          current.push(list[i]);
        }
      }
      if (current.length >= 2) groups.push(current);
    });
    groups.sort(function (a, b) { return b[b.length - 1].season - a[a.length - 1].season; });

    var totalMeetings = groups.reduce(function (sum, g) { return sum + g.length; }, 0);
    historyRankNote.textContent = HIST_COPY.rematches(groups.length, totalMeetings, REMATCH_GAP_THRESHOLD);
    if (!groups.length) {
      historyRankTableWrap.innerHTML = '<p class="sport-loading">No qualifying rematches</p>';
      return;
    }
    var body = groups.map(function (group) {
      var rev = group.slice().reverse();
      return rev.map(function (e, i) {
        return pairRow({ e: e, season: e.season, champ: e.champion, ru: e.runner_up, score: e.final_score }, i === rev.length - 1);
      }).join("");
    }).join("");
    historyRankTableWrap.innerHTML = '<table class="sport-table"><thead><tr>' + PAIR_HEAD + "</tr></thead><tbody>" + body + "</tbody></table>";
    attachLinks(historyRankTableWrap);
  }

  function champTeamTd(c, season) {
    var label = c.display_name || c.team;
    var slug = histSlug(c);
    return slug
      ? '<td class="team-cell linked" data-team-slug="' + slug + '" data-season="' + season + '">' + label + countStr(c) + "</td>"
      : '<td class="team-cell">' + label + countStr(c) + "</td>";
  }

  function renderBiggestLeap() {
    var rows = champRows()
      .filter(function (x) { return x.champ.rating != null && x.champ.rating_rs != null; })
      .map(function (x) { return { x: x, c: x.champ, rs: x.champ.rating_rs, ps: x.champ.rating, leap: x.champ.rating - x.champ.rating_rs }; })
      .sort(function (a, b) { return b.leap - a.leap; })
      .slice(0, 10);

    historyRankNote.textContent = HIST_COPY.leap;
    if (!rows.length) {
      historyRankTableWrap.innerHTML = '<p class="sport-loading">No data</p>';
      return;
    }
    var body = rows.map(function (r, i) {
      var c = r.c;
      var sign = r.leap >= 0 ? "+" : "";
      return (
        "<tr>" +
        '<td class="col-rank">' + (i + 1) + "</td>" +
        rankSeasonCell(r.x.e) +
        champTeamTd(c, r.x.season) +
        '<td class="col-hide-mobile col-record">' + fmtRecordSmart(c.regular_record, c.playoff_record) + "</td>" +
        '<td class="rating-cell">' + r.rs.toFixed(2) + " &rarr; " + r.ps.toFixed(2) + "</td>" +
        '<td class="sort-col rating-cell col-od">' + sign + r.leap.toFixed(2) + "</td>" +
        "</tr>"
      );
    }).join("");
    historyRankTableWrap.innerHTML =
      '<table class="sport-table sport-table-narrow"><thead><tr>' +
      '<th class="col-rank">#</th><th class="col-rank">Season</th><th>Champion</th><th class="col-hide-mobile col-record">W-L</th>' +
      '<th>Rating<div class="sub-line">' + HIST_COPY.leapSub + '</div></th><th class="sort-col col-od">Rating Increase</th>' +
      "</tr></thead><tbody>" + body + "</tbody></table>";
    attachLinks(historyRankTableWrap);
  }

  function renderTitleOddsList(direction) {
    var rows = champRows()
      .filter(function (x) { return x.champ.rs_title_odds != null; })
      .map(function (x) { return { x: x, c: x.champ, odds: x.champ.rs_title_odds }; })
      .sort(function (a, b) { return direction === "high" ? b.odds - a.odds : a.odds - b.odds; })
      .slice(0, 10);

    historyRankNote.textContent = direction === "high" ? HIST_COPY.favorites : HIST_COPY.longShots;
    if (!rows.length) {
      historyRankTableWrap.innerHTML = '<p class="sport-loading">No data</p>';
      return;
    }
    var body = rows.map(function (r, i) {
      var c = r.c;
      var oddsRank = c.rs_title_odds_rank != null ? String(c.rs_title_odds_rank) : "-";
      return (
        "<tr>" +
        '<td class="col-rank">' + (i + 1) + "</td>" +
        rankSeasonCell(r.x.e) +
        champTeamTd(c, r.x.season) +
        '<td class="col-hide-mobile col-record">' + fmtRecordSmart(c.regular_record, c.playoff_record) + "</td>" +
        '<td class="col-hide-mobile col-rank sport-dim-rank">' + oddsRank + "</td>" +
        '<td class="sort-col rating-cell col-od">' + oddsPct(r.odds) + "</td>" +
        "</tr>"
      );
    }).join("");
    historyRankTableWrap.innerHTML =
      '<table class="sport-table sport-table-narrow"><thead><tr>' +
      '<th class="col-rank">#</th><th class="col-rank">Season</th><th>Champion</th><th class="col-hide-mobile col-record">W-L</th>' +
      '<th class="col-hide-mobile col-rank">Odds rank</th><th class="sort-col col-od">Title odds</th>' +
      "</tr></thead><tbody>" + body + "</tbody></table>";
    attachLinks(historyRankTableWrap);
  }

  function showRankCategory(cat) {
    var pills = document.querySelectorAll("#historyRankPills .pill");
    var firstInCat = null;
    pills.forEach(function (b) {
      var inCat = b.dataset.cat === cat;
      b.hidden = !inCat;
      if (inCat && !firstInCat) firstInCat = b;
    });
    var active = document.querySelector("#historyRankPills .pill.active");
    var target = active && active.dataset.cat === cat ? active : firstInCat;
    pills.forEach(function (b) { b.classList.remove("active"); });
    if (target) {
      target.classList.add("active");
      renderRankings(target.dataset.rank);
    }
  }

  document.getElementById("historyViewPills").addEventListener("click", function (e) {
    var btn = e.target.closest(".pill");
    if (!btn) return;
    document.querySelectorAll("#historyViewPills .pill").forEach(function (b) { b.classList.remove("active"); });
    btn.classList.add("active");
    var view = btn.dataset.hview;
    document.getElementById("historyListView").hidden = view !== "list";
    document.getElementById("historyRankingsView").hidden = view !== "rankings";
    if (view === "rankings") showRankCategory(btn.dataset.cat);
    writeUrl();
  });

  document.getElementById("historyRankPills").addEventListener("click", function (e) {
    var btn = e.target.closest(".pill");
    if (!btn) return;
    document.querySelectorAll("#historyRankPills .pill").forEach(function (b) { b.classList.remove("active"); });
    btn.classList.add("active");
    renderRankings(btn.dataset.rank);
    writeUrl();
  });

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

  // ═══════════════════════════════ Rivalries ══════════════════════════════
  // Every pair of schools that has met (rivalries/index.json, ranked pairs: 10+ meetings in 30 seasons),
  // sortable by any column, plus one page per pair (rivalries/pairs/<a>__<b>.json): the series, each team's
  // side of it, and every meeting with the Daily Matchups numbers going in. The college port of SALAAM's
  // Rivalries (sports-ncaafb.js); teams are school slugs, shown by school name.

  var rvNav = document.getElementById("cbbRvNav");
  var rvTeamSelect = document.getElementById("rvTeamSelect");
  var rvOppSelect = document.getElementById("rvOppSelect");
  var rvNote = document.getElementById("rvNote");
  var rvTitle = document.getElementById("rvTitle");
  var rvStamp = document.getElementById("rvStamp");
  var rvWrap = document.getElementById("rvWrap");
  var rvSplitWrap = document.getElementById("rvSplitWrap");
  var rvMeetWrap = document.getElementById("rvMeetWrap");
  state.rvPairs = {};
  state.rvSort = "score"; state.rvAsc = false;
  state.rvMeetSort = "date"; state.rvMeetAsc = false;

  var RV_SCORE_TITLE = "65% Zeitgeist, 35% Legacy, 0-100 (50 is average)";
  var RV_ZEIT_TITLE = "Recent meetings, NCAA tournament games, Final Fours and national championships, Juice";
  var RV_LEG_TITLE = "All-time meetings, NCAA tournament games, Final Fours and national championships, matchup quality";
  var RV_ADJ_TITLE = function (m) { return "Average " + m + " of their meetings, recent seasons weighted more"; };
  var RV_HIGH_TITLE = function () { return "Meetings at 80 or more, last 30 seasons"; };
  var RV_NCAA = { FF: 1, R64: 1, R32: 1, S16: 1, E8: 1, F4: 1, F: 1 };
  function rvNum(v) { return v == null ? '<span class="wm-dim">-</span>' : Math.round(v); }

  // Teams are school slugs; the school's name (this season's) is the label.
  function rvName(slug) { return state.rvCurrent[slug] || slug; }
  function rvLead(p, aw, bw) {
    if (aw === bw) return "Tied " + aw + "-" + bw;
    return aw > bw ? rvName(p.a) + " " + aw + "-" + bw : rvName(p.b) + " " + bw + "-" + aw;
  }
  function rvRec(rec) {
    var m = rec.match(/^(\d+)-(\d+)/);
    return [+m[1], +m[2]];
  }
  function rvTeamLink(slug) {
    return '<span class="team-link linked" data-team-slug="' + slug + '">' + rvName(slug) + "</span>";
  }
  function rvLead2(p, aw, bw) {
    if (aw === bw) return '<div class="od-val">Tied</div><div class="od-rank">' + aw + "-" + bw + "</div>";
    var lead = aw > bw;
    return '<div class="od-val">' + rvName(lead ? p.a : p.b) + '</div><div class="od-rank">' + (lead ? aw + "-" + bw : bw + "-" + aw) + "</div>";
  }
  // A meeting's round, from its postseason line: "Sweet 16", "NIT Quarterfinals", "Big Ten Tournament Final"
  function rvRound(m) {
    if (!m || !m.post) return "";
    var parts = m.post.split(" · ");
    if (parts[0] === "NCAA Tournament") return parts[1];
    return parts[0] + (parts[1] ? " " + parts[1] : "");
  }
  function rvWhen(m) { return m.date + (rvRound(m) ? " &middot; " + rvRound(m) : ""); }
  function rvCount(n, recStr, p) {
    if (!n) return '<span class="wm-dim">-</span>';
    var r = rvRec(recStr);
    return '<div class="od-val">' + n + '</div><div class="od-rank">' + rvLead(p, r[0], r[1]) + "</div>";
  }
  function rvLast(p) {
    var x = p.last_meeting;
    var w = x.home_pts > x.away_pts ? x.home : x.away;
    return '<div class="od-val">' + rvName(w) + " " + Math.max(x.home_pts, x.away_pts) + "-" + Math.min(x.home_pts, x.away_pts) +
      '</div><div class="od-rank">' + x.date + "</div>" + (rvRound(x) ? '<div class="od-rank">' + rvRound(x) + "</div>" : "");
  }
  function rvStreak(p) {
    if (!p.streak.n) return '<span class="wm-dim">-</span>';
    return '<div class="od-val">' + rvName(p.streak.team) + '</div><div class="od-rank">W' + p.streak.n + "</div>";
  }

  // One column list drives the rankings table and the pair page's summary row.
  var RV_COLS = [
    { key: "legacy", label: "Legacy", cls: "col-od col-hide-zl", title: RV_LEG_TITLE, val: function (p) { return p.legacy; }, html: function (p) { return rvNum(p.legacy); } },
    { key: "zeit", label: "Zeitgeist", cls: "col-od col-hide-zl", title: RV_ZEIT_TITLE, val: function (p) { return p.zeitgeist; }, html: function (p) { return rvNum(p.zeitgeist); } },
    { key: "score", label: "Rivalry Score", cls: "col-od", title: RV_SCORE_TITLE, val: function (p) { return p.score; }, html: function (p) { return rvNum(p.score); } },
    { key: "games", label: "Games", cls: "col-od rv-hide-720", val: function (p) { return p.games; }, html: function (p) { return p.games + '<div class="od-rank">' + fmtSeason(p.first) + " to " + fmtSeason(p.last) + "</div>"; } },
    { key: "series", label: "Series", cls: "col-od rv-series rv-nm", title: "Series leader and record", val: function (p) { return p.balance; }, html: function (p) { return rvLead2(p, p.a_w, p.b_w); } },
    { key: "ps", label: "NCAA Tournament", cls: "col-od", title: "NCAA tournament games", val: function (p) { return p.ps_games; }, html: function (p) { return rvCount(p.ps_games, p.ps_record, p); } },
    { key: "sb", label: "Final Fours", title: "Final Four and national championship games", cls: "col-od rv-hide-720", val: function (p) { return p.sb_games; }, html: function (p) { return rvCount(p.sb_games, p.sb_record, p); } },
    { key: "quality", label: "Quality", cls: "col-od col-hide-narrow", title: RV_ADJ_TITLE("Quality"), val: function (p) { return p.quality_adj; }, html: function (p) { return rvNum(p.quality_adj); } },
    { key: "stakes", label: "Stakes", cls: "col-od col-hide-narrow", title: RV_ADJ_TITLE("Stakes"), val: function (p) { return p.stakes_adj; }, html: function (p) { return rvNum(p.stakes_adj); } },
    { key: "juice", label: "Juice", cls: "col-od col-hide-narrow", title: RV_ADJ_TITLE("Juice"), val: function (p) { return p.juice_adj; }, html: function (p) { return rvNum(p.juice_adj); } },
    { key: "qhigh", label: "Quality 80+", cls: "col-od col-hide-wide", title: RV_HIGH_TITLE("Quality"), val: function (p) { return p.quality_high; }, html: function (p) { return p.quality_high; } },
    { key: "shigh", label: "Stakes 80+", cls: "col-od col-hide-wide", title: RV_HIGH_TITLE("Stakes"), val: function (p) { return p.stakes_high; }, html: function (p) { return p.stakes_high; } },
    { key: "jhigh", label: "Juice 80+", cls: "col-od col-hide-wide", title: RV_HIGH_TITLE("Juice"), val: function (p) { return p.juice_high; }, html: function (p) { return p.juice_high; } },
    { key: "close", label: "One-Possession", cls: "col-od col-hide-wide", title: "Meetings decided by 3 points or fewer", val: function (p) { return p.one_score; }, html: function (p) { return Math.round(p.one_score * 100) + "%"; } },
    { key: "streak", label: "Streak", cls: "col-od col-hide-tablet rv-nm", val: function (p) { return p.streak.n; }, html: rvStreak },
    { key: "last", label: "Last Meeting", cls: "col-od col-hide-tablet rv-nm", val: function (p) { return +p.last_meeting.date.replace(/-/g, ""); }, html: rvLast },
  ];
  // Mobile keeps the rivalry, its score, and the series.
  var RV_MOBILE_HIDE = { games: 1, ps: 1, sb: 1 };

  function rvHead(cols, sortKey, asc, attr) {
    return cols.map(function (c) {
      var on = c.key === sortKey;
      var cls = (c.cls || "") + (RV_MOBILE_HIDE[c.key] ? " col-hide-mobile" : "") + (on ? " sort-active" : "");
      return '<th class="' + cls + '"' + (c.title ? ' title="' + c.title + '"' : "") + '><button type="button" class="th-sort" ' + attr + '="' + c.key + '">' +
        c.label + (on ? ' <span class="sort-arrow">' + (asc ? "&uarr;" : "&darr;") + "</span>" : "") + "</button></th>";
    }).join("");
  }
  function rvCells(p, sortKey) {
    return RV_COLS.map(function (c) {
      var cls = (c.cls || "") + (RV_MOBILE_HIDE[c.key] ? " col-hide-mobile" : "") + (c.key === sortKey ? " sort-active" : "");
      return '<td class="' + cls + '">' + c.html(p) + "</td>";
    }).join("");
  }

  // A season's table: the current one comes with index.json (through the latest games); completed seasons
  // load from seasons/<year>.json.
  var rvSeasonSelect = document.getElementById("rvSeasonSelect");
  state.rvSeasonDocs = {};
  state.rvCurrent = {};
  // Rivalries files store tables as {cols, rows}; unpack once on load.
  function rvDoc(doc) {
    if (doc.pairs && doc.pairs.cols) doc.pairs = rowsOf(doc.pairs);
    return doc;
  }
  function rvPairDoc(d) {
    if (d.meetings && d.meetings.cols) d.meetings = rowsOf(d.meetings);
    return d;
  }
  function rvUseSeason(doc) {
    state.rvSeason = doc.season;
    state.rvRows = doc.pairs;
    state.rvBySlug = {};
    doc.pairs.forEach(function (p) {
      state.rvCurrent[p.a] = p.current_names[0];
      state.rvCurrent[p.b] = p.current_names[1];
      state.rvBySlug[p.slug] = p;
    });
  }
  function rvLoadSeason(season) {
    var have = state.rvSeasonDocs[season];
    var p = have ? Promise.resolve(have) : getJson("/rivalries/seasons/" + season + ".json").then(rvDoc);
    return p.then(function (doc) {
      state.rvSeasonDocs[season] = doc;
      rvUseSeason(doc);
      rvSeasonSelect.value = String(season);
    });
  }

  function loadRivalries() {
    return Promise.all([getJson("/rivalries/index.json"), getJson("/rivalries/scores.json").catch(function () { return {}; })])
      .then(function (res) {
        var idx = rvDoc(res[0]);
        state.rvIndex = idx;
        state.rvScores = res[1];
        state.rvIndexBySlug = {};
        idx.pairs.forEach(function (p) { state.rvIndexBySlug[p.slug] = p; });
        state.rvSeasonDocs[idx.season] = idx;
        rvUseSeason(idx);
        rvSeasonSelect.innerHTML = idx.seasons.map(function (y) { return '<option value="' + y + '">' + fmtSeason(y) + "</option>"; }).join("");
        rvSeasonSelect.value = String(idx.season);
        rvSeasonSelect.onchange = function () { rvLoadSeason(Number(rvSeasonSelect.value)).then(function () { renderRivalries(); writeUrl(); }); };
        rvNav.hidden = false;
        if (tsTeamSelect.value) renderTopRivals(tsTeamSelect.value, state.tsView === "single" ? tsSeasonSelect.value : "all");
        var opts = '<option value="">- Any team -</option>' + state.teamsIndex.map(function (t) {
          return '<option value="' + t.slug + '">' + t.display_name + "</option>";
        }).join("");
        rvTeamSelect.innerHTML = opts;
        rvOppSelect.innerHTML = opts.replace("- Any team -", "- Any opponent -");
        rvTeamSelect.onchange = rvOppSelect.onchange = function () { renderRivalries(); writeUrl(); };
        renderRivalries();
      })
      .catch(function () {});
  }

  // A team picked in one dropdown is greyed out in the other; the clear button shows once anything is picked.
  var rvClear = document.getElementById("rvClear");
  function rvSyncSelects() {
    [[rvTeamSelect, rvOppSelect], [rvOppSelect, rvTeamSelect]].forEach(function (pr) {
      Array.prototype.forEach.call(pr[0].options, function (o) { o.disabled = !!o.value && o.value === pr[1].value; });
    });
    rvClear.hidden = !rvTeamSelect.value && !rvOppSelect.value;
  }
  rvClear.addEventListener("click", function () {
    rvTeamSelect.value = ""; rvOppSelect.value = "";
    renderRivalries();
    writeUrl(true);
  });

  function renderRivalries() {
    if (rvTeamSelect.value && rvTeamSelect.value === rvOppSelect.value) rvOppSelect.value = "";
    rvSyncSelects();
    var ta = rvTeamSelect.value, tb = rvOppSelect.value;
    if (ta && tb && ta !== tb) return renderRivalryPair(ta, tb);
    rvTitle.hidden = true; rvStamp.innerHTML = ""; rvSplitWrap.innerHTML = ""; rvMeetWrap.innerHTML = ""; rvChartBox.hidden = true;
    var only = ta || tb;
    var pairs = state.rvRows.filter(function (p) { return !only || p.a === only || p.b === only; });
    var col = RV_COLS.filter(function (c) { return c.key === state.rvSort; })[0];
    pairs = pairs.slice().sort(function (x, y) {
      var a = col.val(x), b = col.val(y);
      if (a == null || b == null) { if (a != null) return -1; if (b != null) return 1; }
      else { var d = a - b; if (d) return state.rvAsc ? d : -d; }
      return (x.rank || 1e9) - (y.rank || 1e9);
    });
    var byScore = state.rvSort === "score" && !state.rvAsc;
    rvNote.textContent = "";
    var rows = pairs.map(function (p, i) {
      return '<tr class="rv-row" data-rv-slug="' + p.slug + '">' +
        '<td class="col-rank">' + (byScore ? (p.rank ? fmtRankMove(p.rank, p.prev_rank) : "-") : i + 1) + "</td>" +
        '<td class="rv-pair"><div>' + rvTeamLink(p.a) + "</div><div>" + rvTeamLink(p.b) + "</div></td>" +
        rvCells(p, state.rvSort) + "</tr>";
    }).join("");
    rvWrap.innerHTML = '<table class="sport-table rv-table rv-long"><thead><tr><th class="col-num">Rank</th><th>Rivalry</th>' +
      rvHead(RV_COLS, state.rvSort, state.rvAsc, "data-rvsort") + "</tr></thead><tbody>" + rows + "</tbody></table>";
    attachLinks(rvWrap);
    rvWrap.querySelectorAll(".rv-row").forEach(function (tr) {
      tr.addEventListener("click", function () {
        var p = state.rvBySlug[tr.dataset.rvSlug];
        rvTeamSelect.value = p.a;
        rvOppSelect.value = p.b;
        renderRivalries();
        writeUrl(true);
      });
    });
  }

  rvWrap.addEventListener("click", function (e) {
    var b = e.target.closest("[data-rvsort]");
    if (!b) return;
    e.stopPropagation();
    var k = b.dataset.rvsort;
    if (k === state.rvSort) state.rvAsc = !state.rvAsc;
    else { state.rvSort = k; state.rvAsc = false; }
    renderRivalries();
    writeUrl();
  });

  function rvTeamDisplay(slug) {
    var t = state.teamsIndex.filter(function (x) { return x.slug === slug; })[0];
    return t ? t.display_name : rvName(slug);
  }

  function renderRivalryPair(ta, tb) {
    var ab = [ta, tb].sort();
    var slug = ab[0] + "__" + ab[1];
    var p = state.rvBySlug[slug] || state.rvIndexBySlug[slug];
    rvTitle.hidden = false;
    rvTitle.textContent = rvTeamDisplay(ta) + " vs. " + rvTeamDisplay(tb);
    if (!p) {
      // Not in this season's table: the pair file has every meeting if they're ranked in some season.
      rvNote.textContent = "";
      rvWrap.innerHTML = ""; rvStamp.innerHTML = ""; rvSplitWrap.innerHTML = ""; rvChartBox.hidden = true;
      rvMeetWrap.innerHTML = '<p class="sport-loading">Loading meetings...</p>';
      var cached = state.rvPairs[slug];
      return (cached ? Promise.resolve(cached) : getJson("/rivalries/pairs/" + slug + ".json").then(rvPairDoc))
        .then(function (d) {
          state.rvPairs[slug] = d;
          if (rvTeamSelect.value === ta && rvOppSelect.value === tb) renderRivalryDetail(d, ta, tb);
        })
        .catch(function () { rvMeetWrap.innerHTML = '<p class="sport-loading">These two have met fewer than 10 times in any 30-season window since ' + fmtSeason(state.rvIndex.metrics_from) + "</p>"; });
    }
    rvNote.textContent = "";
    rvWrap.innerHTML = '<table class="sport-table rv-table rv-long"><thead><tr><th class="col-num">Rank</th>' +
      rvHead(RV_COLS, null, false, "data-rvnosort") + "</tr></thead><tbody><tr>" +
      '<td class="col-rank">' + (p.rank ? fmtRankMove(p.rank, p.prev_rank) : "-") + "</td>" + rvCells(p, null) + "</tr></tbody></table>";
    rvWrap.querySelectorAll(".th-sort").forEach(function (b) { b.disabled = true; });
    var have = state.rvPairs[slug];
    var load = have ? Promise.resolve(have) : getJson("/rivalries/pairs/" + slug + ".json").then(rvPairDoc);
    rvMeetWrap.innerHTML = '<p class="sport-loading">Loading meetings...</p>';
    return load.then(function (d) {
      state.rvPairs[slug] = d;
      if (rvTeamSelect.value === ta && rvOppSelect.value === tb) renderRivalryDetail(d, ta, tb);
    });
  }

  // Each team's side: wins by venue, NCAA tournament and Final Four wins, scoring.
  function rvSplit(d, team) {
    var o = { w: 0, l: 0, hw: 0, hl: 0, aw: 0, al: 0, nw: 0, nl: 0, pw: 0, pl: 0, sw: 0, sl: 0, pf: 0, pa: 0, best: null };
    d.meetings.forEach(function (m) {
      var home = m.home === team;
      var us = home ? m.home_pts : m.away_pts, them = home ? m.away_pts : m.home_pts;
      var r = us > them ? "w" : "l";
      o[r]++;
      var v = m.neutral ? "n" : home ? "h" : "a";
      o[v + r]++;
      if (RV_NCAA[m.round]) o["p" + r]++;
      if (m.round === "F4" || m.round === "F") o["s" + r]++;
      o.pf += us; o.pa += them;
      if (r === "w" && (!o.best || us - them > o.best.margin)) o.best = { margin: us - them, m: m, us: us, them: them };
    });
    return o;
  }

  function rvGameObj(m) {
    // Shape a meeting like a Daily Matchups game so its cell renderers apply.
    return {
      home: m.home, away: m.away, neutral: m.neutral, kickoff: m.kickoff, post: m.post,
      home_rank: m.home_rank, away_rank: m.away_rank,
      home_record: m.home_record || "", away_record: m.away_record || "",
      p_home: m.p_home, result: { home: m.home_pts, away: m.away_pts },
      stakes: m.odds || null, quality: m.quality, stakes_score: m.stakes, juice: m.juice,
    };
  }

  var RV_MEET_COLS = [
    { key: "date", label: "Season", cls: "col-hide-mobile rv-hide-720", val: function (m) { return +m.date.replace(/-/g, ""); } },
    { key: "quality", label: "Quality", cls: "col-od col-hide-mobile rv-hide-m8", title: DM_QUALITY_TITLE, val: function (m) { return m.quality; } },
    { key: "stakes", label: "Stakes", cls: "col-od col-hide-mobile rv-hide-m8", title: DM_STAKES_TITLE, val: function (m) { return m.stakes; } },
    { key: "juice", label: "Juice", cls: "col-od", title: DM_JUICE_TITLE, val: function (m) { return m.juice; } },
  ];

  // ── Rating timeline: both teams' rating at the end of each season from the first meeting on. Each team
  // keeps one of its two colors for the whole chart, whichever pair of colors differs most, so no two
  // rivals share a look. A season's marker sits on the line of the team that won the season's series: an
  // NCAA tournament win larger, a national championship game win a star.
  var rvChartBox = document.getElementById("rvChartBox");
  var rvChart = document.getElementById("rvChart");
  var rvChartKey = document.getElementById("rvChartKey");

  function rvLab(h) {
    var c = [1, 3, 5].map(function (i) { var v = parseInt(h.substr(i, 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    var x = (c[0] * 0.4124 + c[1] * 0.3576 + c[2] * 0.1805) / 0.95047, y = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722, z = (c[0] * 0.0193 + c[1] * 0.1192 + c[2] * 0.9505) / 1.08883;
    function f(t) { return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; }
    x = f(x); y = f(y); z = f(z);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }
  function rvDE(a, b) { var p = rvLab(a), q = rvLab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); }
  function rvLoadTeam(slug) {
    if (state.teamCache[slug]) return Promise.resolve(state.teamCache[slug]);
    return getJson("/teams/" + slug + ".json").then(function (d) {
      Object.keys(d.seasons).forEach(function (s) { d.seasons[s].rows = rowsOf({ cols: d.cols, rows: d.seasons[s].rows }); });
      state.teamCache[slug] = d;
      return d;
    });
  }
  function rvSeasonEnd(tf, s) {
    var x = tf && tf.seasons[s];
    if (!x || !x.rows.length) return null;
    var fin = x.rows.filter(function (r) { return r.final; })[0];
    return fin || x.rows[x.rows.length - 1];
  }

  function rvSeasonHover(season, gs, teams, wins) {
    var wa = wins[teams[0]] || 0, wb = wins[teams[1]] || 0;
    var head = wa === wb ? "Split " + wa + "-" + wb : (wa > wb ? rvName(teams[0]) + " " + wa + "-" + wb : rvName(teams[1]) + " " + wb + "-" + wa);
    var lines = [fmtSeason(season) + " · " + head];
    gs.forEach(function (m) {
      var sc = Math.max(m.home_pts, m.away_pts) + "-" + Math.min(m.home_pts, m.away_pts);
      var w = m.home_pts > m.away_pts ? m.home : m.away;
      lines.push(m.date + (rvRound(m) ? " " + rvRound(m) : "") + ": " + rvName(w) + " " + sc);
    });
    return lines.join("\n");
  }

  function renderRivalryChart() {
    var cp = state.rvChartPair;
    if (!cp) return;
    var d = cp.d, teams = [d.a, d.b], first = d.first;
    Promise.all(teams.map(rvLoadTeam)).then(function (files) {
      if (state.rvChartPair !== cp) return;
      renderRivalryMeetings(d);   // season rows can now show each team's record
      var P = files.map(function (tf) {
        var pts = [];
        Object.keys(tf.seasons).map(Number).filter(function (s) { return s >= first; }).sort(function (a, b) { return a - b; }).forEach(function (s) {
          var r = rvSeasonEnd(tf, s);
          if (r && r.rating != null) pts.push([s + 0.96, r.rating, s]);
        });
        return pts;
      });
      if (!P[0].length && !P[1].length) { rvChartBox.hidden = true; return; }
      rvChartBox.hidden = false;

      var TC = window.TeamColors;
      function cols(t, s) {
        if (!TC) return null;
        for (var k = 0; k <= 10; k++) {
          var c = TC.line("CBB", t, s + k) || TC.line("CBB", t, s - k);
          if (c) return c;
        }
        return TC.line("CBB", t, null);
      }
      var cur = teams.map(function (t, i) { var last = P[i].length ? P[i][P[i].length - 1][2] : first; return cols(t, last); });
      var roles = ["p", "p"];
      if (cur[0] && cur[1]) {
        var best = -1;
        ["p", "s"].forEach(function (ra) { ["p", "s"].forEach(function (rb) {
          var dd = rvDE(cur[0].light[ra], cur[1].light[rb]);
          if (dd > best) { best = dd; roles = [ra, rb]; }
        }); });
      }
      var FALLBACK = ["var(--accent)", "var(--accent-2)"];
      function paint(i) {
        var c = cur[i];
        return c ? 'style="--tcl:' + c.light[roles[i]] + ";--tcd:" + c.dark[roles[i]] + '"' : 'style="--tcl:' + FALLBACK[i] + ";--tcd:" + FALLBACK[i] + '"';
      }

      var W = Math.max(280, rvChart.parentElement.clientWidth - 32), H = 200, CTOP = 10, CBOT = 172, L = 10, R = 10;
      rvChart.setAttribute("viewBox", "0 0 " + W + " " + H);
      var x0 = first, x1 = Math.max.apply(null, P[0].concat(P[1]).map(function (p) { return Math.ceil(p[0]); }));
      var peak = 0;
      P.forEach(function (pts) { pts.forEach(function (p) { peak = Math.max(peak, Math.abs(p[1])); }); });
      // Same range as the Team Summary chart: the page's default out to the peak rating (+12% room), capped.
      var MAX = Math.min(BAR_CAP, Math.max(BAR_D, peak * 1.12));
      function px(x) { return L + (x - x0) / ((x1 - x0) || 1) * (W - L - R); }
      function py(v) { v = Math.max(-MAX, Math.min(MAX, v)); return CBOT - (v + MAX) / (2 * MAX) * (CBOT - CTOP); }
      var zeroY = py(0);
      function ctxLine(v) {
        var y = py(v).toFixed(1);
        return '<line x1="' + L + '" y1="' + y + '" x2="' + (W - R) + '" y2="' + y + '" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3,3" stroke-opacity="0.55"/>' +
          '<text x="12" y="' + (py(v) - 3).toFixed(1) + '" font-size="9" fill="var(--muted)">' + (v > 0 ? "+" : "") + v + "</text>";
      }
      var ticks = [], step = (x1 - x0) > 30 ? 10 : (x1 - x0) > 12 ? 5 : (x1 - x0) > 5 ? 2 : 1, lastX = -99;
      for (var y = Math.ceil(x0 / step) * step; y <= x1; y += step) {
        var tx = px(y + 0.5);
        if (tx - lastX < 32 || tx > W - R) continue;
        lastX = tx;
        ticks.push('<line x1="' + tx.toFixed(1) + '" y1="' + (CBOT + 2) + '" x2="' + tx.toFixed(1) + '" y2="' + (CBOT + 6) + '" stroke="var(--muted)" stroke-width="1"/>' +
          '<text x="' + tx.toFixed(1) + '" y="' + (CBOT + 16) + '" font-size="9" fill="var(--muted)" text-anchor="middle">' + fmtSeason(y) + "</text>");
      }
      // One line per team; a season the team wasn't in Division I breaks it.
      var lines = [];
      P.forEach(function (pts, i) {
        var run = [];
        function flush() {
          if (run.length > 1) lines.push('<polyline class="rv-ln" ' + paint(i) + ' points="' +
            run.map(function (p) { return px(p[0]).toFixed(1) + "," + py(p[1]).toFixed(1); }).join(" ") + '" fill="none" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>');
        }
        pts.forEach(function (p, k) {
          if (k && p[2] - pts[k - 1][2] > 1) { flush(); run = []; }
          run.push(p);
        });
        flush();
      });
      function yAt(pts, x) {
        for (var k = 0; k < pts.length; k++) if (Math.abs(pts[k][0] - x) < 0.5) return pts[k][1];
        return 0;
      }
      // One marker per season on the line of the team that won the season's regular-season series (both
      // lines, joined, on a split); an NCAA tournament win shows as a larger ring, a national championship
      // game win as a star.
      var dots = [], bySeason = {}, order = [];
      d.meetings.forEach(function (m) {
        if (!bySeason[m.season]) { bySeason[m.season] = []; order.push(m.season); }
        bySeason[m.season].push(m);
      });
      order.forEach(function (season) {
        var gs = bySeason[season], best = {}, wins = {}, rs = {};
        gs.forEach(function (m) {
          var w = m.home_pts > m.away_pts ? m.home : m.away;
          wins[w] = (wins[w] || 0) + 1;
          if (!RV_NCAA[m.round]) rs[w] = (rs[w] || 0) + 1;
        });
        var ra = rs[teams[0]] || 0, rb = rs[teams[1]] || 0, rsTie = ra === rb && ra > 0;
        if (ra > rb) best[teams[0]] = 0; else if (rb > ra) best[teams[1]] = 0; else if (rsTie) { best[teams[0]] = 0; best[teams[1]] = 0; }
        gs.forEach(function (m) {
          if (!RV_NCAA[m.round]) return;
          var w = m.home_pts > m.away_pts ? m.home : m.away;
          best[w] = Math.max(best[w] == null ? -1 : best[w], m.round === "F" ? 2 : 1);
        });
        var x = season + 0.96, cx = px(x);
        var t = "<title>" + rvSeasonHover(season, gs, teams, wins) + "</title>";
        var who = [0, 1].filter(function (i) { return teams[i] in best; });
        var ys = who.map(function (i) { return py(yAt(P[i], x)); });
        if (who.length === 2 && rsTie) dots.push('<line x1="' + cx.toFixed(1) + '" x2="' + cx.toFixed(1) + '" y1="' + ys[0].toFixed(1) + '" y2="' + ys[1].toFixed(1) + '" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="2,2.5"/>');
        who.forEach(function (i, k) {
          var cy = ys[k], fill = paint(i), top = best[teams[i]];
          if (top === 2) {
            var pts = [];
            for (var q = 0; q < 10; q++) { var a = Math.PI / 5 * q - Math.PI / 2, rr = q % 2 ? 3.4 : 8; pts.push((cx + rr * Math.cos(a)).toFixed(1) + "," + (cy + rr * Math.sin(a)).toFixed(1)); }
            dots.push('<polygon class="rv-dot" ' + fill + ' points="' + pts.join(" ") + '" stroke="var(--fg)" stroke-width="1">' + t + "</polygon>");
          } else if (top === 1) {
            dots.push('<circle class="rv-dot" ' + fill + ' cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="5.5" stroke="var(--fg)" stroke-width="1.4">' + t + "</circle>");
          } else {
            dots.push('<circle class="rv-dot" ' + fill + ' cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="3.2" stroke="var(--bg)" stroke-width="1">' + t + "</circle>");
          }
        });
      });
      rvChart.innerHTML = ctxLine(BAR_D) + ctxLine(-BAR_D) +
        '<line x1="' + L + '" y1="' + zeroY.toFixed(1) + '" x2="' + (W - R) + '" y2="' + zeroY.toFixed(1) + '" stroke="var(--muted)" stroke-width="1" stroke-dasharray="4,3"/>' +
        '<line x1="' + L + '" y1="' + (CBOT + 2) + '" x2="' + (W - R) + '" y2="' + (CBOT + 2) + '" stroke="var(--muted)" stroke-width="1"/>' +
        ticks.join("") + lines.join("") + dots.join("");
      rvChartKey.innerHTML = teams.map(function (t, i) {
        return '<span><svg width="22" height="10" aria-hidden="true"><line class="rv-ln" ' + paint(i) + ' x1="1" y1="5" x2="21" y2="5" stroke-width="2.6" stroke-linecap="round"/></svg>' + rvName(t) + "</span>";
      }).join("") +
        '<span><svg width="10" height="10" aria-hidden="true"><circle cx="5" cy="5" r="3.2" fill="var(--muted)"/></svg>Regular season series win</span>' +
        '<span><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="5.5" fill="var(--muted)" stroke="var(--fg)" stroke-width="1.4"/></svg>NCAA tournament win</span>' +
        '<span><svg width="18" height="18" aria-hidden="true"><polygon points="9,1 10.9,6.4 16.6,6.5 12,10 13.7,15.5 9,12.2 4.3,15.5 6,10 1.4,6.5 7.1,6.4" fill="var(--muted)" stroke="var(--fg)" stroke-width="1"/></svg>National title win</span>' +
        '<span><svg width="10" height="16" aria-hidden="true"><line x1="5" y1="2" x2="5" y2="14" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="2,2.5"/></svg>Regular season series split</span>';
    }).catch(function () { rvChartBox.hidden = true; });
  }

  function renderRivalryDetail(d, ta, tb) {
    var stamp = "";
    if (d.upcoming) {
      var u = d.upcoming, g = rvGameObj(Object.assign({}, u, { home_pts: null, away_pts: null }));
      var pk = dmPick(g);
      stamp += '<span class="wc-md-label">Next meeting</span><span class="wc-result">' + u.date + (rvRound(u) ? " &middot; " + rvRound(u) : "") +
        (dmTipoff(g) ? " &middot; " + dmTipoff(g) : "") + " &middot; " + MODEL + " pick <b>" + rvName(pk.team) + " " + dmPct(pk.p) + "</b></span>";
    }
    rvStamp.innerHTML = stamp;
    var sides = [ta, tb].map(function (t) { return { team: t, s: rvSplit(d, t) }; });
    function rec(w, l) { return w + "-" + l; }
    rvSplitWrap.innerHTML = '<table class="sport-table rv-split-table"><thead><tr><th>Team</th><th>W-L</th>' +
      '<th class="col-hide-mobile">Home</th><th class="col-hide-mobile">Away</th><th class="col-hide-mobile rv-hide-t">Neutral</th>' +
      '<th title="NCAA tournament games">NCAA Tournament</th><th class="col-hide-mobile" title="Final Four and national championship games">Final Fours</th>' +
      '<th class="col-od col-hide-mobile rv-hide-t" title="Points per meeting">PPG</th><th class="col-hide-mobile rv-hide-m8">Biggest Win</th></tr></thead><tbody>' +
      sides.map(function (x) {
        var s = x.s, n = s.w + s.l, b = s.best;
        var big = b ? b.us + "-" + b.them + '<div class="sub-line-italic">' + rvWhen(b.m) + "</div>" : "-";
        return '<tr><td class="team-cell">' + rvTeamLink(x.team) + "</td>" +
          "<td>" + fmtRecord(rec(s.w, s.l)) + "</td>" +
          '<td class="col-hide-mobile">' + rec(s.hw, s.hl) + '</td><td class="col-hide-mobile">' + rec(s.aw, s.al) + "</td>" +
          '<td class="col-hide-mobile rv-hide-t">' + (s.nw + s.nl ? rec(s.nw, s.nl) : "-") + "</td>" +
          "<td>" + (s.pw + s.pl ? rec(s.pw, s.pl) : "-") + '</td><td class="col-hide-mobile">' + (s.sw + s.sl ? rec(s.sw, s.sl) : "-") + "</td>" +
          '<td class="col-od col-hide-mobile rv-hide-t">' + (n ? (s.pf / n).toFixed(1) : "-") + '</td><td class="col-hide-mobile rv-hide-m8">' + big + "</td></tr>";
      }).join("") + "</tbody></table>";
    renderRivalryMeetings(d);
    attachLinks(rvSplitWrap);
    state.rvChartPair = { d: d, ta: ta, tb: tb };
    renderRivalryChart();
  }

  function rvMScore(g, side) {
    var us = g.result[side], them = g.result[side === "home" ? "away" : "home"];
    return ' <span class="rv-mscore' + (us > them ? " rv-win" : "") + '">' + us + "</span>";
  }
  function rvResult(g) {
    var h = g.result.home, a = g.result.away;
    var ok = g.p_home == null ? null : dmCorrect(g);
    var mark = ok == null ? "" : (ok ? ' <span class="wc-w">&#10003;</span>' : ' <span class="wc-l">&#10007;</span>');
    return rvName(h > a ? g.home : g.away) + " " + Math.max(h, a) + "-" + Math.min(h, a) + mark;
  }

  // Pairs meet two or three times a season, so seasons start collapsed (as the NBA page).
  var RV_COLLAPSED_DEFAULT = true;
  state.rvOpen = {};
  // Each team's regular-season record and rank at the end of that season, from its team file.
  function rvFinal(team, season) {
    var r = rvSeasonEnd(state.teamCache[team], season);
    return r ? { rec: r.regular_record || r.record, rank: r.rank } : null;
  }
  function rvSeasonRow(d, grp, key, open) {
    var cp = state.rvChartPair, order = cp ? [cp.ta, cp.tb] : [d.a, d.b];
    var w = {}, po = [];
    grp.games.forEach(function (m) {
      var win = m.home_pts > m.away_pts ? m.home : m.away;
      w[win] = (w[win] || 0) + 1;
      if (RV_NCAA[m.round]) po.push(rvName(win) + " won in the " + rvRound(m));
      else if (m.round === "CTF") po.push(rvName(win) + " won the " + rvRound(m));
    });
    var wa = w[order[0]] || 0, wb = w[order[1]] || 0;
    var series = wa === wb ? "Split " + wa + "-" + wb : (wa > wb ? rvName(order[0]) + " " + wa + "-" + wb : rvName(order[1]) + " " + wb + "-" + wa);
    var sr = state.rvScores && state.rvScores[d.slug] && state.rvScores[d.slug][grp.season];
    var rScore = Array.isArray(sr) ? sr[0] : sr, rRank = Array.isArray(sr) ? sr[1] : null;
    var avg = {}, hi = {};
    ["quality", "stakes", "juice"].forEach(function (k) {
      var v = grp.games.map(function (m) { return m[k]; }).filter(function (x) { return x != null; });
      avg[k] = v.length ? Math.round(v.reduce(function (s, x) { return s + x; }, 0) / v.length) : null;
      hi[k] = v.length > 1 ? Math.max.apply(null, v) : null;
    });
    var pw = 0, pl = 0;
    grp.games.forEach(function (m) {
      if (m.p_home == null) return;
      var ok = dmCorrect(rvGameObj(m));
      if (ok === true) pw++; else if (ok === false) pl++;
    });
    function btn(inner) {
      return '<button type="button" class="rv-season-btn" data-rv-season="' + key + '" aria-expanded="' + open + '">' +
        '<span class="rv-caret" aria-hidden="true">' + (open ? "&#9662;" : "&#9656;") + "</span>" + inner + "</button>";
    }
    var yr = '<b class="rv-season-yr">' + fmtSeason(grp.season) + "</b>";
    var rs = [rRank != null ? "Rank " + rRank : null, rScore != null ? "Score " + rScore : null].filter(Boolean).join(" &middot; ");
    var teams = order.map(function (team) {
      var f = rvFinal(team, grp.season);
      return '<div><span class="wm-at"></span><span class="wm-rank">' + (f ? f.rank : "") + "</span>" + rvTeamLink(team) +
        (f ? ' <span class="wm-dim rv-mrec">' + f.rec + "</span>" : "") + "</div>";
    }).join("");
    function met(k) { return avg[k] == null ? "-" : '<div class="od-val">' + avg[k] + "</div>" + (hi[k] != null ? '<div class="od-rank">high ' + hi[k] + "</div>" : ""); }
    var dash = '<span class="wm-dim">-</span>';
    return '<tr class="rv-season">' +
      '<td class="col-hide-mobile rv-hide-720 sort-active">' + btn(yr) + (rs ? '<div class="sub-line-italic">' + rs + "</div>" : "") + "</td>" +
      '<td class="wm-matchup"><div class="rv-show-720">' + btn(yr + (rs ? ' <span class="wm-dim">' + rs + "</span>" : "")) + "</div>" + teams +
      '<div class="rv-mseries sub-line-italic">' + series + "</div></td>" +
      '<td class="col-od col-hide-mobile rv-hide-m8">' + met("quality") + "</td>" +
      '<td class="col-od col-hide-mobile rv-hide-m8">' + met("stakes") + "</td>" +
      '<td class="col-od wm-juice">' + met("juice") + "</td>" +
      '<td class="col-od col-hide-mobile">' + (pw + pl ? pw + "-" + pl : dash) + "</td>" +
      '<td class="col-hide-tablet">' + dash + '</td><td class="col-hide-tablet">' + dash + "</td>" +
      '<td class="wm-result col-hide-mobile"><span class="rv-sr">' + series + "</span>" + po.map(function (x) { return '<div class="sub-line-italic">' + x + "</div>"; }).join("") + "</td></tr>";
  }

  function renderRivalryMeetings(d) {
    var col = RV_MEET_COLS.filter(function (c) { return c.key === state.rvMeetSort; })[0];
    var ms = d.meetings.slice().sort(function (x, y) {
      var a = col.val(x), b = col.val(y);
      if (a == null || b == null) return a == null ? (b == null ? 0 : 1) : -1;
      var dd = a - b;
      return (state.rvMeetAsc ? dd : -dd) || (+y.date.replace(/-/g, "")) - (+x.date.replace(/-/g, ""));
    });
    function th(c) {
      var on = c.key === state.rvMeetSort;
      return '<th class="' + (c.cls || "") + (on ? " sort-active" : "") + '"' + (c.title ? ' title="' + c.title + '"' : "") +
        '><button type="button" class="th-sort" data-rvmsort="' + c.key + '">' + c.label +
        (on ? ' <span class="sort-arrow">' + (state.rvMeetAsc ? "&uarr;" : "&darr;") + "</span>" : "") + "</button></th>";
    }
    function td(key, html, cls) { return '<td class="' + (cls || "") + (key === state.rvMeetSort ? " sort-active" : "") + '">' + html + "</td>"; }
    function gameRow(m) {
      var g = rvGameObj(m), ps = !!RV_NCAA[m.round], has = m.quality != null;
      var pk = m.p_home != null ? dmPick(g) : null;
      return "<tr>" +
        td("date", fmtSeason(m.season) + '<div class="sub-line-italic rv-round">' + rvWhen(m) + "</div>", "col-hide-mobile rv-hide-720") +
        '<td class="wm-matchup"><div><span class="wm-at"></span><span class="wm-rank">' + (g.away_rank || "") + "</span>" + rvTeamLink(g.away) + rvMScore(g, "away") + ' <span class="wm-dim rv-mrec">' + g.away_record + "</span></div>" +
        '<div><span class="wm-at">' + (g.neutral ? "vs." : "@") + '</span><span class="wm-rank">' + (g.home_rank || "") + "</span>" + rvTeamLink(g.home) + rvMScore(g, "home") + ' <span class="wm-dim rv-mrec">' + g.home_record + "</span></div>" +
        (dmTipoff(g) ? '<div class="wm-kick sub-line-italic">' + dmTipoff(g) + "</div>" : "") + "</td>" +
        td("quality", has ? m.quality : "-", "col-od col-hide-mobile rv-hide-m8") +
        td("stakes", m.stakes != null ? m.stakes : "-", "col-od col-hide-mobile rv-hide-m8") +
        td("juice", m.juice != null ? m.juice : "-", "col-od wm-juice") +
        '<td class="col-od col-hide-mobile">' + (pk ? '<div class="od-val">' + rvName(pk.team) + '</div><div class="od-rank">' + dmPct(pk.p) + "</div>" : "-") + "</td>" +
        '<td class="col-hide-tablet">' + (g.stakes && !ps ? dmStakesLines(g, "po", ps) : "-") + "</td>" +
        '<td class="col-hide-tablet">' + (g.stakes ? dmStakesLines(g, "title", ps) : "-") + "</td>" +
        '<td class="wm-result col-hide-mobile">' + rvResult(g) + "</td></tr>";
    }
    var rows;
    if (state.rvMeetSort === "date") {
      var bySeason = [], idx = {};
      ms.forEach(function (m) {
        if (!(m.season in idx)) { idx[m.season] = bySeason.length; bySeason.push({ season: m.season, games: [] }); }
        bySeason[idx[m.season]].games.push(m);
      });
      rows = bySeason.map(function (grp) {
        var key = d.slug + ":" + grp.season;
        var open = key in state.rvOpen ? state.rvOpen[key] : !RV_COLLAPSED_DEFAULT;
        return rvSeasonRow(d, grp, key, open) + (open ? grp.games.map(gameRow).join("") : "");
      }).join("");
    } else {
      rows = ms.map(gameRow).join("");
    }
    rvMeetWrap.innerHTML = '<table class="sport-table wm-table rv-meet-table"><thead><tr>' + th(RV_MEET_COLS[0]) + "<th>Matchup</th>" +
      th(RV_MEET_COLS[1]) + th(RV_MEET_COLS[2]) + th(RV_MEET_COLS[3]) +
      '<th class="col-od col-hide-mobile">' + MODEL + ' pick</th><th class="col-hide-tablet" title="Tournament odds with a win / with a loss">Tournament Odds (W/L)</th>' +
      '<th class="col-hide-tablet" title="Title odds with a win / with a loss">Title Odds (W/L)</th><th class="col-hide-mobile">Result</th></tr></thead><tbody>' + rows + "</tbody></table>";
    attachLinks(rvMeetWrap);
  }

  function rvCurrentPair() {
    var ab = [rvTeamSelect.value, rvOppSelect.value].sort();
    return state.rvPairs[ab[0] + "__" + ab[1]];
  }
  rvMeetWrap.addEventListener("click", function (e) {
    var sb = e.target.closest("[data-rv-season]");
    if (sb) {
      state.rvOpen[sb.dataset.rvSeason] = sb.getAttribute("aria-expanded") !== "true";
      var dd = rvCurrentPair();
      if (dd) renderRivalryMeetings(dd);
      return;
    }
    var b = e.target.closest("[data-rvmsort]");
    if (!b) return;
    var k = b.dataset.rvmsort;
    if (k === state.rvMeetSort) state.rvMeetAsc = !state.rvMeetAsc;
    else { state.rvMeetSort = k; state.rvMeetAsc = false; }
    var d = rvCurrentPair();
    if (d) renderRivalryMeetings(d);
    writeUrl();
  });

  // ── Top Rivals card (Team Summary): the team's five highest Rivalry Scores for the view's time frame
  // (the current season in the all-seasons view, the chosen season otherwise). Each opens that rivalry's page.
  var tsRivals = document.getElementById("tsRivals");
  function renderTopRivals(slug, seasonFilter) {
    if (!state.rvIndex || !slug) { tsRivals.hidden = true; return; }
    var season = seasonFilter === "all" ? state.rvIndex.season : Number(seasonFilter);
    if (!season) { tsRivals.hidden = true; return; }
    var doc = state.rvSeasonDocs[season];
    var load = doc ? Promise.resolve(doc) : getJson("/rivalries/seasons/" + season + ".json").then(rvDoc).then(function (d) { state.rvSeasonDocs[season] = d; return d; });
    load.then(function (d) {
      if (tsTeamSelect.value !== slug) return;
      var rows = d.pairs.filter(function (p) { return (p.a === slug || p.b === slug) && p.score != null; }).slice(0, 5);
      if (!rows.length) { tsRivals.hidden = true; return; }
      tsRivals.innerHTML = '<div class="card-section-label">Top Rivals: ' + fmtSeason(season) + "</div>" +
        '<table class="top5"><thead><tr><th class="col-rank"></th><th class="col-name">Opponent</th>' +
        '<th class="col-num">Legacy</th><th class="col-num">Zeitgeist</th><th class="col-rating">Rivalry<br>Score</th></tr></thead><tbody>' +
        rows.map(function (p, i) {
          var mine = p.a === slug, opp = mine ? p.b : p.a, oppName = p.current_names[mine ? 1 : 0];
          var dot = window.TeamColors ? TeamColors.dot("CBB", opp, season) : "";
          return '<tr><td class="rank">' + (i + 1) + "</td>" +
            '<td class="name"><button type="button" class="ts-rival" data-opp="' + opp + '" data-season="' + season + '" title="' + oppName + '">' +
            '<span class="top5-name-inner"><span class="top5-name-text">' + dot + oppName + "</span></span></button></td>" +
            '<td class="num">' + p.legacy + '</td><td class="num">' + p.zeitgeist + "</td>" +
            '<td class="rating">' + p.score + "</td></tr>";
        }).join("") + "</tbody></table>";
      tsRivals.hidden = false;
    }).catch(function () { tsRivals.hidden = true; });
  }
  tsRivals.addEventListener("click", function (e) {
    var b = e.target.closest(".ts-rival");
    if (!b || !state.rvIndex) return;
    var S = Number(b.dataset.season), teamSlug = tsTeamSelect.value;
    activateTab("rivalries");
    var go = S === state.rvIndex.season ? Promise.resolve(rvUseSeason(state.rvIndex)) : rvLoadSeason(S);
    go.then(function () {
      rvSeasonSelect.value = String(S);
      rvTeamSelect.value = teamSlug;
      rvOppSelect.value = b.dataset.opp;
      renderRivalries();
      writeUrl(true);
      window.scrollTo(0, 0);
    });
  });

  // ═══════════════════════════════ March Madness ═══════════════════════════
  // Port of SALAAM's CFP tab (sports-ncaafb.js). Before Selection Sunday: the race (every team at 1%+
  // to make the field), from the season's weekly standings snapshots. From Selection Sunday on: the
  // bracket grid (the same code as sports-ncaafb.js / sports-nba.js), from tourney_odds/<season>.json.
  // Lands here while the current season's tournament is under way.

  var mmNav = document.getElementById("cbbMmNav");
  var mmTitle = document.getElementById("mmTitle");
  var mmNote = document.getElementById("mmNote");
  var mmSeasonSelect = document.getElementById("mmSeasonSelect");
  var mmDateSelect = document.getElementById("mmDateSelect");
  var mmStamp = document.getElementById("mmStamp");
  var mmWrap = document.getElementById("mmWrap");
  var mmFoot = document.getElementById("mmFoot");
  state.mmSeasons = {};
  state.mmIndex = null;

  function mmHeat(v, lo, hi) {
    var MAXA = 0.70;
    if (!isFinite(lo) || hi <= lo) return "background:color-mix(in srgb, var(--accent) 6%, #fff)";
    var x = Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
    if (x >= 0.5) return "background:color-mix(in srgb, var(--accent) " + ((x - 0.5) * 2 * MAXA * 100).toFixed(1) + "%, #fff)";
    return "background:color-mix(in srgb, var(--accent-2) " + ((0.5 - x) * 2 * MAXA * 100).toFixed(1) + "%, #fff)";
  }

  function loadMarchMadness() {
    return getJson("/tourney_odds/index.json").then(function (idx) {
      state.mmIndex = idx;
      var seasons = state.seasonsIndex.seasons.filter(function (y) { return idx.selection[String(y)]; });
      if (!seasons.length) return;
      mmNav.hidden = false;
      mmSeasonSelect.innerHTML = seasons.map(function (y) { return '<option value="' + y + '">' + fmtSeason(y) + "</option>"; }).join("");
      mmSeasonSelect.onchange = function () { loadMmSeason(Number(mmSeasonSelect.value)).then(function () { writeUrl(); }); };
      mmDateSelect.onchange = function () { renderMarchMadness().then(function () { writeUrl(); }); };
      return loadMmSeason(seasons[0]).then(function () {
        var d = state.mmSeasons[seasons[0]];
        var last = d.bracket && d.bracket.snapshots[d.bracket.snapshots.length - 1];
        if (last && last.stage !== "Champion" && !state.userPickedTab) activateTab("march-madness");
      });
    }).catch(function () { mmNav.hidden = true; });
  }

  function loadMmSeason(season) {
    var have = state.mmSeasons[season];
    var idx = state.mmIndex;
    var p = have ? Promise.resolve(have) : Promise.all([
      getJson("/seasons/" + season + ".json"),
      idx.seasons.indexOf(season) !== -1 ? getJson("/tourney_odds/" + season + ".json") : Promise.resolve(null),
    ]).then(function (res) {
      // Weekly race snapshots up to Selection Sunday, then one per tournament game day.
      var sel = idx.selection[String(season)];
      var views = res[0].snapshots.filter(function (s) { return s.date < sel; })
        .map(function (s) { return { date: s.date, label: s.label || "", race: true }; });
      var br = res[1] ? res[1].snapshots : [];
      br.forEach(function (s) { views.push({ date: s.date, label: s.stage, bracket: s }); });
      return { season: season, views: views, bracket: res[1], field: idx.field[String(season)] };
    });
    return p.then(function (d) {
      state.mmSeasons[season] = d;
      state.mmSeason = season;
      mmSeasonSelect.value = String(season);
      mmDateSelect.innerHTML = d.views.map(function (v, i) {
        return '<option value="' + i + '">' + v.date + (v.label ? " | " + v.label : "") + "</option>";
      }).reverse().join("");
      mmDateSelect.value = String(d.views.length - 1);
      return renderMarchMadness();
    });
  }

  function renderMarchMadness() {
    var d = state.mmSeasons[state.mmSeason];
    if (!d || !d.views.length) return Promise.resolve();
    var v = d.views[Number(mmDateSelect.value)];
    if (v.bracket) { renderMmBracket(d, v.bracket); return Promise.resolve(); }
    return loadSnapshot(d.season, v.date).then(function (rows) { renderMmRace(d, v, rows); });
  }

  function renderMmRace(d, v, rows) {
    var season = d.season;
    var n = d.field;
    mmTitle.textContent = season + " NCAA Tournament Race";
    mmNote.textContent = (state.mmIndex.n_sims || 10000).toLocaleString() +
      " Monte Carlo simulations of the rest of the season, the conference tournaments, the selection committee and the tournament · teams with a 1%+ chance to make the field";
    mmStamp.innerHTML = '<span class="wc-md-label">' + (v.label || v.date) + "</span>";
    var teams = rows.filter(function (t) { return t.tourney_odds != null && t.tourney_odds >= 0.01; })
      .sort(function (a, b) { return (b.tourney_odds - a.tourney_odds) || (b.title_odds - a.title_odds); });

    function range(key) {
      var vs = teams.map(function (t) { return t[key]; }).filter(function (x) { return x != null; });
      return [Math.min.apply(null, vs), Math.max.apply(null, vs)];
    }
    var cols = [["conf_odds", "Conf Title"], ["tourney_odds", "Make Field"], ["top4_odds", "Top-4 Seed"], ["ff_odds", "Final Four"], ["title_odds", "Title 🏆"]];
    var hideMobile = { conf_odds: 1, top4_odds: 1, ff_odds: 1 };
    var ranges = cols.map(function (c) { return range(c[0]); });
    var body = teams.map(function (t, i) {
      var cells = cols.map(function (c, k) {
        var x = t[c[0]];
        var cls = "col-od wc-heat" + (k === cols.length - 1 ? " wc-champ-cell" : "") + (hideMobile[c[0]] ? " col-hide-mobile" : "");
        if (x == null || (c[0] === "conf_odds" && !x)) return '<td class="' + cls + '"><span style="color:var(--muted)">-</span></td>';
        // One-sided shade (0 = white): the long tail of 1-5% teams would
        // otherwise turn the whole table the low-end color.
        var a = ranges[k][1] > 0 ? Math.min(1, x / ranges[k][1]) * 70 : 0;
        return '<td class="' + cls + '" style="background:color-mix(in srgb, var(--accent) ' + a.toFixed(1) + '%, #fff)">' + oddsPct(x) + "</td>";
      }).join("");
      var cut = i === n - 1 && teams.length > n ? ' class="cfp-cut-row"' : "";
      return "<tr" + cut + ">" +
        '<td class="col-rank">' + (i + 1) + "</td>" +
        '<td class="team-cell linked" data-team-slug="' + t.team + '" data-season="' + season + '">' + (t.display_name || t.team) + "</td>" +
        '<td class="col-hide-mobile">' + confBadge(t.conference, false) + "</td>" +
        '<td class="col-record">' + fmtRecord(t.regular_record || t.record) + "</td>" +
        '<td class="col-od rating-cell">' + fmtOD(t.rating, t.rank) + "</td>" +
        cells + "</tr>";
    }).join("");
    mmWrap.innerHTML =
      '<table class="sport-table wc-odds-table"><thead><tr>' +
      '<th style="text-align:center;width:44px">#</th><th style="width:176px">Team</th>' +
      '<th class="col-hide-mobile" style="width:76px">Conf</th>' +
      '<th class="col-record" style="width:104px">W-L (Pct)</th>' +
      '<th class="col-od" style="width:60px">Rating</th>' +
      cols.map(function (c) {
        return '<th class="col-od wc-col' + (hideMobile[c[0]] ? " col-hide-mobile" : "") + '">' + c[1] + "</th>";
      }).join("") +
      "</tr></thead><tbody>" + body + "</tbody></table>";
    mmFoot.hidden = teams.length <= n;
    mmFoot.textContent = "Line = projected cut: the " + n + " likeliest teams to make the field";
    attachLinks(mmWrap);
  }

  function renderMmBracket(d, view) {
    var short = d.bracket.rounds_short;
    var nR = short.length;
    mmTitle.textContent = d.season + " NCAA Tournament 🏆 Win Probability";
    mmNote.textContent = (view.n_sims || state.mmIndex.n_sims || 0).toLocaleString() + " Monte Carlo simulations · each column is the chance to advance past that round";
    if (view.results && view.results.length) {
      mmStamp.innerHTML = '<span class="wc-md-label">Results · ' + view.date + "</span>" + view.results.map(function (g) {
        return '<span class="wc-result">' + g.home + " <b>" + g.hp + "-" + g.vp + "</b> " + g.away + "</span>";
      }).join("");
    } else {
      mmStamp.innerHTML = '<span class="wc-md-label">' + view.stage + "</span>";
    }
    mmFoot.hidden = true;

    var teams = view.teams.map(function (t) {
      var byRound = {};
      t.series.forEach(function (x) { byRound[x.round] = x; });
      var out = -1;
      t.series.forEach(function (x) { if (x.done && !x.won) out = Math.max(out, short.indexOf(x.round)); });
      return Object.assign({}, t, { _by: byRound, _out: out });
    });
    var ordered = teams.slice().sort(function (a, b) {
      if (!a.eliminated !== !b.eliminated) return a.eliminated ? 1 : -1;
      if (!a.eliminated) return (b.adv[nR - 1] - a.adv[nR - 1]) || (a.seed - b.seed);
      return (b._out - a._out) || (b.rating - a.rating);
    });
    var alive = teams.filter(function (t) { return !t.eliminated; });
    var range = short.map(function (rd, k) {
      var vs = alive.filter(function (t) { return !(t._by[rd] && t._by[rd].done) && k + 1 >= t.enter; }).map(function (t) { return t.adv[k]; });
      return [vs.length ? Math.min.apply(null, vs) : Infinity, vs.length ? Math.max.apply(null, vs) : -Infinity];
    });
    function cell(t, k) {
      var rd = short[k];
      var cls = "col-od wc-heat" + (k === nR - 1 ? " wc-champ-cell" : "") + (k < nR - 2 ? " col-hide-mobile" : "");
      var x = t._by[rd];
      if (x && x.done) return '<td class="' + cls + '"><span class="' + (x.won ? "wc-w" : "wc-l") + ' wc-wl">' + (x.won ? "W" : "L") + "</span></td>";
      if (k + 1 < t.enter) return '<td class="' + cls + '"><span style="color:var(--muted)">bye</span></td>';
      if (t.eliminated) return '<td class="' + cls + '"><span style="color:var(--muted)">-</span></td>';
      return '<td class="' + cls + '" style="' + mmHeat(t.adv[k], range[k][0], range[k][1]) + '">' + oddsPct(t.adv[k]) + "</td>";
    }
    function resultsCell(t) {
      var lines = t.series.slice().reverse().map(function (x) {
        var rd = '<span class="wc-rd">' + x.round + "</span>";
        var opp = '<span class="wc-vs">vs. ' + x.opp + "</span>";
        if (!x.done) return rd + " " + opp;
        return rd + ' <span class="' + (x.won ? "wc-w" : "wc-l") + '">' + (x.won ? "W" : "L") + " " + x.score + "</span> " + opp;
      });
      var body = lines.length
        ? lines.map(function (p) { return '<div class="wc-seg">' + p + "</div>"; }).join("")
        : '<span style="color:var(--muted)">-</span>';
      return '<td class="wc-results"><div class="wc-results-inner">' + body + "</div></td>";
    }
    var rows = ordered.map(function (t) {
      return "<tr>" +
        '<td class="col-rank">' + t.seed + "</td>" +
        '<td class="team-cell linked" data-team-slug="' + t.slug + '" data-season="' + d.season + '">' + t.team + "</td>" +
        '<td class="col-hide-mobile">' + (t.region || '<span class="sport-dim-dash">-</span>') + "</td>" +
        '<td class="col-od rating-cell">' + fmtOD(t.rating, t.rank) + "</td>" +
        '<td class="rating-cell col-od col-hide-mobile">' + fmtOD(t.rating_o, t.rank_o) + "</td>" +
        '<td class="rating-cell col-od col-hide-mobile">' + fmtOD(t.rating_d, t.rank_d) + "</td>" +
        resultsCell(t) +
        short.map(function (_, k) { return cell(t, k); }).join("") +
        "</tr>";
    }).join("");
    var heads = short.map(function (rd, k) {
      var label = k === nR - 1 ? rd + " 🏆" : rd;
      return '<th class="col-od wc-col' + (k < nR - 2 ? " col-hide-mobile" : "") + '">' + label + "</th>";
    }).join("");
    mmWrap.innerHTML =
      '<table class="sport-table wc-odds-table"><thead><tr>' +
      '<th style="text-align:center;width:56px">Seed</th><th style="width:176px">Team</th>' +
      '<th class="col-hide-mobile" style="width:80px">Region</th>' +
      '<th class="col-od" style="width:60px">Rating</th>' +
      '<th class="col-hide-mobile col-od" style="width:56px">OFF</th>' +
      '<th class="col-hide-mobile col-od" style="width:56px">DEF</th>' +
      "<th>Results</th>" + heads +
      "</tr></thead><tbody>" + rows + "</tbody></table>";
    attachLinks(mmWrap);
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
    "march-madness": {
      // The date dropdown holds view indexes; the URL uses the view's date.
      query: function (add) {
        var d = state.mmSeasons[state.mmSeason];
        if (!d) return;
        var i = Number(mmDateSelect.value);
        if (String(state.mmSeason) !== mmSeasonSelect.options[0].value) add("season", state.mmSeason);
        if (d.views[i] && i !== d.views.length - 1) add("date", d.views[i].date);
      },
      apply: function (p) {
        if (!state.mmIndex) return Promise.resolve();
        var season = U.seasonFrom(p.get("season"), U.optionNumbers(mmSeasonSelect));
        return loadMmSeason(season).then(function () {
          var d = state.mmSeasons[season], date = p.get("date");
          d.views.forEach(function (v, i) { if (v.date === date) mmDateSelect.value = String(i); });
          return renderMarchMadness();
        });
      },
    },
    "rivalries": {
      query: function (add) {
        if (!state.rvIndex) return;
        if (state.rvSeason !== state.rvIndex.season) add("season", state.rvSeason);
        if (rvTeamSelect.value) add("team", rvTeamSelect.value);
        if (rvOppSelect.value) add("opp", rvOppSelect.value);
        var pair = rvTeamSelect.value && rvOppSelect.value;
        if (!pair && (state.rvSort !== "score" || state.rvAsc)) add("sort", state.rvSort + (state.rvAsc ? "-asc" : ""));
        if (pair && (state.rvMeetSort !== "date" || state.rvMeetAsc)) add("sort", state.rvMeetSort + (state.rvMeetAsc ? "-asc" : ""));
      },
      apply: function (p) {
        if (!state.rvIndex) return Promise.resolve();
        var season = U.seasonFrom(p.get("season"), state.rvIndex.seasons);
        var load = season === state.rvIndex.season ? Promise.resolve(rvUseSeason(state.rvIndex)) : rvLoadSeason(season);
        rvSeasonSelect.value = String(season);
        return load.then(function () {
          rvTeamSelect.value = U.hasOption(rvTeamSelect, p.get("team")) ? p.get("team") : "";
          rvOppSelect.value = U.hasOption(rvOppSelect, p.get("opp")) ? p.get("opp") : "";
          var sort = (p.get("sort") || "").split("-"), pair = rvTeamSelect.value && rvOppSelect.value;
          var keys = (pair ? RV_MEET_COLS : RV_COLS).map(function (c) { return c.key; });
          var k = keys.indexOf(sort[0]) !== -1 ? sort[0] : (pair ? "date" : "score");
          if (pair) { state.rvMeetSort = k; state.rvMeetAsc = sort[1] === "asc"; }
          else { state.rvSort = k; state.rvAsc = sort[1] === "asc"; }
          return renderRivalries();
        });
      },
    },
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
        if (document.getElementById("historyRankingsView").hidden) return;
        // A category's first list is its default, so only later lists need naming.
        var active = document.querySelector("#historyRankPills .pill.active");
        if (!active) return;
        if (active === U.findPill("historyRankPills", "cat", active.dataset.cat)) add("list", active.dataset.cat);
        else add("rank", active.dataset.rank);
      },
      apply: function (p) {
        state.historyConf = confFromSlug(historyConfSelect, p.get("conf"));
        historyConfSelect.value = state.historyConf;
        if (state.championsData) renderChampions();
        var rankBtn = p.get("rank") ? U.findPill("historyRankPills", "rank", p.get("rank")) : null;
        var cat = rankBtn ? rankBtn.dataset.cat : p.get("list");
        var viewBtn = (cat && U.findPill("historyViewPills", "cat", cat)) || U.findPill("historyViewPills", "hview", "list");
        document.querySelectorAll("#historyViewPills .pill").forEach(function (b) { b.classList.toggle("active", b === viewBtn); });
        var view = viewBtn.dataset.hview;
        document.getElementById("historyListView").hidden = view !== "list";
        document.getElementById("historyRankingsView").hidden = view !== "rankings";
        if (view === "rankings" && state.championsData) {
          document.querySelectorAll("#historyRankPills .pill").forEach(function (b) { b.classList.toggle("active", b === rankBtn); });
          showRankCategory(viewBtn.dataset.cat);
        }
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

  url = U.create({ tabs: URL_TABS, activateTab: activateTab, onLink: function () { state.userPickedTab = true; } });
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
      "rivalries": loadRivalries(),
      "march-madness": loadMarchMadness(),
      "team-summary": Promise.resolve(),
      "league-history": loadChampions(),
      "goat": loadGoat(),
    };
    url.start(ready, [ready["standings"]]);
  }).catch(function () {
    standingsTableWrap.innerHTML = '<p class="sport-error">Could not load standings</p>';
  });
})();
