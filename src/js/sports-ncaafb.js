(function () {
  // Odds display, fleet-wide: whole percent; non-zero under 0.5% is "<1%",
  // 99.5% up to (not incl.) 100% is ">99%"; 0 renders as '-'.
  function oddsPct(v) {
    if (v == null) return "-";
    var x = v * 100;
    if (x <= 0) return "-";
    if (x < 0.5) return "&lt;1%";
    if (x >= 99.5 && x < 100) return "&gt;99%";
    return Math.round(x) + "%";
  }
  var page = document.getElementById("sportPage");
  var SOURCE = page.dataset.source;
  var BASE = SOURCE + "/data";

  var BAR_D = 20, BAR_CAP = 48;
  var PLACEHOLDER_LM = ["No match yet", "No competitive match yet", "No Game", "Bye / No Game"];
  var CFP_FIRST_SEASON = 2014;
  var CONFERENCES = ["ACC", "Big Ten", "Big 12", "Pac-12", "SEC", "Big East", "Other"];

  // Historical conference names → compact badge label (realignment-aware).
  var CONF_SHORT = {
    "ACC": "ACC", "Big Ten": "B1G", "Big 12": "Big 12", "Pac-12": "Pac-12",
    "Pac-10": "Pac-10", "SEC": "SEC", "Big East": "Big East", "Big 8": "Big 8",
    "FBS Independents": "IND", "Mountain West": "MWC", "American Athletic": "AAC",
    "Conference USA": "C-USA", "Mid-American": "MAC", "Sun Belt": "SBC",
    "Western Athletic": "WAC", "Southwest": "SWC",
  };
  function shortConf(c) { return CONF_SHORT[c] || c; }

  var state = {
    seasonsIndex: null,
    disruptedSeasons: {},
    seasonData: null,
    prevSeasonFinalRankByTeam: null,
    standingsConf: "all",
    teamsIndex: null,
    nameToSlug: {},
    teamCache: {},
    tsConf: "all",
    tsView: "cross",
    historyConf: "all",
    championsData: null,
  };

  // ── formatting helpers, ported 1:1 from SALAAM's docs/index.html ──────────

  function fmtDate(ds) {
    var d = new Date(ds + "T00:00:00");
    return (d.getUTCMonth() + 1) + "/" + d.getUTCDate() + "/" + d.getUTCFullYear();
  }

  // CFB records can be "12-1" or "11-2-1" pre-1996 (ties allowed).
  function fmtRecord(rec) {
    if (!rec || rec === "-") return "0-0";
    var m = rec.match(/^(\d+)-(\d+)(?:-(\d+))?$/);
    if (!m) return rec;
    var w = parseInt(m[1], 10), l = parseInt(m[2], 10), t = m[3] ? parseInt(m[3], 10) : 0;
    var games = w + l + t;
    if (games === 0) return rec;
    var pct = ((w + 0.5 * t) / games).toFixed(3).replace(/^0/, "");
    return rec + ' <span class="dim-pct">(' + pct + ")</span>";
  }

  function fmtRecordStacked(reg, playoff) {
    if (!reg || reg === "-") return "0-0";
    var top = fmtRecord(reg);
    var pm = playoff ? playoff.match(/^(\d+)-(\d+)$/) : null;
    var hasPlayoffs = pm && (parseInt(pm[1], 10) + parseInt(pm[2], 10) > 0);
    if (!hasPlayoffs) return top;
    return top + '<div class="sub-line">' + playoff + "</div>";
  }

  function fmtRecordSmart(reg, playoff, fallback) {
    var top = fmtRecord(reg || fallback);
    var pm = playoff ? playoff.match(/^(\d+)-(\d+)$/) : null;
    var hasPlayoffs = pm && (parseInt(pm[1], 10) + parseInt(pm[2], 10) > 0);
    if (!hasPlayoffs) return top;
    return top + '<div class="sub-line">' + playoff + "</div>";
  }

  // National-title honors. 👑 = national title, label = the selector(s) that
  // named this team (CFP / BCS / AP / Coaches / combinations for split poll
  // years). 🏆 stays reserved for conference titles (see confBadge).
  function honorsBadge(cfpStatus, cfpAppearance, era, selectors) {
    if (cfpStatus === 2) {
      var label = (selectors && selectors.length) ? selectors.join("+") : (era || "CFP");
      return '<span class="finish-badge finish-champion">' + label + " 👑</span>";
    }
    if (cfpStatus === 1) return '<span class="finish-badge finish-runner">' + (era || "CFP") + " 🥈</span>";
    if (cfpAppearance === 1) return '<span class="finish-badge finish-appearance">CFP App.</span>';
    return "";
  }

  // Conference badge - gold+trophy when the team won that season's conference
  // title, plain pill otherwise. rawConf carries the historical name (e.g.
  // "Pac-10" for old USC seasons); isChamp is a plain boolean.
  function confBadge(rawConf, isChamp) {
    if (!rawConf) return "";
    var label = shortConf(rawConf);
    return isChamp
      ? '<span class="finish-badge finish-champion">' + label + " 🏆</span>"
      : '<span class="finish-badge conf-pill">' + label + "</span>";
  }

  function fmtOD(rating, rank) {
    if (rating == null) return '<span class="sport-dim-dash">-</span>';
    var r = rating.toFixed(2);
    if (rank == null) return '<div class="od-val">' + r + "</div>";
    return '<div class="od-val">' + r + '</div><div class="od-rank">' + rank + "</div>";
  }

  // CFP and title odds in one cell: both values, then both ranks (DILLON's fmtOddsPair).
  function fmtOddsPair(cfp, cfpRank, title, titleRank) {
    if (cfp == null && title == null) return '<span class="sport-dim-dash">-</span>';
    var sep = ' <span class="odds-sep">|</span> ';
    var rk = function (r) { return r == null ? "-" : r; };
    return '<div class="od-val">' + oddsPct(cfp) + sep + oddsPct(title) + '</div>' +
      '<div class="od-rank">' + rk(cfpRank) + sep + rk(titleRank) + "</div>";
  }

  // Projected regular-season record (DILLON's fmtProj): median simulated
  // record over a 0-to-games wins bar (band = 20th-80th percentile, tick = median).
  function fmtProj(t) {
    if (!t.proj) return '<span class="sport-dim-dash">-</span>';
    var n = t.proj_games;
    return '<div class="od-val">' + t.proj[1] + "-" + (n - t.proj[1]) + "</div>" +
      projBar(t.proj, n, "wins");
  }

  // The Proj bar: band = 10th-90th percentile, tick = median, with the low
  // and high totals under the band's ends. Labels too close to read spread
  // apart around the band's middle; a single value shows once.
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
  var CFP_ODDS_TITLE = "Probability of making the College Football Playoff, from simulating the rest of the season, the conference title games and the selection committee's choices with current ratings";
  var TITLE_ODDS_TITLE = "Probability of winning the national championship, from simulating the rest of the season, the selection committee and the playoff with current ratings. League-wide probabilities sum to 100%.";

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

  function displayMatch(s) {
    return !s || PLACEHOLDER_LM.indexOf(s) !== -1 ? "" : s;
  }

  function resultClass(match, isStale) {
    if (!match) return "";
    var first = match[0];
    var suffix = isStale ? "-stale" : "";
    if (first === "W") return "result-W" + suffix;
    if (first === "L") return "result-L" + suffix;
    return "";
  }

  var LAST_MATCH_RE = /^([WLT])\s+(\d+\s*-\s*\d+)\s+(vs\.?(?:\s*\(N\))?|@)\s+(.+)$/;

  function renderLastMatch(raw, season, isStale) {
    var display = displayMatch(raw);
    if (!display) return "-";
    var rc = resultClass(raw, isStale);
    var m = display.match(LAST_MATCH_RE);
    if (!m) return '<span class="' + rc + '">' + display + "</span>";
    var letter = m[1], score = m[2], venue = m[3], opponent = m[4];
    var slug = state.nameToSlug[opponent.trim()];
    var oppHtml = slug
      ? '<span class="team-link linked" data-team-slug="' + slug + '" data-season="' + season + '">' + opponent + "</span>"
      : opponent;
    return '<span class="' + rc + '">' + letter + " " + score + " " + venue + " " + oppHtml + "</span>";
  }

  function seasonTag(season) {
    var info = state.disruptedSeasons[String(season)];
    if (!info) return "";
    var cat = info.category || "labor";
    return '<div class="season-tag-line"><span class="short-season-tag tag-' + cat + '" title="' +
      info.note + '">' + info.tag.toUpperCase() + "</span></div>";
  }

  function updateDisruptedNote(elId, seasons) {
    var el = document.getElementById(elId);
    if (!el) return;
    var seen = {};
    var items = [];
    seasons.forEach(function (s) {
      var key = String(s);
      if (seen[key]) return;
      var info = state.disruptedSeasons[key];
      if (!info) return;
      seen[key] = true;
      var cat = info.category || "labor";
      items.push('<li><span class="short-season-tag tag-' + cat + '">' + info.tag.toUpperCase() + "</span>" + info.note + "</li>");
    });
    if (!items.length) {
      el.hidden = true;
      el.innerHTML = "";
      return;
    }
    el.hidden = false;
    el.innerHTML = "<strong>Disrupted seasons in this view:</strong><ul>" + items.join("") + "</ul>";
  }

  function buildPills(containerId, current, onSelect, options) {
    var wrap = document.getElementById(containerId);
    if (!wrap) return;
    wrap.innerHTML = "";
    var opts = options || [{ value: "all", label: "All" }].concat(
      CONFERENCES.map(function (c) { return { value: c, label: c }; })
    );
    opts.forEach(function (o) {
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

  // ── deep-link handlers ──────────────────────────────────────────────────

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
  function onTsConf(v) { state.tsConf = v; populateTeamSelect(); writeUrl(); }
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
    state.tsConf = "all";
    buildPills("tsConfPills", state.tsConf, onTsConf);
    populateTeamSelect();
    tsTeamSelect.value = slug;
    var wantSingle = season != null && season !== "";
    state.tsView = wantSingle ? "single" : "cross";
    buildPills("tsViewPills", state.tsView, onTsView, TS_VIEW_OPTS);
    tsSeasonSelect.hidden = !wantSingle;
    tsDateTypeSelect.hidden = wantSingle;
    loadTeam(slug).then(function () {
      if (wantSingle) {
        var targetVal = String(season);
        var hasOpt = Array.prototype.some.call(tsSeasonSelect.options, function (o) { return o.value === targetVal; });
        if (hasOpt) tsSeasonSelect.value = targetVal;
      }
      renderTeamTable();
      writeUrl(true);
    });
  }

  function attachLinks(root) {
    root.querySelectorAll(".team-cell.linked, .team-link.linked").forEach(function (el) {
      if (window.TeamColors) TeamColors.decorate(el, "CFB");   // team-color circle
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

  document.getElementById("ncaafbTabs").addEventListener("click", function (e) {
    var btn = e.target.closest(".sport-tab");
    if (!btn) return;
    state.userPickedTab = true;
    activateTab(btn.dataset.tab);
    writeUrl(true);
  });

  // ═══════════════════════════════ Standings ═══════════════════════════════

  var seasonSelect = document.getElementById("ncaafbSeason");
  var weekSelect = document.getElementById("ncaafbWeek");
  var countEl = document.getElementById("ncaafbCount");
  var warmupNote = document.getElementById("ncaafbWarmup");
  var standingsTableWrap = document.getElementById("ncaafbStandingsTable");
  var dateRangeEl = document.getElementById("ncaafbDateRange");
  var refreshedEl = document.getElementById("ncaafbRefreshed");

  function renderStandings() {
    var snapshot = state.seasonData.snapshots[Number(weekSelect.value)];
    var idx = Number(weekSelect.value);
    var prevSnapshot = idx > 0 ? state.seasonData.snapshots[idx - 1] : null;
    var prevByTeam = {};
    if (prevSnapshot) {
      prevSnapshot.teams.forEach(function (t) {
        prevByTeam[t.team] = { rank: t.rank, confRank: t.conf_rank, conf: t.conference_raw || t.conference };
      });
    } else if (state.prevSeasonFinalRankByTeam) {
      prevByTeam = state.prevSeasonFinalRankByTeam;
    }
    var teams = snapshot.teams.filter(function (t) {
      return state.standingsConf === "all" || t.conference === state.standingsConf;
    });
    var season = state.seasonData.season;

    countEl.textContent = teams.length + " team" + (teams.length !== 1 ? "s" : "");

    var barSc = barScale(teams.map(function (t) { return t.rating; }));
    var hasOdds = season >= CFP_FIRST_SEASON;
    // Proj Record only while the regular season is still going.
    var hasProj = snapshot.teams.some(function (t) { return t.proj; });

    var rows = teams
      .map(function (t) {
        var isStale = !!(prevSnapshot && t.last_match_date && t.last_match_date <= prevSnapshot.date);
        var slug = state.nameToSlug[t.team];
        var teamLabel = t.display_name || t.team;
        var teamTd = slug
          ? '<td class="team-cell linked" data-team-slug="' + slug + '" data-season="' + season + '">' + teamLabel + "</td>"
          : '<td class="team-cell">' + teamLabel + "</td>";
        var prev = prevByTeam[t.team];
        var curConf = t.conference_raw || t.conference;
        var prevConfRank = prev && prev.conf === curConf ? prev.confRank : null;
        return (
          "<tr>" +
          '<td class="col-rank">' + fmtRankMove(t.rank, prev ? prev.rank : null) + "</td>" +
          '<td class="col-rank col-hide-mobile">' + (t.conf_rank != null ? fmtRankMove(t.conf_rank, prevConfRank) : '<span class="sport-dim-dash">-</span>') + "</td>" +
          teamTd +
          '<td class="col-hide-mobile">' + confBadge(t.conference_raw || t.conference, !!t.conference_champ) + "</td>" +
          '<td class="col-record">' + fmtRecordSmart(t.regular_record, t.playoff_record, t.record) + "</td>" +
          "<td>" + ratingBar(t.rating, barSc) + "</td>" +
          '<td class="rating-cell col-od col-hide-mobile">' + fmtOD(t.rating_o, t.rank_o) + "</td>" +
          '<td class="rating-cell col-od col-hide-mobile">' + fmtOD(t.rating_d, t.rank_d) + "</td>" +
          (hasProj ? '<td class="rating-cell col-od col-hide-mobile">' + fmtProj(t) + "</td>" : "") +
          (hasOdds ? '<td class="rating-cell col-od col-hide-mobile">' + fmtOddsPair(t.cfp_odds, t.cfp_odds_rank, t.title_odds, t.title_odds_rank) + "</td>" : "") +
          '<td class="col-last-match">' + renderLastMatch(t.last_match, season, isStale) +
          (t.last_match_date ? '<div class="sub-line-italic">' + t.last_match_date + "</div>" : "") + "</td>" +
          '<td class="col-hide-mobile col-honors">' + honorsBadge(t.cfp_status, t.cfp_appearance, t.champ_era, t.title_selectors) + "</td>" +
          "</tr>"
        );
      })
      .join("");

    standingsTableWrap.innerHTML =
      '<table class="sport-table"><thead><tr>' +
      '<th class="col-rank">OVR #</th><th class="col-rank col-hide-mobile">Conf #</th><th>Team</th>' +
      '<th class="col-hide-mobile">Conf</th><th class="col-record">W-L (Pct)</th><th>Rating</th>' +
      '<th class="col-hide-mobile col-od">OFF</th><th class="col-hide-mobile col-od">DEF</th>' +
      (hasProj ? '<th class="col-hide-mobile col-od" title="' + PROJ_TITLE + '">Proj Record</th>' : "") +
      (hasOdds ? '<th class="col-hide-mobile col-od" title="' + CFP_ODDS_TITLE + " " + TITLE_ODDS_TITLE + '">CFP / Title Odds</th>' : "") +
      '<th class="col-last-match">Last Game</th>' +
      '<th class="col-hide-mobile col-honors">Honors</th>' +
      "</tr></thead><tbody>" + rows + "</tbody></table>";
    attachLinks(standingsTableWrap);
  }

  function populateWeekSelect() {
    var snapshots = state.seasonData.snapshots;
    var options = snapshots.map(function (s, i) {
      return '<option value="' + i + '">' + s.date + (s.label ? " | " + s.label : "") + "</option>";
    });
    weekSelect.innerHTML = options.slice().reverse().join("");
    weekSelect.value = String(snapshots.length - 1);
  }

  function loadPrevSeasonFinalRank(year) {
    return fetch(BASE + "/seasons/" + (year - 1) + ".json")
      .then(function (r) { if (!r.ok) throw new Error("no prior season"); return r.json(); })
      .then(function (data) {
        var finalSnapshot = data.snapshots[data.snapshots.length - 1];
        var map = {};
        finalSnapshot.teams.forEach(function (t) {
          map[t.team] = { rank: t.rank, confRank: t.conf_rank, conf: t.conference_raw || t.conference };
        });
        return map;
      })
      .catch(function () { return null; });
  }

  function loadSeason(year) {
    return Promise.all([
      fetch(BASE + "/seasons/" + year + ".json").then(function (r) { return r.json(); }),
      loadPrevSeasonFinalRank(year)
    ])
      .then(function (results) {
        state.seasonData = results[0];
        state.prevSeasonFinalRankByTeam = results[1];
        populateWeekSelect();
        warmupNote.hidden = Number(year) !== 1983;
        updateDisruptedNote("ncaafbDisrupted", [year]);
        renderStandings();
      })
      .catch(function () {
        standingsTableWrap.innerHTML = '<p class="sport-error">Could not load season data</p>';
      });
  }

  seasonSelect.addEventListener("change", function () {
    loadSeason(Number(seasonSelect.value)).then(function () { writeUrl(); });
  });
  weekSelect.addEventListener("change", function () { renderStandings(); writeUrl(); });

  // ═══════════════════════════════ Team Summary ═══════════════════════════════

  var tsTeamSelect = document.getElementById("tsTeamSelect");
  var tsSeasonSelect = document.getElementById("tsSeasonSelect");
  var tsDateTypeSelect = document.getElementById("tsDateTypeSelect");
  var tsChartWrap = document.getElementById("tsChartWrap");
  var tsChart = document.getElementById("tsChart");
  var tsTableWrap = document.getElementById("tsTableWrap");

  function populateTeamSelect() {
    if (!state.teamsIndex) return;
    var filtered = state.tsConf === "all"
      ? state.teamsIndex
      : state.teamsIndex.filter(function (t) { return (t.all_conferences || [t.conference]).indexOf(state.tsConf) !== -1; });
    tsTeamSelect.innerHTML = '<option value="">- Select a team -</option>' + filtered.map(function (t) {
      var display = t.display_name || t.name;
      var priors = t.historical_names || [];
      var label = priors.length ? display + " (" + priors.join(" / ") + ")" : display;
      return '<option value="' + t.slug + '">' + label + "</option>";
    }).join("");
  }

  function loadTeamsIndex() {
    return fetch(BASE + "/teams_index.json")
      .then(function (r) { return r.json(); })
      .then(function (data) {
        state.teamsIndex = data;
        state.nameToSlug = {};
        data.forEach(function (t) {
          state.nameToSlug[t.name] = t.slug;
          if (t.display_name) state.nameToSlug[t.display_name] = t.slug;
          (t.historical_names || []).forEach(function (h) { state.nameToSlug[h] = t.slug; });
        });
        buildPills("tsConfPills", state.tsConf, onTsConf);
        populateTeamSelect();
      })
      .catch(function () {
        tsTeamSelect.innerHTML = "<option>Could not load teams</option>";
      });
  }

  function loadTeam(slug) {
    if (!slug) return Promise.resolve();
    if (state.teamCache[slug]) return Promise.resolve(finishLoadTeam(slug));
    tsTableWrap.innerHTML = '<p class="sport-loading">Loading team data...</p>';
    return fetch(BASE + "/teams/" + slug + ".json")
      .then(function (r) { return r.json(); })
      .then(function (data) {
        state.teamCache[slug] = data;
        return finishLoadTeam(slug);
      })
      .catch(function () {
        tsTableWrap.innerHTML = '<p class="sport-error">Could not load team data</p>';
      });
  }

  function finishLoadTeam(slug) {
    var data = state.teamCache[slug];
    var seasons = Object.keys(data.seasons).sort().reverse();
    var prevValue = tsSeasonSelect.value;
    tsSeasonSelect.innerHTML = seasons.map(function (s) {
      return '<option value="' + s + '">' + s + "</option>";
    }).join("");
    tsSeasonSelect.value = (prevValue && seasons.indexOf(prevValue) !== -1) ? prevValue : (seasons[0] || "");
    renderTeamTable();
  }

  function renderTeamTable() {
    var slug = tsTeamSelect.value;
    if (!slug || !state.teamCache[slug]) return;
    var data = state.teamCache[slug];
    var seasons = Object.keys(data.seasons).sort();
    var rows = [];
    var seasonFilter;

    if (state.tsView === "single") {
      seasonFilter = tsSeasonSelect.value;
      seasons.forEach(function (s) {
        if (s !== seasonFilter) return;
        var prevLastMatch = null;
        data.seasons[s].forEach(function (g) {
          var stale = prevLastMatch != null && g.last_match === prevLastMatch;
          rows.push(Object.assign({}, g, { season: s, _isStale: stale }));
          prevLastMatch = g.last_match;
        });
      });
      var prevSeasonGames = data.seasons[String(Number(seasonFilter) - 1)];
      var prevSeasonFinal = prevSeasonGames && prevSeasonGames.length ? prevSeasonGames[prevSeasonGames.length - 1] : null;
      rows.forEach(function (g, i) {
        var prevRow = i > 0 ? rows[i - 1] : prevSeasonFinal;
        if (!prevRow) return;
        g._prevRank = prevRow.rank;
        var curConf = g.conference_raw || g.conference;
        var prevConf = prevRow.conference_raw || prevRow.conference;
        if (prevConf === curConf) g._prevConfRank = prevRow.conf_rank;
      });
    } else {
      seasonFilter = "all";
      var flag = tsDateTypeSelect.value === "eor" ? 1 : 2;
      seasons.forEach(function (s) {
        data.seasons[s].forEach(function (g) {
          if (g.season_flag === flag) rows.push(Object.assign({}, g, { season: s }));
        });
      });
    }

    // Reserve the Top Rivals card's space before the chart measures its width,
    // so the chart is drawn at its final size (and the card matches its height).
    tsRivals.hidden = false;
    drawChart(rows, seasonFilter);
    renderTopRivals(slug, seasonFilter);

    // Unlike DILLON, SALAAM's canonical join key (data.team) is the bare
    // school name - it never includes the mascot, so it never equals a
    // full "School Mascot" display_name even when nothing renamed. Compare
    // against the team's CURRENT full name instead to detect a real
    // historical divergence (e.g. "Miami (OH) Redskins" vs today's
    // "Miami (OH) RedHawks").
    var currentFull = data.display_name || data.team;
    var isSingle = state.tsView === "single";
    var seasonsList = isSingle ? [seasonFilter] : rows.map(function (g) { return g.season; });
    if (isSingle) {
      updateDisruptedNote("tsDisruptedTop", seasonsList);
      updateDisruptedNote("tsDisruptedBottom", []);
    } else {
      updateDisruptedNote("tsDisruptedBottom", seasonsList);
      updateDisruptedNote("tsDisruptedTop", []);
    }

    var barSc = barScale(rows.map(function (g) { return g.rating; }));
    // Proj column only when a row in this view is from before its regular season ended.
    var hasProj = rows.some(function (g) { return g.proj; });
    var tableRows = rows.slice().reverse().map(function (g) {
      var wkLabel = g.week_label || "";
      var era = g.display_name && g.display_name !== currentFull ? g.display_name : "";
      // The team's own game day; the week's date on rows it sat out.
      var rowDate = g.game_date || g.date;
      var snapshotCell = wkLabel
        ? wkLabel + '<div class="sub-line-italic">' + rowDate + "</div>"
        : rowDate;
      // All-seasons view: the team's circle for that year beside the season.
      var dot = !isSingle && window.TeamColors ? TeamColors.dot("CFB", data.team, g.season) : "";
      var seasonText = dot ? '<span class="tc-glue">' + dot + g.season + "</span>" : g.season;
      var seasonCell = era
        ? seasonText + '<div class="sub-line-italic">' + era + "</div>"
        : seasonText;
      return (
        "<tr>" +
        '<td class="col-rank linked" data-season-link="' + g.season + '">' + seasonCell + (state.tsView !== "single" ? seasonTag(g.season) : "") + "</td>" +
        '<td class="sport-week-cell">' + snapshotCell + "</td>" +
        '<td class="col-last-match">' + renderLastMatch(g.last_match, g.season, !!g._isStale) + "</td>" +
        '<td class="col-record">' + fmtRecordSmart(g.regular_record, g.playoff_record, g.record) + "</td>" +
        '<td class="col-rank">' + fmtRankMove(g.rank, g._prevRank) + "</td>" +
        '<td class="col-rank col-hide-mobile">' + (g.conf_rank != null ? fmtRankMove(g.conf_rank, g._prevConfRank) : '<span class="sport-dim-dash">-</span>') + "</td>" +
        "<td>" + ratingBar(g.rating, barSc) + "</td>" +
        '<td class="rating-cell col-od col-hide-mobile">' + fmtOD(g.rating_o, g.rank_o) + "</td>" +
        '<td class="rating-cell col-od col-hide-mobile">' + fmtOD(g.rating_d, g.rank_d) + "</td>" +
        (hasProj ? '<td class="rating-cell col-od col-hide-mobile">' + fmtProj(g) + "</td>" : "") +
        '<td class="rating-cell col-od col-hide-mobile">' + fmtOddsPair(g.cfp_odds, g.cfp_odds_rank, g.title_odds, g.title_odds_rank) + "</td>" +
        '<td class="col-hide-mobile">' + confBadge(g.conference_raw || g.conference, !!g.conference_champ) + "</td>" +
        '<td class="col-hide-mobile col-honors">' + honorsBadge(g.cfp_status, g.cfp_appearance, g.champ_era, g.title_selectors) + "</td>" +
        "</tr>"
      );
    }).join("");

    tsTableWrap.innerHTML =
      '<table class="sport-table"><thead><tr>' +
      '<th class="col-rank">Season</th><th>Week</th><th class="col-last-match">Last Game</th>' +
      '<th class="col-record">W-L (Pct)</th><th class="col-rank">OVR #</th><th class="col-rank col-hide-mobile">Conf #</th>' +
      "<th>Rating</th><th class=\"col-hide-mobile col-od\">OFF</th><th class=\"col-hide-mobile col-od\">DEF</th>" +
      (hasProj ? '<th class="col-hide-mobile col-od" title="' + PROJ_TITLE + '">Proj Record</th>' : "") +
      '<th class="col-hide-mobile col-od" title="' + CFP_ODDS_TITLE + " " + TITLE_ODDS_TITLE + '">CFP / Title Odds</th>' +
      '<th class="col-hide-mobile">Conf</th><th class="col-hide-mobile col-honors">Honors</th>' +
      "</tr></thead><tbody>" + tableRows + "</tbody></table>";
    attachLinks(tsTableWrap);
  }

  // Hand-rolled SVG rating-over-time chart. Trophy markers key off cfp_status +
  // season_flag===2 (the title-game snapshot), not a hardcoded week number -
  // SALAAM's own source uses this same season_flag check rather than DILLON's
  // week!==104 convention.
  function drawChart(rows, seasonFilter) {
    if (rows.length < 2) { tsChartWrap.hidden = true; return; }
    tsChartWrap.hidden = false;

    var W = tsChart.parentElement.clientWidth - 32;
    var H = 180;
    tsChart.setAttribute("viewBox", "0 0 " + W + " " + H);

    var D_DEFAULT = 20, D_CAP = 48;
    var peak = 0;
    rows.forEach(function (r) { peak = Math.max(peak, Math.abs(r.rating || 0)); });
    var CHART_MAX = Math.min(D_CAP, Math.max(D_DEFAULT, peak * 1.12));
    var CHART_MIN = -CHART_MAX;
    var CTOP = 10, CBOT = 152;

    function px(i) { return (i / (rows.length - 1)) * (W - 20) + 10; }
    function clampR(r) { return Math.max(CHART_MIN, Math.min(CHART_MAX, r)); }
    function py(r) { return CBOT - ((clampR(r) - CHART_MIN) / (CHART_MAX - CHART_MIN)) * (CBOT - CTOP); }

    var zeroY = py(0);
    var points = rows.map(function (r, i) { return px(i).toFixed(1) + "," + py(r.rating).toFixed(1); }).join(" ");

    // Team colors when every season has them (js/team-colors.js); otherwise
    // the usual cyan/pink line.
    var tc = tsTeamSelect.value && window.TeamColors ? TeamColors.chartLine("CFB", tsTeamSelect.value, rows, px, py, zeroY, H) : null;
    var useTeam = !!tc;

    function ctxLine(v) {
      var y = py(v).toFixed(1);
      var col = useTeam ? "var(--muted)" : (v > 0 ? "var(--accent)" : "var(--accent-2)");
      return '<line x1="10" y1="' + y + '" x2="' + (W - 10).toFixed(1) + '" y2="' + y +
        '" stroke="' + col + '" stroke-width="1" stroke-dasharray="3,3" stroke-opacity="0.55"/>' +
        '<text x="12" y="' + (py(v) - 3).toFixed(1) + '" font-size="9" fill="' + col + '">' + (v > 0 ? "+" : "") + v + "</text>";
    }
    var contextLines = ctxLine(D_DEFAULT) + ctxLine(-D_DEFAULT);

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

    var isSingle = seasonFilter !== "all";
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
      if (!r.cfp_status || r.season_flag !== 2) return;
      var emoji = r.cfp_status === 2 ? "👑" : "🥈";
      var titleText = (r.cfp_status === 2 ? "National Champion (" : "National Runner-Up (") + r.season + ")";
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
      contextLines +
      '<line x1="10" y1="' + zeroY.toFixed(1) + '" x2="' + (W - 10).toFixed(1) + '" y2="' + zeroY.toFixed(1) + '" stroke="var(--muted)" stroke-width="1" stroke-dasharray="4,3"/>' +
      '<line x1="10" y1="' + (CBOT + 2) + '" x2="' + (W - 10).toFixed(1) + '" y2="' + (CBOT + 2) + '" stroke="var(--muted)" stroke-width="1"/>' +
      ticks.join("") + xlabels.join("") +
      (tc ? tc.lines : '<polyline points="' + points + '" fill="none" stroke="url(#lineGrad)" stroke-width="2.5" stroke-linejoin="round"/>') +
      clipMarks.join("") + trophies.join("");
  }

  tsTeamSelect.addEventListener("change", function () { loadTeam(tsTeamSelect.value).then(function () { writeUrl(); }); });
  tsSeasonSelect.addEventListener("change", function () { renderTeamTable(); writeUrl(); });
  tsDateTypeSelect.addEventListener("change", function () { renderTeamTable(); writeUrl(); });

  // ═══════════════════════════════ National Champions ═══════════════════════════════
  // No 18-derived-rankings sub-view here (confirmed absent from SALAAM's source) -
  // just the champion list with a conference filter, plus split/co-championship
  // handling for poll-era seasons where AP and Coaches disagreed.

  var historyTableWrap = document.getElementById("historyTableWrap");

  function loadChampions() {
    return fetch(BASE + "/champions.json")
      .then(function (r) { return r.json(); })
      .then(function (data) {
        state.championsData = data;
        renderChampions();
      })
      .catch(function () {
        historyTableWrap.innerHTML = '<p class="sport-error">Could not load champions</p>';
      });
  }

  function teamNameHtml(t, season) {
    var sel = (t.selectors && t.selectors.length) ? t.selectors.join("+") : "";
    var selTag = sel ? '<span class="finish-badge finish-champion sport-sel-tag">' + sel + " 👑</span>" : "";
    var conf = confBadge(t.conference_raw || t.conference, !!t.conference_champ);
    var cnt = t.title_count
      ? ' <span class="dim-pct">(' + t.title_count + " 👑)</span>"
      : t.runner_up_count
      ? ' <span class="dim-pct">(' + t.runner_up_count + " 🥈)</span>"
      : "";
    var slug = state.nameToSlug[t.team];
    var teamLabel = t.display_name || t.team;
    var nameHtml = slug
      ? '<span class="team-link linked" data-team-slug="' + slug + '" data-season="' + season + '">' + teamLabel + "</span>"
      : teamLabel;
    return '<div class="sport-champ-name">' + nameHtml + selTag + cnt + "</div><div class=\"sport-champ-conf\">" + conf + "</div>";
  }

  // 5-cell single-team row (team / Rating[+OVR rank] / OFF[+rank] / DEF[+rank] / W-L).
  // Split/co-championship seasons render each team on its OWN <tr> (see
  // renderChampions) instead of stacking two teams inside one cell - a per-cell
  // stack put each column's divider at a different height since cell content
  // heights differ, so the dashed lines never lined up across columns. Real
  // adjacent rows share one clean row boundary for every column instead.
  function teamCells(t, bg, season) {
    if (!t) return '<td class="' + bg + ' sport-dim-dash" style="text-align:center" colspan="5">-</td>';
    return (
      '<td class="' + bg + ' team-cell">' + teamNameHtml(t, season) + "</td>" +
      '<td class="' + bg + ' rating-cell col-od">' + fmtOD(t.rating, t.rank) + "</td>" +
      '<td class="' + bg + ' rating-cell col-od col-hide-mobile">' + fmtOD(t.rating_o, t.rank_o) + "</td>" +
      '<td class="' + bg + ' rating-cell col-od col-hide-mobile">' + fmtOD(t.rating_d, t.rank_d) + "</td>" +
      '<td class="' + bg + ' col-hide-mobile col-record">' + fmtRecordStacked(t.regular_record, t.playoff_record) + "</td>"
    );
  }

  function renderChampions() {
    if (!state.championsData) return;
    var entries = state.championsData.CFB || [];
    if (state.historyConf !== "all") {
      entries = entries.filter(function (e) {
        var confs = [e.champion, e.co_champion, e.runner_up].filter(Boolean).map(function (t) { return t.conference; });
        return confs.indexOf(state.historyConf) !== -1;
      });
    }
    if (!entries.length) {
      historyTableWrap.innerHTML = '<p class="sport-loading">No champions for this filter</p>';
      return;
    }

    updateDisruptedNote("championsDisrupted", entries.map(function (e) { return e.season; }));

    var rows = entries.map(function (e) {
      var hasCo = !!e.co_champion;
      var rspan = hasCo ? 2 : 1;
      var eraTag = e.era ? '<div class="sub-line">' + e.era + "</div>" : "";
      var seasonCell = '<td class="season-cell linked" data-season-link="' + e.season + '" rowspan="' + rspan + '">' + e.season + seasonTag(e.season) + eraTag + "</td>";
      var scoreCell = '<td class="divider-col" rowspan="' + rspan + '">' + (e.final_score || '<span class="sport-dim-dash">-</span>') + "</td>";
      // co_champion only occurs in poll-era seasons, which never had a title
      // game to produce a runner_up (confirmed against live data - every
      // co_champion entry has runner_up: null) - the collapsed dash spans
      // both sub-rows. Still handled generically in case that ever changes.
      var runnerCell = e.runner_up
        ? teamCells(e.runner_up, "col-ru", e.season)
        : '<td class="col-ru sport-dim-dash" style="text-align:center" colspan="5" rowspan="' + rspan + '">-</td>';

      if (hasCo) {
        return (
          '<tr class="sport-split-top">' + seasonCell + teamCells(e.champion, "col-champ", e.season) + scoreCell + runnerCell + "</tr>" +
          "<tr>" + teamCells(e.co_champion, "col-champ", e.season) + "</tr>"
        );
      }
      return "<tr>" + seasonCell + teamCells(e.champion, "col-champ", e.season) + scoreCell + runnerCell + "</tr>";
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
      "</tr></thead><tbody>" + rows + "</tbody></table>";
    attachLinks(historyTableWrap);
  }

  var HIST_KEY = "CFB";
  function histSlug(t) { return state.nameToSlug[t.team] || state.nameToSlug[t.display_name]; }
  function histSeasonInner(e) { return e.season + seasonTag(e.season) + (e.era ? '<div class="sub-line">' + e.era + "</div>" : ""); }
  var HIST_COPY = {
    bestChamps: "Top 10 champions by overall Rating. The strongest teams ever to win a national title.",
    worstChamps: "Bottom 10 champions by overall Rating. The weakest teams ever to win a national title.",
    bestLosers: "Top 10 runner-ups by overall Rating. The strongest teams ever to lose a national title game (BCS and CFP, 1998 on).",
    worstLosers: "Bottom 10 runner-ups by overall Rating. The weakest teams ever to lose a national title game (BCS and CFP, 1998 on).",
    bestOff: "Top 10 champions by Offense rating. The most explosive offenses ever to win a national title.",
    worstOff: "Bottom 10 champions by Offense rating. The weakest offenses ever to ride a championship defense.",
    bestDef: "Top 10 champions by Defense rating. The most suffocating defenses ever to win a national title.",
    worstDef: "Bottom 10 champions by Defense rating. The weakest defenses ever to win on the back of an elite offense.",
    bestMatchup: "Top 10 BCS and CFP title games by pre-final matchup quality. Formula: max(Rating) + 2 × min(Rating), which weights the weaker team double to reward balanced strength over one-sided star power.",
    worstMatchup: "Bottom 10 BCS and CFP title games by pre-final matchup quality. Formula: max(Rating) + 2 × min(Rating), which weights the weaker team double to penalize lopsided matchups over evenly-mediocre ones.",
    closest: "Top 10 BCS and CFP title games by smallest pre-final rating gap. Signed diff is from the champion's POV (negative = upset).",
    blowout: "Top 10 BCS and CFP title games by largest pre-final rating gap. The biggest predicted mismatches, regardless of who actually won.",
    upsets: function (n) { return n + " BCS and CFP title games where the model picked the loser by pre-final rating. Sorted from biggest upset down."; },
    repeat: function (n, s) { return n + " repeat-championship runs (" + s + " total seasons across consecutive titles, a split title included)."; },
    rematches: function (g, m, k) { return g + " BCS and CFP title game rematch groups (" + m + " total meetings). A group continues as long as the same two teams meet again within " + k + " years."; },
    leap: "Top 10 champions by rating gained from the end of the regular season to the end of the postseason. The teams that leveled up the most over their title run.",
    leapSub: "Season &rarr; Postseason",
    favorites: "Top 10 champions based on odds to win it all at the end of the regular season (CFP era, 2014 on)",
    longShots: "Bottom 10 champions based on odds to win it all at the end of the regular season (CFP era, 2014 on)",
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
  state.goatMode = "ps";
  state.goatMetric = "react";
  state.goatConf = "all";

  function loadGoat() {
    return Promise.all([
      fetch(BASE + "/goat_rs.json").then(function (r) { return r.json(); }),
      fetch(BASE + "/goat_ps.json").then(function (r) { return r.json(); }),
      fetch(BASE + "/goat_rs_o.json").then(function (r) { return r.json(); }),
      fetch(BASE + "/goat_rs_d.json").then(function (r) { return r.json(); }),
      fetch(BASE + "/goat_ps_o.json").then(function (r) { return r.json(); }),
      fetch(BASE + "/goat_ps_d.json").then(function (r) { return r.json(); }),
    ]).then(function (results) {
      state.goatData = {
        rs: results[0], ps: results[1], rs_o: results[2], rs_d: results[3], ps_o: results[4], ps_d: results[5],
      };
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
    var pick = goatPick();
    var GOAT_METRICS = [
      { field: "rating", label: "Rating" },
      { field: "rating_o", label: "OFF" },
      { field: "rating_d", label: "DEF" },
    ];
    var data = pick.data;
    if (!data) return;
    goatNoteEl.textContent = "Top " + data.length + " single-season ratings · " +
      (state.goatMode === "rs" ? "end of regular season, all teams" : "end of playoffs, champions only");
    var teams = state.goatConf === "all" ? data : data.filter(function (t) { return t.conference === state.goatConf; });
    updateDisruptedNote("goatDisrupted", teams.map(function (t) { return t.season; }));
    var barSc = barScale(teams.map(function (t) { return t[pick.field]; }));

    var rows = teams.map(function (t) {
      var slug = state.nameToSlug[t.team];
      var teamLabel = t.display_name || t.team;
      var teamTd = slug
        ? '<td class="team-cell linked" data-team-slug="' + slug + '" data-season="' + t.season + '">' + teamLabel + "</td>"
        : '<td class="team-cell">' + teamLabel + "</td>";
      var metricCells = GOAT_METRICS.map(function (m) {
        return m.field === pick.field
          ? '<td class="col-od">' + ratingBar(t[m.field], barSc) + "</td>"
          : '<td class="rating-cell col-od col-hide-mobile">' + fmtOD(t[m.field], null) + "</td>";
      }).join("");
      return (
        "<tr>" +
        '<td class="col-rank">' + t.rank + "</td>" +
        '<td class="col-rank linked" data-season-link="' + t.season + '">' + t.season + seasonTag(t.season) + "</td>" +
        teamTd +
        '<td class="col-hide-mobile">' + confBadge(t.conference_raw || t.conference, !!t.conference_champ) + "</td>" +
        '<td class="col-hide-mobile col-record">' + fmtRecordStacked(t.regular_record, t.playoff_record) + "</td>" +
        metricCells +
        '<td class="col-hide-mobile col-honors">' + honorsBadge(t.cfp_status, t.cfp_appearance, t.champ_era, t.title_selectors) + "</td>" +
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
      '<th class="col-hide-mobile col-honors">Honors</th>' +
      "</tr></thead><tbody>" + rows + "</tbody></table>";
    attachLinks(goatTableWrap);
  }

  buildPills("goatConfPills", state.goatConf, function (v) { state.goatConf = v; renderGoat(); writeUrl(); });
  buildPills("goatMetricPills", state.goatMetric, function (v) { state.goatMetric = v; renderGoat(); writeUrl(); }, [
    { value: "react", label: "Rating (overall)" }, { value: "o", label: "Offense only" }, { value: "d", label: "Defense only" },
  ]);
  buildPills("goatModePills", state.goatMode, function (v) { state.goatMode = v; renderGoat(); writeUrl(); }, [
    { value: "rs", label: "End of regular season" }, { value: "ps", label: "End of playoffs" },
  ]);
  buildPills("historyConfPills", state.historyConf, function (v) { state.historyConf = v; renderChampions(); writeUrl(); });

  // ═══════════════════════════════ CFP ═══════════════════════════════════
  // Before selection day: the CFP race (every team at 1%+ to make the field),
  // from the season's weekly standings files. From selection day on: the
  // knockout grid (same code as sports-nfl.js), from playoff_odds/<season>.json.
  // Lands here while the current season's playoff is under way.

  var cfpTitle = document.getElementById("cfpTitle");
  var cfpNote = document.getElementById("cfpNote");
  var cfpSeasonSelect = document.getElementById("cfpSeasonSelect");
  var cfpDateSelect = document.getElementById("cfpDateSelect");
  var cfpStamp = document.getElementById("cfpStamp");
  var poWrap = document.getElementById("poWrap");
  var cfpFoot = document.getElementById("cfpFoot");
  var POWER_CONFS = ["SEC", "Big Ten", "Big 12", "ACC"];
  state.cfpSeasons = {};
  state.poIndex = null;

  function fieldSize(season) { return season >= 2024 ? 12 : 4; }
  function cfpPct(v) { return oddsPct(v); }
  function cfpHeat(v, lo, hi) {
    var MAXA = 0.70;
    if (!isFinite(lo) || hi <= lo) return "background:color-mix(in srgb, var(--accent) 6%, #fff)";
    var x = Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
    if (x >= 0.5) return "background:color-mix(in srgb, var(--accent) " + ((x - 0.5) * 2 * MAXA * 100).toFixed(1) + "%, #fff)";
    return "background:color-mix(in srgb, var(--accent-2) " + ((0.5 - x) * 2 * MAXA * 100).toFixed(1) + "%, #fff)";
  }

  function loadCfp(seasonsIndex) {
    var seasons = seasonsIndex.seasons.filter(function (y) { return y >= CFP_FIRST_SEASON; });
    cfpSeasonSelect.innerHTML = seasons.map(function (y) { return '<option value="' + y + '">' + y + "</option>"; }).join("");
    cfpSeasonSelect.onchange = function () { loadCfpSeason(Number(cfpSeasonSelect.value)).then(function () { writeUrl(); }); };
    cfpDateSelect.onchange = function () { renderCfp(); writeUrl(); };
    return fetch(BASE + "/playoff_odds/index.json")
      .then(function (r) { return r.json(); })
      .catch(function () { return { seasons: [], n_sims: 10000 }; })
      .then(function (idx) {
        state.poIndex = idx;
        return loadCfpSeason(seasons[0]);
      })
      .then(function () {
        var d = state.cfpSeasons[seasons[0]];
        var last = d.bracket && d.bracket.snapshots[d.bracket.snapshots.length - 1];
        if (last && last.stage !== "Champion" && !state.userPickedTab) activateTab("cfp");
      });
  }

  function loadCfpSeason(season) {
    var have = state.cfpSeasons[season];
    var p = have ? Promise.resolve(have) : Promise.all([
      fetch(BASE + "/seasons/" + season + ".json").then(function (r) { return r.json(); }),
      state.poIndex.seasons.indexOf(season) !== -1
        ? fetch(BASE + "/playoff_odds/" + season + ".json").then(function (r) { return r.json(); })
        : Promise.resolve(null),
    ]).then(function (res) {
      // Weekly race snapshots up to selection day, then one per playoff game day.
      var br = res[1] ? res[1].snapshots : [];
      var sel = br.length ? br[0].date : "9999";
      var views = res[0].snapshots.filter(function (s) {
        return s.date < sel && s.teams.some(function (t) { return t.cfp_odds != null; });
      }).map(function (s) { return { date: s.date, label: s.label || "", race: s }; });
      br.forEach(function (s, i) {
        views.push({ date: s.date, label: i === 0 ? "Selection day" : s.stage, bracket: s });
      });
      return { season: season, views: views, bracket: res[1] };
    });
    return p.then(function (d) {
      state.cfpSeasons[season] = d;
      state.cfpSeason = season;
      cfpSeasonSelect.value = String(season);
      cfpDateSelect.innerHTML = d.views.map(function (v, i) {
        return '<option value="' + i + '">' + v.date + (v.label ? " | " + v.label : "") + "</option>";
      }).reverse().join("");
      cfpDateSelect.value = String(d.views.length - 1);
      renderCfp();
    });
  }

  function renderCfp() {
    var d = state.cfpSeasons[state.cfpSeason];
    if (!d) return;
    var v = d.views[Number(cfpDateSelect.value)];
    if (v.bracket) renderCfpBracket(d, v.bracket);
    else renderCfpRace(d, v.race);
  }

  function renderCfpRace(d, snap) {
    var season = d.season;
    var n = fieldSize(season);
    var twelve = n === 12;
    cfpTitle.textContent = season + " College Football Playoff Race";
    cfpNote.textContent = (state.poIndex.n_sims || 10000).toLocaleString() +
      " Monte Carlo simulations of the rest of the season, the conference title games, the selection committee and the playoff · teams with a 1%+ chance to make the field";
    var teams = snap.teams.filter(function (t) { return t.cfp_odds != null && t.cfp_odds >= 0.01; })
      .sort(function (a, b) { return (b.cfp_odds - a.cfp_odds) || (b.title_odds - a.title_odds); });
    var g6Label = season >= 2026 ? "Group of 6" : "Group of 5";
    var g6 = snap.teams.filter(function (t) {
      var c = t.conference_raw || t.conference;
      return t.cfp_odds && POWER_CONFS.indexOf(c) === -1 && c !== "FBS Independents" && !(c === "Pac-12" && season < 2024);
    }).sort(function (a, b) { return b.cfp_odds - a.cfp_odds; }).slice(0, 4).filter(function (t) { return t.cfp_odds >= 0.01; });
    cfpStamp.innerHTML = '<span class="wc-md-label">' + (snap.label || snap.date) + "</span>" +
      (twelve && g6.length ? '<span class="wc-md-label">' + g6Label + " bid</span>" + g6.map(function (t) {
        return '<span class="wc-result">' + (t.display_name || t.team) + " <b>" + cfpPct(t.cfp_odds) + "</b></span>";
      }).join("") : "");

    function range(key) {
      var vs = teams.map(function (t) { return t[key]; }).filter(function (v) { return v != null; });
      return [Math.min.apply(null, vs), Math.max.apply(null, vs)];
    }
    var cols = [["conf_odds", "Conf Title"], ["cfp_odds", "CFP"]];
    if (twelve) cols.push(["bye_odds", "Bye"]);
    cols.push(["title_odds", "Title 🏆"]);
    var ranges = cols.map(function (c) { return range(c[0]); });
    var rows = teams.map(function (t, i) {
      var slug = state.nameToSlug[t.team];
      var label = t.display_name || t.team;
      var teamTd = slug
        ? '<td class="team-cell linked" data-team-slug="' + slug + '" data-season="' + season + '">' + label + "</td>"
        : '<td class="team-cell">' + label + "</td>";
      var cells = cols.map(function (c, k) {
        var v = t[c[0]];
        var cls = "col-od wc-heat" + (k === cols.length - 1 ? " wc-champ-cell" : "") + (c[0] === "conf_odds" || c[0] === "bye_odds" ? " col-hide-mobile" : "");
        if (v == null || (c[0] === "conf_odds" && !v)) return '<td class="' + cls + '"><span style="color:var(--muted)">-</span></td>';
        // One-sided shade (0 = white): the long tail of 1-5% teams would
        // otherwise turn the whole table the low-end color.
        var a = ranges[k][1] > 0 ? Math.min(1, v / ranges[k][1]) * 70 : 0;
        return '<td class="' + cls + '" style="background:color-mix(in srgb, var(--accent) ' + a.toFixed(1) + '%, #fff)">' + cfpPct(v) + "</td>";
      }).join("");
      var cut = i === n - 1 && teams.length > n ? ' class="cfp-cut-row"' : "";
      return "<tr" + cut + ">" +
        '<td class="col-rank">' + (i + 1) + "</td>" + teamTd +
        '<td class="col-hide-mobile">' + confBadge(t.conference_raw || t.conference, false) + "</td>" +
        '<td class="col-record">' + fmtRecord(t.regular_record || t.record) + "</td>" +
        '<td class="col-od rating-cell">' + fmtOD(t.rating, t.rank) + "</td>" +
        cells + "</tr>";
    }).join("");
    poWrap.innerHTML =
      '<table class="sport-table wc-odds-table"><thead><tr>' +
      '<th style="text-align:center;width:44px">#</th><th style="width:176px">Team</th>' +
      '<th class="col-hide-mobile" style="width:76px">Conf</th>' +
      '<th class="col-record" style="width:104px">W-L (Pct)</th>' +
      '<th class="col-od" style="width:60px">Rating</th>' +
      cols.map(function (c) {
        return '<th class="col-od wc-col' + (c[0] === "conf_odds" || c[0] === "bye_odds" ? " col-hide-mobile" : "") + '">' + c[1] + "</th>";
      }).join("") +
      "</tr></thead><tbody>" + rows + "</tbody></table>";
    cfpFoot.hidden = teams.length <= n;
    cfpFoot.textContent = "Line = projected cut: the " + n + " likeliest teams to make the field";
    attachLinks(poWrap);
  }

  function renderCfpBracket(d, view) {
    var short = d.bracket.rounds_short;
    var nR = short.length;
    cfpTitle.textContent = d.season + " College Football Playoff 🏆 Win Probability";
    cfpNote.textContent = (view.n_sims || state.poIndex.n_sims || 0).toLocaleString() + " Monte Carlo simulations · each column is the chance to advance past that round";
    cfpStamp.innerHTML = '<span class="wc-md-label">' + view.stage + "</span>";
    cfpFoot.hidden = true;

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
      return '<td class="' + cls + '" style="' + cfpHeat(t.adv[k], range[k][0], range[k][1]) + '">' + cfpPct(t.adv[k]) + "</td>";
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
      var slug = state.nameToSlug[t.team];
      var teamTd = slug
        ? '<td class="team-cell linked" data-team-slug="' + slug + '" data-season="' + d.season + '">' + t.team + "</td>"
        : '<td class="team-cell">' + t.team + "</td>";
      return "<tr>" +
        '<td class="col-rank">' + t.seed + "</td>" + teamTd +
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
    poWrap.innerHTML =
      '<table class="sport-table wc-odds-table"><thead><tr>' +
      '<th style="text-align:center;width:56px">Seed</th><th style="width:176px">Team</th>' +
      '<th class="col-od" style="width:60px">Rating</th>' +
      '<th class="col-hide-mobile col-od" style="width:56px">OFF</th>' +
      '<th class="col-hide-mobile col-od" style="width:56px">DEF</th>' +
      "<th>Results</th>" + heads +
      "</tr></thead><tbody>" + rows + "</tbody></table>";
    attachLinks(poWrap);
  }

  // ═══════════════════════════════ Weekly Matchups ════════════════════════
  // Port of DILLON's tab (sports-nfl.js). Every FBS game of a week, previewed
  // from SALAAM's ratings going into it: win probability, line, O/U, and the
  // stakes (each team's CFP and title odds with a win vs a loss, from
  // simulations of the rest of the season split by that game's result).
  // Bowls outside the CFP have no stakes. Data: weekly_matchups/<season>.json.

  var wmNav = document.getElementById("ncaafbWmNav");
  var wmNote = document.getElementById("wmNote");
  var wmSeasonSelect = document.getElementById("wmSeasonSelect");
  var wmWeekSelect = document.getElementById("wmWeekSelect");
  var wmSortPills = document.getElementById("wmSortPills");
  var wmStamp = document.getElementById("wmStamp");
  var wmWrap = document.getElementById("wmWrap");
  state.wmSeasons = {};
  // Sort choice persists across weeks/seasons and visits (per device).
  state.wmSort = "juice";
  try { if (localStorage.getItem("salaamWmSort") === "kickoff") state.wmSort = "kickoff"; } catch (e) {}
  state.wmDefaultWeek = {};
  function syncWmSortPills() {
    wmSortPills.querySelectorAll(".pill").forEach(function (p) { p.classList.toggle("active", p.dataset.wmsort === state.wmSort); });
  }
  syncWmSortPills();
  wmSortPills.addEventListener("click", function (e) {
    var btn = e.target.closest(".pill[data-wmsort]");
    if (!btn || btn.dataset.wmsort === state.wmSort) return;
    state.wmSort = btn.dataset.wmsort;
    try { localStorage.setItem("salaamWmSort", state.wmSort); } catch (err) {}
    syncWmSortPills();
    renderWeeklyMatchups();
    writeUrl();
  });

  var WM_QUALITY_TITLE = "How good and how even the matchup is: both teams' ratings and how close SALAAM has the game. 0-100, ranked against every game.";
  var WM_STAKES_TITLE = "How much the result swings both teams' CFP and title odds. 0-100, ranked against every game.";
  var WM_JUICE_TITLE = "Quality and Stakes combined (their geometric mean). A game needs both to score high.";
  var WM_BOWLS = 101;
  function wmPct(v) {
    if (v == null) return "-";
    if (v === 0) return "0%";
    return oddsPct(v);
  }
  // Kickoff in the viewer's own time zone (data is UTC); M/D/YYYY per fleet
  // style. Games with no listed time show just the day and date.
  function wmKickoff(g) {
    if (g.kickoff) {
      var d = new Date(g.kickoff);
      return d.toLocaleDateString("en-US", { weekday: "short" }) + " " +
        d.toLocaleDateString("en-US", { month: "numeric", day: "numeric", year: "numeric" }) + ", " +
        d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZoneName: "short" });
    }
    if (g.date) {
      var p = g.date.split("-");
      var dd = new Date(+p[0], +p[1] - 1, +p[2]);
      return dd.toLocaleDateString("en-US", { weekday: "short" }) + " " + (+p[1]) + "/" + (+p[2]) + "/" + p[0];
    }
    return "";
  }
  function wmPick(g) {
    var home = g.p_home >= 0.5;
    return { school: home ? g.home_school : g.away_school, p: home ? g.p_home : 1 - g.p_home, home: home };
  }
  function wmLine(g) {
    if (Math.abs(g.line) < 0.25) return "Pick'em";
    return (g.line > 0 ? g.home_school : g.away_school) + " by " + Math.abs(g.line);
  }
  function wmCorrect(g) {
    if (!g.result || g.result.home === g.result.away) return null;
    return (g.p_home >= 0.5) === (g.result.home > g.result.away);
  }
  function wmPctOf(rec) {
    var m = rec.match(/^(\d+)-(\d+)(?:-(\d+))?$/);
    if (!m) return 0;
    var w = +m[1], l = +m[2], t = +(m[3] || 0), n = w + l + t;
    return n ? (w + 0.5 * t) / n : 0.5;
  }

  function loadWeeklyMatchups() {
    return fetch(BASE + "/weekly_matchups/index.json")
      .then(function (r) { return r.json(); })
      .then(function (idx) {
        state.wmIndex = idx;
        if (!idx.seasons.length) return;
        wmNav.hidden = false;
        wmSeasonSelect.innerHTML = idx.seasons.map(function (y) { return '<option value="' + y + '">' + y + "</option>"; }).join("");
        wmSeasonSelect.onchange = function () { loadWmSeason(Number(wmSeasonSelect.value)).then(function () { writeUrl(); }); };
        wmWeekSelect.onchange = function () { renderWeeklyMatchups(); writeUrl(); };
        return loadWmSeason(idx.seasons[0]);
      })
      .catch(function () {});
  }

  function loadWmSeason(season) {
    var have = state.wmSeasons[season];
    var p = have ? Promise.resolve(have) : fetch(BASE + "/weekly_matchups/" + season + ".json").then(function (r) { return r.json(); });
    return p.then(function (d) {
      state.wmSeasons[season] = d;
      state.wmSeason = season;
      wmSeasonSelect.value = String(season);
      // Default: the first week with games still to play, else the last week.
      var cur = d.weeks.filter(function (w) { return w.games.some(function (g) { return !g.result; }); })[0] || d.weeks[d.weeks.length - 1];
      wmWeekSelect.innerHTML = d.weeks.slice().reverse().map(function (w) {
        return '<option value="' + w.week + '">' + w.label + "</option>";
      }).join("");
      wmWeekSelect.value = String(cur.week);
      state.wmDefaultWeek[season] = cur.week;
      renderWeeklyMatchups();
    });
  }

  function wmTeamLink(name, season) {
    var slug = state.nameToSlug[name];
    return slug ? '<span class="team-link linked" data-team-slug="' + slug + '" data-season="' + season + '">' + name + "</span>" : name;
  }

  function wmStakesLines(g, key, ps) {
    return ["away", "home"].map(function (side) {
      var s = g.stakes[side];
      if (key === "cfp") {
        if (s.cfp_win == null) return "";
        return '<div class="wm-stake">' + wmPct(s.cfp_win) + ' <span class="wm-dim">/</span> ' + wmPct(s.cfp_loss) + "</div>";
      }
      return '<div class="wm-stake">' + wmPct(s.title_win) + ' <span class="wm-dim">/</span> ' + (ps ? "out" : wmPct(s.title_loss)) + "</div>";
    }).join("");
  }

  function wmResult(g) {
    if (!g.result) return '<span class="wm-dim">-</span>';
    var ok = wmCorrect(g);
    var mark = ok == null ? "&nbsp;" : (ok ? '<span class="wc-w">&#10003;</span>' : '<span class="wc-l">&#10007;</span>');
    // Three lines that mirror the Matchup cell: away, home, then the pick
    // mark on the kickoff line's row.
    function wlt(us, them) {
      return us > them ? ' <span class="wc-w">W</span>' : us < them ? ' <span class="wc-l">L</span>' : ' <span class="wc-t">T</span>';
    }
    return "<div>" + g.away_school + " " + g.result.away + wlt(g.result.away, g.result.home) + "</div>" +
      "<div>" + g.home_school + " " + g.result.home + wlt(g.result.home, g.result.away) + "</div>" +
      (wmKickoff(g) ? '<div class="wm-mark-line sub-line-italic">' + mark + "</div>" : "");
  }


  function renderWeeklyMatchups() {
    var d = state.wmSeasons[state.wmSeason];
    if (!d) return;
    var week = Number(wmWeekSelect.value);
    var wk = d.weeks.filter(function (w) { return w.week === week; })[0];
    var bowls = week === WM_BOWLS;
    var ps = week > WM_BOWLS;              // CFP rounds
    wmNote.textContent = bowls
      ? "Win probability, line, and O/U for every bowl outside the CFP from SALAAM's ratings going into bowl season. These games don't change anyone's CFP or title odds, so they have no Stakes."
      : "Win probability, line, and O/U for every FBS game from SALAAM's ratings going into the week. " +
        "Stakes show each team's CFP and title odds with a win and with a loss.";

    // SALAAM's record picking winners: this week, and the season through it.
    function tally(weeks) {
      var w = 0, l = 0;
      weeks.forEach(function (x) { x.games.forEach(function (g) { var c = wmCorrect(g); if (c === true) w++; else if (c === false) l++; }); });
      return [w, l];
    }
    var thisWk = tally([wk]);
    // Regular season (championship week and bowls included) and CFP split
    // once the view reaches the CFP.
    var season = tally(d.weeks.filter(function (w) { return w.week <= week && w.week <= WM_BOWLS; }));
    var cfp = tally(d.weeks.filter(function (w) { return w.week <= week && w.week > WM_BOWLS; }));
    var stamp = '<span class="wc-md-label">SALAAM pick record</span>';
    // Broadest first: season (or regular season), CFP, then this week.
    if (season[0] + season[1]) stamp += '<span class="wc-result">' + d.season + (ps ? " regular season" : " season") + " <b>" + season[0] + "-" + season[1] + "</b></span>";
    if (ps && cfp[0] + cfp[1]) stamp += '<span class="wc-result">' + d.season + " CFP <b>" + cfp[0] + "-" + cfp[1] + "</b></span>";
    if (thisWk[0] + thisWk[1]) stamp += '<span class="wc-result">' + wk.label + " <b>" + thisWk[0] + "-" + thisWk[1] + "</b></span>";
    wmStamp.innerHTML = stamp;

    // Bowls have no Juice: rank them by Quality.
    var score = function (g) { return bowls ? g.quality || 0 : g.juice || 0; };
    var byJuice = function (a, b) { return score(b) - score(a); };
    var games = wk.games.slice().sort(byJuice);

    // Markers: the game of the week (top Juice) and upset-watch picks
    // (SALAAM favors the team with the worse record). Set before any
    // re-sort so both sorts mark the same games.
    var gotw = games[0];
    if (state.wmSort === "kickoff") {
      // Earliest first; same kickoff (or same date when no time) by Juice.
      games.sort(function (a, b) {
        var ka = a.kickoff || (a.date ? a.date + "T" : ""), kb = b.kickoff || (b.date ? b.date + "T" : "");
        return ka < kb ? -1 : ka > kb ? 1 : byJuice(a, b);
      });
    }
    function isUpset(g) {
      if (bowls || ps) return false;
      var pk = wmPick(g);
      return wmPctOf(pk.home ? g.home_record : g.away_record) < wmPctOf(pk.home ? g.away_record : g.home_record);
    }
    var nUpset = games.filter(isUpset).length;
    wmStamp.innerHTML += '<span class="wm-legend">&#11088; Game of the week</span>' +
      (nUpset ? '<span class="wm-legend" title="SALAAM favors the team with the worse record">&#9889; Upset watch</span>' : "");

    var dash = '<span class="wm-dim">-</span>';
    var rows = games.map(function (g) {
      var pk = wmPick(g);
      var mark = (g === gotw ? "&#11088;" : "") + (isUpset(g) ? "&#9889;" : "");
      return '<tr' + (g === gotw ? ' class="wm-gotw"' : "") + ">" +
        '<td class="wm-mark">' + mark + "</td>" +
        '<td class="wm-matchup"><div><span class="wm-at"></span><span class="wm-rank">' + (g.away_rank || "") + "</span>" + wmTeamLink(g.away, d.season) + ' <span class="wm-dim">' + g.away_record + "</span></div>" +
        '<div><span class="wm-at">' + (g.neutral ? "vs." : "@") + '</span><span class="wm-rank">' + (g.home_rank || "") + "</span>" + wmTeamLink(g.home, d.season) + ' <span class="wm-dim">' + g.home_record + "</span></div>" +
          (wmKickoff(g) ? '<div class="wm-kick sub-line-italic">' + wmKickoff(g) + "</div>" : "") + "</td>" +
        '<td class="col-od col-hide-mobile">' + g.quality + "</td>" +
        '<td class="col-od col-hide-mobile">' + (g.stakes_score != null ? g.stakes_score : dash) + "</td>" +
        '<td class="col-od wm-juice">' + (g.juice != null ? g.juice : dash) + "</td>" +
        '<td class="col-od"><div class="od-val">' + pk.school + '</div><div class="od-rank">' + wmPct(pk.p) + "</div></td>" +
        '<td class="col-hide-mobile">' + wmLine(g) + "</td>" +
        '<td class="col-od col-hide-mobile">' + (g.total != null ? g.total.toFixed(1) : "-") + "</td>" +
        (ps || bowls ? "" : "<td>" + wmStakesLines(g, "cfp", ps) + "</td>") +
        (bowls ? "" : '<td class="' + (ps ? "" : "col-hide-mobile") + '">' + wmStakesLines(g, "title", ps) + "</td>") +
        '<td class="wm-result">' + wmResult(g) + "</td>" +
        "</tr>";
    }).join("");
    wmWrap.innerHTML =
      '<table class="sport-table wm-table"><thead><tr>' +
      '<th class="wm-mark"></th>' + "<th>Matchup</th>" +
      '<th class="col-od col-hide-mobile" title="' + WM_QUALITY_TITLE + '">Quality</th>' +
      '<th class="col-od col-hide-mobile" title="' + WM_STAKES_TITLE + '">Stakes</th>' +
      '<th class="col-od" title="' + WM_JUICE_TITLE + '">Juice</th>' +
      "<th class=\"col-od\">SALAAM pick</th><th class=\"col-hide-mobile\">SALAAM Line</th><th class=\"col-od col-hide-mobile\">SALAAM O/U</th>" +
      (ps || bowls ? "" : '<th title="CFP odds with a win / with a loss">CFP Odds (W/L)</th>') +
      (bowls ? "" : '<th class="' + (ps ? "" : "col-hide-mobile") + '" title="Title odds with a win / with a loss">Title Odds (W/L)</th>') +
      "<th>Result</th></tr></thead><tbody>" + rows + "</tbody></table>";
    attachLinks(wmWrap);
  }


  // ═══════════════════════════════ Rivalries ══════════════════════════════
  // Every pair of franchises that has met (rivalries/index.json), sortable by
  // any column, plus one page per pair (rivalries/pairs/<A>__<B>.json): the
  // series, each team's side of it, and every meeting with the Weekly
  // Matchups numbers going in. Teams are SALAAM's franchises: a rename stays
  // one team, a relocation starts a new one.

  var rvNav = document.getElementById("ncaafbRvNav");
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
  var RV_ZEIT_TITLE = "Recent meetings, postseason games, conference championships, CFP semifinals and national championships, Juice";
  var RV_LEG_TITLE = "All-time meetings, postseason games, conference championships, CFP semifinals and national championships, matchup quality";
  var RV_ADJ_TITLE = function (m) { return "Average " + m + " of their meetings, recent seasons weighted more"; };
  var RV_HIGH_TITLE = function () { return "Meetings at 80 or more, last 30 seasons"; };
  function rvNum(v) { return v == null ? '<span class="wm-dim">-</span>' : Math.round(v); }

  function rvName(team) { return state.rvCurrent[team] || team; }
  // Teams are schools: the school is the short name (full name = with mascot).
  function rvNick(team) { return team; }
  function rvSch(name) { return name; }
  // "Packers 22-17" from the leader's side; "Tied 18-18" when even.
  function rvLead(p, aw, bw, t) {
    var tie = t ? "-" + t : "";
    if (aw === bw) return "Tied " + aw + "-" + bw + tie;
    return aw > bw ? rvNick(p.a) + " " + aw + "-" + bw + tie : rvNick(p.b) + " " + bw + "-" + aw + tie;
  }
  function rvRec(rec) {
    var m = rec.match(/^(\d+)-(\d+)(?:-(\d+))?$/);
    return [+m[1], +m[2], +(m[3] || 0)];
  }
  function rvTeamLink(team) {
    var slug = state.nameToSlug[team];
    var nm = '<span class="rv-full">' + rvName(team) + '</span><span class="rv-nick">' + rvNick(team) + "</span>";
    return slug ? '<span class="team-link linked" data-team-slug="' + slug + '" title="' + rvName(team) + '">' + nm + "</span>" : nm;
  }
  // Two lines: the leader (or "Tied"), then the record from their side.
  function rvLead2(p, aw, bw, t) {
    var tie = t ? "-" + t : "";
    if (aw === bw) return '<div class="od-val">Tied</div><div class="od-rank">' + aw + "-" + bw + tie + "</div>";
    var lead = aw > bw;
    return '<div class="od-val">' + rvNick(lead ? p.a : p.b) + '</div><div class="od-rank">' + (lead ? aw + "-" + bw : bw + "-" + aw) + tie + "</div>";
  }
  var RV_PS_SHORT = { 100: "Conference Championship", 101: "Bowl", 102: "CFP Quarterfinal", 103: "CFP Semifinal", 104: "National Championship" };   // one game, so singular
  // Week 101 holds the bowls and the CFP first round: name the bowl when the
  // meeting carries one.
  function rvWeekShort(w, m) {
    if (w === 101 && m && m.note) return /cfp|playoff/i.test(m.note) ? "CFP First Round" : m.note.replace(/\bCfp\b/g, "CFP");
    return RV_PS_SHORT[w] || "Week " + w;
  }
  function rvCount(n, recStr, p) {
    if (!n) return '<span class="wm-dim">-</span>';
    var r = rvRec(recStr);
    return '<div class="od-val">' + n + '</div><div class="od-rank">' + rvLead(p, r[0], r[1], r[2]) + "</div>";
  }
  function rvLast(p) {
    var x = p.last_meeting;
    var hw = x.home_pts > x.away_pts, tie = x.home_pts === x.away_pts;
    var w = tie ? null : (hw ? x.home : x.away);
    var sc = Math.max(x.home_pts, x.away_pts) + "-" + Math.min(x.home_pts, x.away_pts);
    return '<div class="od-val">' + (w ? rvNick(w) + " " + sc : "Tie " + sc) + '</div><div class="od-rank">' +
      x.season + " " + rvWeekShort(x.week, x) + "</div>";
  }
  function rvStreak(p) {
    if (!p.streak.n) return '<span class="wm-dim">-</span>';
    return '<div class="od-val">' + rvNick(p.streak.team) + '</div><div class="od-rank">W' + p.streak.n + "</div>";
  }

  // One column list drives the rankings table and the pair page's summary row.
  var RV_COLS = [
    { key: "legacy", label: "Legacy", cls: "col-od col-hide-zl", title: RV_LEG_TITLE, val: function (p) { return p.legacy; }, html: function (p) { return rvNum(p.legacy); } },
    { key: "zeit", label: "Zeitgeist", cls: "col-od col-hide-zl", title: RV_ZEIT_TITLE, val: function (p) { return p.zeitgeist; }, html: function (p) { return rvNum(p.zeitgeist); } },
    { key: "score", label: "Rivalry Score", cls: "col-od", title: RV_SCORE_TITLE, val: function (p) { return p.score; }, html: function (p) { return rvNum(p.score); } },
    { key: "games", label: "Games", cls: "col-od rv-hide-720", val: function (p) { return p.games; }, html: function (p) { return p.games + '<div class="od-rank">' + p.first + "-" + p.last + "</div>"; } },
    { key: "series", label: "Series", cls: "col-od rv-series", title: "Series leader and record", val: function (p) { return p.balance; }, html: function (p) { return rvLead2(p, p.a_w, p.b_w, p.ties); } },
    { key: "ps", label: "Postseason", cls: "col-od", val: function (p) { return p.ps_games; }, html: function (p) { return rvCount(p.ps_games, p.ps_record, p); } },
    { key: "sb", label: "Title Games", title: "National championship games", cls: "col-od rv-hide-720", val: function (p) { return p.sb_games; }, html: function (p) { return rvCount(p.sb_games, p.sb_record, p); } },
    { key: "quality", label: "Quality", cls: "col-od col-hide-narrow", title: RV_ADJ_TITLE("Quality"), val: function (p) { return p.quality_adj; }, html: function (p) { return rvNum(p.quality_adj); } },
    { key: "stakes", label: "Stakes", cls: "col-od col-hide-narrow", title: RV_ADJ_TITLE("Stakes"), val: function (p) { return p.stakes_adj; }, html: function (p) { return rvNum(p.stakes_adj); } },
    { key: "juice", label: "Juice", cls: "col-od col-hide-narrow", title: RV_ADJ_TITLE("Juice"), val: function (p) { return p.juice_adj; }, html: function (p) { return rvNum(p.juice_adj); } },
    { key: "qhigh", label: "Quality 80+", cls: "col-od col-hide-wide", title: RV_HIGH_TITLE("Quality"), val: function (p) { return p.quality_high; }, html: function (p) { return p.quality_high; } },
    { key: "shigh", label: "Stakes 80+", cls: "col-od col-hide-wide", title: RV_HIGH_TITLE("Stakes"), val: function (p) { return p.stakes_high; }, html: function (p) { return p.stakes_high; } },
    { key: "jhigh", label: "Juice 80+", cls: "col-od col-hide-wide", title: RV_HIGH_TITLE("Juice"), val: function (p) { return p.juice_high; }, html: function (p) { return p.juice_high; } },
    { key: "close", label: "One-Score", cls: "col-od col-hide-wide", title: "Meetings decided by 8 points or fewer", val: function (p) { return p.one_score; }, html: function (p) { return Math.round(p.one_score * 100) + "%"; } },
    { key: "streak", label: "Streak", cls: "col-od col-hide-tablet", val: function (p) { return p.streak.n; }, html: rvStreak },
    { key: "last", label: "Last Meeting", cls: "col-od col-hide-tablet", val: function (p) { return p.last_meeting.season * 1000 + p.last_meeting.week; }, html: rvLast },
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

  // A season's table: the current one comes with index.json (through the
  // latest games); completed seasons load from seasons/<year>.json.
  var rvSeasonSelect = document.getElementById("rvSeasonSelect");
  state.rvSeasonDocs = {};
  function rvUseSeason(doc) {
    state.rvSeason = doc.season;
    state.rvRows = doc.pairs;
    state.rvCurrent = {};
    state.rvBySlug = {};
    doc.pairs.forEach(function (p) {
      state.rvCurrent[p.a] = p.current_names[0];
      state.rvCurrent[p.b] = p.current_names[1];
      state.rvBySlug[p.slug] = p;
    });
  }
  function rvLoadSeason(season) {
    var have = state.rvSeasonDocs[season];
    var p = have ? Promise.resolve(have) : fetch(BASE + "/rivalries/seasons/" + season + ".json").then(function (r) { return r.json(); });
    return p.then(function (doc) {
      state.rvSeasonDocs[season] = doc;
      rvUseSeason(doc);
      rvSeasonSelect.value = String(season);
    });
  }

  function loadRivalries() {
    return Promise.all([
      fetch(BASE + "/rivalries/index.json").then(function (r) { return r.json(); }),
      fetch(BASE + "/rivalries/scores.json").then(function (r) { return r.json(); }).catch(function () { return {}; }),
    ])
      .then(function (res) {
        var idx = res[0];
        state.rvIndex = idx;
        state.rvScores = res[1];
        state.rvIndexBySlug = {};
        idx.pairs.forEach(function (p) { state.rvIndexBySlug[p.slug] = p; });
        state.rvSeasonDocs[idx.season] = idx;
        rvUseSeason(idx);
        rvSeasonSelect.innerHTML = idx.seasons.map(function (y) { return '<option value="' + y + '">' + y + "</option>"; }).join("");
        rvSeasonSelect.value = String(idx.season);
        rvSeasonSelect.onchange = function () { rvLoadSeason(Number(rvSeasonSelect.value)).then(function () { renderRivalries(); writeUrl(); }); };
        rvNav.hidden = false;
        if (tsTeamSelect.value) renderTopRivals(tsTeamSelect.value, state.tsView === "single" ? tsSeasonSelect.value : "all");
        var opts = '<option value="">- Any team -</option>' + state.teamsIndex.map(function (t) {
          return '<option value="' + t.slug + '">' + (t.name || t.team) + "</option>";
        }).join("");
        rvTeamSelect.innerHTML = opts;
        rvOppSelect.innerHTML = opts.replace("- Any team -", "- Any opponent -");
        rvTeamSelect.onchange = rvOppSelect.onchange = function () { renderRivalries(); writeUrl(); };
        renderRivalries();
      })
      .catch(function () {});
  }

  // TeamColors glues its dot to the first name in the link (the full one,
  // hidden on phones), so the phone nickname gets its own copy.
  function rvLinks(root) {
    attachLinks(root);
    root.querySelectorAll(".team-link .rv-nick").forEach(function (n) {
      var d = n.parentNode.querySelector(".tc-dot");
      if (d && !n.querySelector(".tc-dot")) n.insertAdjacentHTML("afterbegin", '<span class="tc-glue">' + d.outerHTML + "</span>");
    });
  }

  function rvSlugName(slug) {
    var t = state.teamsIndex.filter(function (x) { return x.slug === slug; })[0];
    return t ? (t.name || t.team) : null;   // GRIFFEY's index calls it "team"
  }

  // A team picked in one dropdown is greyed out in the other; the clear
  // button shows once anything is picked.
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
    var ta = rvSlugName(rvTeamSelect.value), tb = rvSlugName(rvOppSelect.value);
    if (ta && tb && ta !== tb) return renderRivalryPair(ta, tb);
    rvTitle.hidden = true; rvStamp.innerHTML = ""; rvSplitWrap.innerHTML = ""; rvMeetWrap.innerHTML = ""; rvChartBox.hidden = true;
    var only = ta || tb;
    var pairs = state.rvRows.filter(function (p) { return !only || p.a === only || p.b === only; });
    var col = RV_COLS.filter(function (c) { return c.key === state.rvSort; })[0];
    pairs = pairs.slice().sort(function (x, y) {
      var a = col.val(x), b = col.val(y);
      if (a == null || b == null) { if (a != null) return -1; if (b != null) return 1; }   // no score (inactive): last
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
    rvWrap.innerHTML = '<table class="sport-table rv-table rv-long rv-long-full"><thead><tr><th class="col-num">Rank</th><th>Rivalry</th>' +
      rvHead(RV_COLS, state.rvSort, state.rvAsc, "data-rvsort") + "</tr></thead><tbody>" + rows + "</tbody></table>";
    rvLinks(rvWrap);
    rvWrap.querySelectorAll(".rv-row").forEach(function (tr) {
      tr.addEventListener("click", function () {
        var p = state.rvBySlug[tr.dataset.rvSlug];
        rvTeamSelect.value = state.nameToSlug[p.a];
        rvOppSelect.value = state.nameToSlug[p.b];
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

  function renderRivalryPair(ta, tb) {
    var ab = [ta, tb].sort();
    var slug = state.nameToSlug[ab[0]] + "__" + state.nameToSlug[ab[1]];
    var p = state.rvBySlug[slug] || state.rvIndexBySlug[slug];   // a pair yet to meet in the chosen season uses today's row
    rvTitle.hidden = false;
    rvTitle.textContent = rvName(ta) + " vs. " + rvName(tb);
    if (!p) {
      // Not in this season's table (unranked, or never met): the pair file
      // has every meeting if they've played; no file means they haven't.
      rvNote.textContent = "";
      rvWrap.innerHTML = ""; rvStamp.innerHTML = ""; rvSplitWrap.innerHTML = ""; rvChartBox.hidden = true;
      rvMeetWrap.innerHTML = '<p class="sport-loading">Loading meetings...</p>';
      var cached = state.rvPairs[slug];
      return (cached ? Promise.resolve(cached) : fetch(BASE + "/rivalries/pairs/" + slug + ".json").then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }))
        .then(function (d) {
          state.rvPairs[slug] = d;
          if (rvOppSelect.value && rvTeamSelect.value && (rvSlugName(rvTeamSelect.value) === ta)) renderRivalryDetail(d, ta, tb);
        })
        .catch(function () { rvMeetWrap.innerHTML = '<p class="sport-loading">These two have not met since 1982</p>'; });
    }
    rvNote.textContent = "";
    rvWrap.innerHTML = '<table class="sport-table rv-table rv-long rv-long-full"><thead><tr><th class="col-num">Rank</th>' +
      rvHead(RV_COLS, null, false, "data-rvnosort") + "</tr></thead><tbody><tr>" +
      '<td class="col-rank">' + (p.rank ? fmtRankMove(p.rank, p.prev_rank) : "-") + "</td>" + rvCells(p, null) + "</tr></tbody></table>";
    rvWrap.querySelectorAll(".th-sort").forEach(function (b) { b.disabled = true; });
    var have = state.rvPairs[slug];
    var load = have ? Promise.resolve(have) : fetch(BASE + "/rivalries/pairs/" + slug + ".json").then(function (r) { return r.json(); });
    rvMeetWrap.innerHTML = '<p class="sport-loading">Loading meetings...</p>';
    return load.then(function (d) {
      state.rvPairs[slug] = d;
      if (rvOppSelect.value && rvTeamSelect.value && (rvSlugName(rvTeamSelect.value) === ta)) renderRivalryDetail(d, ta, tb);
    });
  }

  // Each team's side: wins by venue, postseason and title-game wins, scoring.
  function rvSplit(d, team) {
    var o = { w: 0, l: 0, t: 0, hw: 0, hl: 0, ht: 0, aw: 0, al: 0, at: 0, nw: 0, nl: 0, nt: 0, pw: 0, pl: 0, sw: 0, sl: 0, pf: 0, pa: 0, best: null };
    d.meetings.forEach(function (m) {
      var home = m.home === team;
      var us = home ? m.home_pts : m.away_pts, them = home ? m.away_pts : m.home_pts;
      var r = us > them ? "w" : us < them ? "l" : "t";
      o[r]++;
      var v = m.neutral ? "n" : home ? "h" : "a";
      o[v + r]++;
      if (m.week >= 100 && r !== "t") o["p" + r]++;
      if (m.week === 104 && r !== "t") o["s" + r]++;
      o.pf += us; o.pa += them;
      if (r === "w" && (!o.best || us - them > o.best.margin)) o.best = { margin: us - them, m: m, us: us, them: them };
    });
    return o;
  }

  function rvGameObj(m) {
    // Shape a meeting like a Weekly Matchups game so its cell renderers apply.
    return {
      home: m.home, away: m.away, home_school: m.home, away_school: m.away, neutral: m.neutral, kickoff: m.kickoff, date: m.kickoff ? null : m.date,
      home_rank: m.home_rank, away_rank: m.away_rank,
      home_record: m.home_record || "", away_record: m.away_record || "",
      p_home: m.p_home, result: { home: m.home_pts, away: m.away_pts },
      stakes: m.odds || null, quality: m.quality, stakes_score: m.stakes, juice: m.juice,
    };
  }

  var RV_MEET_COLS = [
    { key: "date", label: "Season", cls: "col-hide-mobile rv-hide-720", val: function (m) { return m.season * 1000 + m.week; } },
    { key: "quality", label: "Quality", cls: "col-od col-hide-mobile rv-hide-m8", title: WM_QUALITY_TITLE, val: function (m) { return m.quality; } },
    { key: "stakes", label: "Stakes", cls: "col-od col-hide-mobile rv-hide-m8", title: WM_STAKES_TITLE, val: function (m) { return m.stakes; } },
    { key: "juice", label: "Juice", cls: "col-od", title: WM_JUICE_TITLE, val: function (m) { return m.juice; } },
  ];

  // ── Rating timeline: both teams' SALAAM rating from the first meeting on.
  // Each team keeps one of its two colors for the whole chart, whichever pair
  // of colors differs most (current colors, light theme), so no two rivals
  // share a look. Meetings sit on the winner's line: playoff games larger,
  // national championships a star. A season a team didn't exist breaks its line.
  var rvChartBox = document.getElementById("rvChartBox");
  var rvChart = document.getElementById("rvChart");
  var rvChartKey = document.getElementById("rvChartKey");
  var rvChartView = document.getElementById("rvChartView");
  rvChartView.addEventListener("change", function () { renderRivalryChart(); writeUrl(); });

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
    return fetch(BASE + "/teams/" + slug + ".json").then(function (r) { return r.json(); })
      .then(function (data) { state.teamCache[slug] = data; return data; });
  }
  // x = season + position in it (weeks 1-16, then the postseason).
  function rvX(season, week) { return season + (week < 100 ? Math.min(week, 16) : 16 + (week - 99)) / 22; }

  // A season's hover: the series, then each game by part (four or fewer
  // games), or each part summed (more, for sports that meet often).
  function rvSeasonHover(season, gs, teams, wins) {
    var wa = wins[teams[0]] || 0, wb = wins[teams[1]] || 0, t = gs.length - wa - wb;
    function rec(a, b, tie) { return a + "-" + b + (tie ? "-" + tie : ""); }
    var head = wa === wb ? "Split " + rec(wa, wb, t) : (wa > wb ? rvNick(teams[0]) + " " + rec(wa, wb, t) : rvNick(teams[1]) + " " + rec(wb, wa, t));
    var lines = [season + " \u00b7 " + head];
    if (gs.length <= 4) {
      gs.forEach(function (m) {
        var sc = Math.max(m.home_pts, m.away_pts) + "-" + Math.min(m.home_pts, m.away_pts);
        var w = m.home_pts === m.away_pts ? null : (m.home_pts > m.away_pts ? m.home : m.away);
        lines.push(rvWeekShort(m.week, m) + ": " + (w ? rvNick(w) + " " + sc : "Tie " + sc));
      });
    } else {
      var parts = {}, keys = [];
      gs.forEach(function (m) {
        var k = m.week >= 100 ? rvWeekShort(m.week, m) : "Regular season";
        if (!parts[k]) { parts[k] = {}; keys.push(k); }
        var w = m.home_pts === m.away_pts ? "tie" : (m.home_pts > m.away_pts ? m.home : m.away);
        parts[k][w] = (parts[k][w] || 0) + 1;
      });
      keys.forEach(function (k) {
        var a = parts[k][teams[0]] || 0, b = parts[k][teams[1]] || 0, tie = parts[k].tie || 0;
        var lead = a === b ? "Split " + rec(a, b, tie) : (a > b ? rvNick(teams[0]) + (k === "Regular season" ? " " : " won ") + rec(a, b, tie) : rvNick(teams[1]) + (k === "Regular season" ? " " : " won ") + rec(b, a, tie));
        lines.push(k + ": " + lead);
      });
    }
    return lines.join("\n");
  }

  function renderRivalryChart() {
    var cp = state.rvChartPair;
    if (!cp) return;
    var d = cp.d, teams = [d.a, d.b], first = d.first;
    Promise.all(teams.map(function (t) { return rvLoadTeam(state.nameToSlug[t]); })).then(function (files) {
      if (state.rvChartPair !== cp) return;
      renderRivalryMeetings(d);   // season rows can now show each team's record
      var weekly = rvChartView.value === "all";
      var P = files.map(function (tf) {
        var pts = [];
        Object.keys(tf.seasons).map(Number).filter(function (s) { return s >= first; }).sort(function (a, b) { return a - b; }).forEach(function (s) {
          var snaps = tf.seasons[s].filter(function (r) { return r.rating != null; });
          if (!snaps.length) return;
          if (weekly) snaps.forEach(function (r) { pts.push([rvX(s, r.week), r.rating, s]); });
          else pts.push([s + 0.96, snaps[snaps.length - 1].rating, s]);
        });
        return pts;
      });
      if (!P[0].length && !P[1].length) { rvChartBox.hidden = true; return; }
      rvChartBox.hidden = false;

      // Colors: per season era (team-colors.js), one role per team for the whole chart.
      var TC = window.TeamColors;
      // A season with no color era (a school's early seasons) borrows the nearest one.
      function cols(t, s) {
        if (!TC) return null;
        for (var k = 0; k <= 10; k++) {
          var c = TC.line("CFB", t, s + k) || TC.line("CFB", t, s - k);
          if (c) return c;
        }
        return TC.line("CFB", t, null);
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
      // Each team keeps its current color for the whole chart (matching the
      // legend and the team dots): era colors changed a line's color midway in
      // half the pairs and clashed with the opponent in some seasons.
      function paint(i) {
        var c = cur[i];
        return c ? 'style="--tcl:' + c.light[roles[i]] + ";--tcd:" + c.dark[roles[i]] + '"' : 'style="--tcl:' + FALLBACK[i] + ";--tcd:" + FALLBACK[i] + '"';
      }

      var W = Math.max(280, rvChart.parentElement.clientWidth - 32), H = 200, CTOP = 10, CBOT = 172, L = 10, R = 10;
      rvChart.setAttribute("viewBox", "0 0 " + W + " " + H);
      var x0 = first, x1 = Math.max.apply(null, P[0].concat(P[1]).map(function (p) { return Math.ceil(p[0]); }));
      var peak = 0;
      P.forEach(function (pts) { pts.forEach(function (p) { peak = Math.max(peak, Math.abs(p[1])); }); });
      // Same range as the Team Summary chart: +/-20 at least, out to the
      // peak rating (+12% room), capped at +/-48; guides at +/-20.
      var RV_D_DEFAULT = 20, RV_D_CAP = 48;
      var MAX = Math.min(RV_D_CAP, Math.max(RV_D_DEFAULT, peak * 1.12));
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
        if (tx - lastX < 24 || tx > W - R) continue;
        lastX = tx;
        ticks.push('<line x1="' + tx.toFixed(1) + '" y1="' + (CBOT + 2) + '" x2="' + tx.toFixed(1) + '" y2="' + (CBOT + 6) + '" stroke="var(--muted)" stroke-width="1"/>' +
          '<text x="' + tx.toFixed(1) + '" y="' + (CBOT + 16) + '" font-size="9" fill="var(--muted)" text-anchor="middle">' + y + "</text>");
      }

      // Lines: one run per season (colors change by era); the next season joins
      // on, a skipped season breaks the line.
      var lines = [];
      P.forEach(function (pts, i) {
        var run = null;
        function flush() {
          if (run && run.pts.length > 1) lines.push('<polyline class="rv-ln" ' + paint(i, run.season) + ' points="' +
            run.pts.map(function (p) { return px(p[0]).toFixed(1) + "," + py(p[1]).toFixed(1); }).join(" ") + '" fill="none" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>');
        }
        pts.forEach(function (p) {
          if (!run || run.season !== p[2]) {
            var join = run && p[2] === run.season + 1 ? run.pts[run.pts.length - 1] : null;
            flush();
            run = { season: p[2], pts: join ? [join] : [] };
          }
          run.pts.push(p);
        });
        flush();
        // A single-point season (end-of-playoffs view after a gap) still shows.
      });

      function yAt(pts, x) {
        for (var k = 1; k < pts.length; k++) {
          if (pts[k][0] >= x) {
            var a = pts[k - 1], b = pts[k];
            if (b[2] - a[2] > 1) return b[1];
            var t = (x - a[0]) / ((b[0] - a[0]) || 1);
            return a[1] + Math.max(0, Math.min(1, t)) * (b[1] - a[1]);
          }
        }
        return pts.length ? pts[pts.length - 1][1] : 0;
      }
      // One season at a time: a dot on the line of each team that won a game
      // that season (a playoff win shows as a larger ring, a national title as
      // a star), joined by a dotted line when both teams won one. Every
      // marker's hover gives the whole season.
      var dots = [], bySeason = {}, order = [];
      d.meetings.forEach(function (m) {
        if (!bySeason[m.season]) { bySeason[m.season] = []; order.push(m.season); }
        bySeason[m.season].push(m);
      });
      order.forEach(function (season) {
        // Regular-season series: its winner gets a dot; a tie puts a dot on
        // both lines, joined. A playoff winner gets the ring (a star for the
        // national title), replacing its dot, so a split between the regular-season
        // winner and the playoff winner shows as a dot and a ring, unjoined.
        var gs = bySeason[season], best = {}, wins = {}, rs = {};
        gs.forEach(function (m) {
          if (m.home_pts === m.away_pts) return;
          var w = m.home_pts > m.away_pts ? m.home : m.away;
          wins[w] = (wins[w] || 0) + 1;
          if (m.week < 100) rs[w] = (rs[w] || 0) + 1;
        });
        var ra = rs[teams[0]] || 0, rb = rs[teams[1]] || 0, rsTie = ra === rb && ra > 0;
        if (ra > rb) best[teams[0]] = 0; else if (rb > ra) best[teams[1]] = 0; else if (rsTie) { best[teams[0]] = 0; best[teams[1]] = 0; }
        gs.forEach(function (m) {
          if (m.week < 100 || m.home_pts === m.away_pts) return;
          var w = m.home_pts > m.away_pts ? m.home : m.away;
          best[w] = Math.max(best[w] == null ? -1 : best[w], m.week === 104 ? 2 : 1);
        });
        var x = weekly ? rvX(season, gs[gs.length - 1].week) : season + 0.96, cx = px(x);
        var t = "<title>" + rvSeasonHover(season, gs, teams, wins) + "</title>";
        var who = [0, 1].filter(function (i) { return teams[i] in best; });
        if (!who.length) {   // only ties that season
          dots.push('<circle class="rv-dot" style="--tcl:var(--muted);--tcd:var(--muted)" cx="' + cx.toFixed(1) + '" cy="' + zeroY.toFixed(1) + '" r="3.2" stroke="var(--bg)" stroke-width="1">' + t + "</circle>");
          return;
        }
        var ys = who.map(function (i) { return py(yAt(P[i], x)); });
        if (who.length === 2 && rsTie) dots.push('<line x1="' + cx.toFixed(1) + '" x2="' + cx.toFixed(1) + '" y1="' + ys[0].toFixed(1) + '" y2="' + ys[1].toFixed(1) + '" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="2,2.5"/>');
        who.forEach(function (i, k) {
          var cy = ys[k], fill = paint(i, season), top = best[teams[i]];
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

      rvChart.innerHTML = ctxLine(RV_D_DEFAULT) + ctxLine(-RV_D_DEFAULT) +
        '<line x1="' + L + '" y1="' + zeroY.toFixed(1) + '" x2="' + (W - R) + '" y2="' + zeroY.toFixed(1) + '" stroke="var(--muted)" stroke-width="1" stroke-dasharray="4,3"/>' +
        '<line x1="' + L + '" y1="' + (CBOT + 2) + '" x2="' + (W - R) + '" y2="' + (CBOT + 2) + '" stroke="var(--muted)" stroke-width="1"/>' +
        ticks.join("") + lines.join("") + dots.join("");

      var last = function (i) { return P[i].length ? P[i][P[i].length - 1][2] : first; };
      rvChartKey.innerHTML = teams.map(function (t, i) {
        return '<span><svg width="22" height="10" aria-hidden="true"><line class="rv-ln" ' + paint(i, last(i)) + ' x1="1" y1="5" x2="21" y2="5" stroke-width="2.6" stroke-linecap="round"/></svg>' + rvNick(t) + "</span>";
      }).join("") +
        '<span><svg width="10" height="10" aria-hidden="true"><circle cx="5" cy="5" r="3.2" fill="var(--muted)"/></svg>Regular season win</span>' +
        '<span><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="5.5" fill="var(--muted)" stroke="var(--fg)" stroke-width="1.4"/></svg>Postseason win</span>' +
        '<span><svg width="18" height="18" aria-hidden="true"><polygon points="9,1 10.9,6.4 16.6,6.5 12,10 13.7,15.5 9,12.2 4.3,15.5 6,10 1.4,6.5 7.1,6.4" fill="var(--muted)" stroke="var(--fg)" stroke-width="1"/></svg>National title win</span>' +
        '<span><svg width="10" height="16" aria-hidden="true"><line x1="5" y1="2" x2="5" y2="14" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="2,2.5"/></svg>Regular season tie</span>';
    }).catch(function () { rvChartBox.hidden = true; });
  }

  function renderRivalryDetail(d, ta, tb) {
    var stamp = "";
    if (d.upcoming) {
      var u = d.upcoming, g = rvGameObj(Object.assign({}, u, { home_pts: null, away_pts: null }));
      var pk = wmPick(g);
      stamp += '<span class="wc-md-label">Next meeting</span><span class="wc-result">' + u.season + " " + rvWeekShort(u.week, u) +
        (wmKickoff(u) ? " &middot; " + wmKickoff(u) : "") + " &middot; SALAAM pick <b>" + rvSch(pk.school) + " " + wmPct(pk.p) + "</b></span>";
    }
    rvStamp.innerHTML = stamp;

    var sides = [ta, tb].map(function (t) { return { team: t, s: rvSplit(d, t) }; });
    function rec(w, l, t) { return w + "-" + l + (t ? "-" + t : ""); }
    rvSplitWrap.innerHTML = '<table class="sport-table rv-split-table"><thead><tr><th>Team</th><th>W-L</th>' +
      '<th class="col-hide-mobile">Home</th><th class="col-hide-mobile">Away</th><th class="col-hide-mobile rv-hide-t">Neutral</th>' +
      "<th>Postseason</th><th class=\"col-hide-mobile\" title=\"National championship games\">Title Games</th>" +
      '<th class="col-od col-hide-mobile rv-hide-t" title="Points per meeting">PPG</th><th class="col-hide-mobile rv-hide-m8">Biggest Win</th></tr></thead><tbody>' +
      sides.map(function (x) {
        var s = x.s, n = s.w + s.l + s.t, b = s.best;
        var big = b ? b.us + "-" + b.them + '<div class="sub-line-italic">' + b.m.season + " " + rvWeekShort(b.m.week, b.m) + "</div>" : "-";
        return '<tr><td class="team-cell">' + rvTeamLink(x.team) + "</td>" +
          "<td>" + fmtRecord(rec(s.w, s.l, s.t)) + "</td>" +
          '<td class="col-hide-mobile">' + rec(s.hw, s.hl, s.ht) + '</td><td class="col-hide-mobile">' + rec(s.aw, s.al, s.at) + "</td>" +
          '<td class="col-hide-mobile rv-hide-t">' + (s.nw + s.nl + s.nt ? rec(s.nw, s.nl, s.nt) : "-") + "</td>" +
          "<td>" + (s.pw + s.pl ? rec(s.pw, s.pl) : "-") + '</td><td class="col-hide-mobile">' + (s.sw + s.sl ? rec(s.sw, s.sl) : "-") + "</td>" +
          '<td class="col-od col-hide-mobile rv-hide-t">' + (n ? (s.pf / n).toFixed(1) : "-") + '</td><td class="col-hide-mobile rv-hide-m8">' + big + "</td></tr>";
      }).join("") + "</tbody></table>";
    renderRivalryMeetings(d);
    rvLinks(rvSplitWrap);
    state.rvChartPair = { d: d, ta: ta, tb: tb };
    renderRivalryChart();
  }

  // Both teams are in the page title, so meeting rows use nicknames (the era's
  // name: Redskins, Oilers) and a short result: winner, score, pick mark.
  function rvNickLink(name, season) {
    var slug = state.nameToSlug[name];
    return slug ? '<span class="team-link linked" data-team-slug="' + slug + '" data-season="' + season + '" title="' + name + '">' + rvSch(name) + "</span>" : rvSch(name);
  }
  // Phones fold the score into the matchup cell (Result column hidden there).
  function rvMScore(g, side) {
    var us = g.result[side], them = g.result[side === "home" ? "away" : "home"];
    return ' <span class="rv-mscore' + (us > them ? " rv-win" : "") + '">' + us + "</span>";
  }
  function rvResult(g) {
    var h = g.result.home, a = g.result.away;
    var ok = g.p_home == null ? null : wmCorrect(g);   // before 2014: no pick
    var mark = ok == null ? "" : (ok ? ' <span class="wc-w">&#10003;</span>' : ' <span class="wc-l">&#10007;</span>');
    if (h === a) return '<span class="wc-t">T</span> ' + h + "-" + a + mark;
    return rvSch(h > a ? g.home : g.away) + " " + Math.max(h, a) + "-" + Math.min(h, a) + mark;
  }

  // NFL pairs meet 1-3 times a season, so seasons start open; a sport with
  // many meetings a season would start them collapsed.
  var RV_COLLAPSED_DEFAULT = false;
  state.rvOpen = {};
  // Each team's final regular-season record and SALAAM rank that season, from
  // its team file (loaded for the chart); blank until it arrives.
  function rvFinal(team, season) {
    var tf = state.teamCache[state.nameToSlug[team]];
    var snaps = tf && tf.seasons[season];
    if (!snaps || !snaps.length) return null;
    var last = snaps[snaps.length - 1];
    return { rec: last.regular_record || last.record, rank: last.rank };
  }
  function rvSeasonRow(d, grp, key, open) {
    var cp = state.rvChartPair, order = cp ? [cp.ta, cp.tb] : [d.a, d.b];
    var w = {}, t = 0, best = null, po = [];
    grp.games.forEach(function (m) {
      if (m.home_pts === m.away_pts) t++;
      else { var win = m.home_pts > m.away_pts ? m.home : m.away; w[win] = (w[win] || 0) + 1; if (m.week >= 100) po.push(rvNick(win) + " won the " + rvWeekShort(m.week, m)); }
      if (m.juice != null && (best == null || m.juice > best)) best = m.juice;
    });
    var wa = w[order[0]] || 0, wb = w[order[1]] || 0, tie = t ? "-" + t : "";
    var series = wa === wb ? "Split " + wa + "-" + wb + tie : (wa > wb ? rvNick(order[0]) + " " + wa + "-" + wb : rvNick(order[1]) + " " + wb + "-" + wa) + tie;
    var sr = state.rvScores && state.rvScores[d.slug] && state.rvScores[d.slug][grp.season];
    var rScore = Array.isArray(sr) ? sr[0] : sr, rRank = Array.isArray(sr) ? sr[1] : null;
    // Column-aligned: each cell holds the season's version of the game rows'
    // cell (both teams' rank and record, average Quality/Stakes/Juice with the
    // high, the pick record, the series and any playoff result). Phones, with
    // the Season and Result columns hidden, get the year and series in Matchup.
    var avg = {}, hi = {};
    ["quality", "stakes", "juice"].forEach(function (k) {
      var v = grp.games.map(function (m) { return m[k]; }).filter(function (x) { return x != null; });
      avg[k] = v.length ? Math.round(v.reduce(function (s, x) { return s + x; }, 0) / v.length) : null;
      hi[k] = v.length > 1 ? Math.max.apply(null, v) : null;   // one meeting: the average is the game
    });
    var pw = 0, pl = 0;
    grp.games.forEach(function (m) {
      if (m.p_home == null) return;
      var ok = wmCorrect(rvGameObj(m));
      if (ok === true) pw++; else if (ok === false) pl++;
    });
    function btn(inner) {
      return '<button type="button" class="rv-season-btn" data-rv-season="' + key + '" aria-expanded="' + open + '">' +
        '<span class="rv-caret" aria-hidden="true">' + (open ? "&#9662;" : "&#9656;") + "</span>" + inner + "</button>";
    }
    var yr = '<b class="rv-season-yr">' + String(grp.season) + "</b>";
    var rs = [rRank != null ? "Rank " + rRank : null, rScore != null ? "Score " + rScore : null].filter(Boolean).join(" &middot; ");
    var teams = order.map(function (team) {
      var f = rvFinal(team, grp.season);
      return '<div><span class="wm-at"></span><span class="wm-rank">' + (f ? f.rank : "") + "</span>" + rvNickLink(team, grp.season) +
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
      if (a == null || b == null) return a == null ? (b == null ? 0 : 1) : -1;   // before 2014 (no metrics) sorts last
      var dd = a - b;
      return (state.rvMeetAsc ? dd : -dd) || (y.season * 1000 + y.week) - (x.season * 1000 + x.week);
    });
    function th(c) {
      var on = c.key === state.rvMeetSort;
      return '<th class="' + (c.cls || "") + (on ? " sort-active" : "") + '"' + (c.title ? ' title="' + c.title + '"' : "") +
        '><button type="button" class="th-sort" data-rvmsort="' + c.key + '">' + c.label +
        (on ? ' <span class="sort-arrow">' + (state.rvMeetAsc ? "&uarr;" : "&darr;") + "</span>" : "") + "</button></th>";
    }
    function td(key, html, cls) { return '<td class="' + (cls || "") + (key === state.rvMeetSort ? " sort-active" : "") + '">' + html + "</td>"; }
    function gameRow(m) {
      var g = rvGameObj(m), ps = m.week >= 100, has = m.quality != null;
      var pk = has ? wmPick(g) : null;
      return "<tr>" +
        td("date", m.season + '<div class="sub-line-italic rv-round">' + rvWeekShort(m.week, m) + "</div>", "col-hide-mobile rv-hide-720") +
        '<td class="wm-matchup"><div><span class="wm-at"></span><span class="wm-rank">' + (g.away_rank || "") + "</span>" + rvNickLink(g.away, m.season) + rvMScore(g, "away") + ' <span class="wm-dim rv-mrec">' + g.away_record + "</span></div>" +
        '<div><span class="wm-at">' + (g.neutral ? "vs." : "@") + '</span><span class="wm-rank">' + (g.home_rank || "") + "</span>" + rvNickLink(g.home, m.season) + rvMScore(g, "home") + ' <span class="wm-dim rv-mrec">' + g.home_record + "</span></div>" +
        (wmKickoff(g) ? '<div class="wm-kick sub-line-italic">' + wmKickoff(g) + "</div>" : "") + "</td>" +
        td("quality", has ? m.quality : "-", "col-od col-hide-mobile rv-hide-m8") +
        td("stakes", has ? m.stakes : "-", "col-od col-hide-mobile rv-hide-m8") +
        td("juice", has ? m.juice : "-", "col-od wm-juice") +
        '<td class="col-od col-hide-mobile">' + (pk ? '<div class="od-val">' + rvSch(pk.school) + '</div><div class="od-rank">' + wmPct(pk.p) + "</div>" : "-") + "</td>" +
        '<td class="col-hide-tablet">' + (has && g.stakes && !ps ? wmStakesLines(g, "cfp", ps) : "-") + "</td>" +
        '<td class="col-hide-tablet">' + (has && g.stakes ? wmStakesLines(g, "title", ps) : "-") + "</td>" +
        '<td class="wm-result col-hide-mobile">' + rvResult(g) + "</td></tr>";
    }
    // Sorted by date, meetings group under a row per season (the series that
    // year, any playoff winner, both teams' rank and record, the highest Juice).
    // A metric sort lists the best games across all seasons instead.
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
      '<th class="col-od col-hide-mobile">SALAAM pick</th><th class="col-hide-tablet" title="CFP odds with a win / with a loss">CFP Odds (W/L)</th>' +
      '<th class="col-hide-tablet" title="Title odds with a win / with a loss">Title Odds (W/L)</th><th class="col-hide-mobile">Result</th></tr></thead><tbody>' + rows + "</tbody></table>";
    attachLinks(rvMeetWrap);
  }

  function rvCurrentPair() {
    var ab = [rvSlugName(rvTeamSelect.value), rvSlugName(rvOppSelect.value)].sort();
    return state.rvPairs[state.nameToSlug[ab[0]] + "__" + state.nameToSlug[ab[1]]];
  }
  rvMeetWrap.addEventListener("click", function (e) {
    var sb = e.target.closest("[data-rv-season]");
    if (sb) {
      var k = sb.dataset.rvSeason;
      state.rvOpen[k] = sb.getAttribute("aria-expanded") !== "true";
      var dd = rvCurrentPair();
      if (dd) renderRivalryMeetings(dd);
      return;
    }
    var b = e.target.closest("[data-rvmsort]");
    if (!b) return;
    var k = b.dataset.rvmsort;
    if (k === state.rvMeetSort) state.rvMeetAsc = !state.rvMeetAsc;
    else { state.rvMeetSort = k; state.rvMeetAsc = false; }
    var ab = [rvSlugName(rvTeamSelect.value), rvSlugName(rvOppSelect.value)].sort();
    var d = state.rvPairs[state.nameToSlug[ab[0]] + "__" + state.nameToSlug[ab[1]]];
    if (d) renderRivalryMeetings(d);
    writeUrl();
  });

  // ── Top Rivals card (Team Summary) ─────────────────────────────────────
  // The team's five highest Rivalry Scores (after their Legacy and Zeitgeist,
  // composite last like Juice after Quality and Stakes)
  // for the view's time frame: the
  // current season in the all-seasons view, the chosen season otherwise.
  // Each opens that rivalry's page for the same season.
  var tsRivals = document.getElementById("tsRivals");
  function renderTopRivals(slug, seasonFilter) {
    var team = slug && state.teamsIndex ? rvSlugName(slug) : null;
    if (!state.rvIndex || !team) { tsRivals.hidden = true; return; }
    var season = seasonFilter === "all" ? state.rvIndex.season : Number(seasonFilter);
    if (!season) { tsRivals.hidden = true; return; }   // season list not filled yet; the next render has it
    var doc = state.rvSeasonDocs[season];
    var load = doc ? Promise.resolve(doc) : fetch(BASE + "/rivalries/seasons/" + season + ".json")
      .then(function (r) { return r.json(); }).then(function (d) { state.rvSeasonDocs[season] = d; return d; });
    load.then(function (d) {
      if (tsTeamSelect.value !== slug) return;
      var rows = d.pairs.filter(function (p) { return (p.a === team || p.b === team) && p.score != null; }).slice(0, 5);
      if (!rows.length) { tsRivals.hidden = true; return; }
      // Same table as the Sports hub's top-5 cards (table.top5 in style.css).
      tsRivals.innerHTML = '<div class="card-section-label">Top Rivals: ' + String(season) + "</div>" +
        '<table class="top5"><thead><tr><th class="col-rank"></th><th class="col-name">Opponent</th>' +
        '<th class="col-num">Legacy</th><th class="col-num">Zeitgeist</th><th class="col-rating">Rivalry<br>Score</th></tr></thead><tbody>' +
        rows.map(function (p, i) {
          var mine = p.a === team, opp = mine ? p.b : p.a, oppName = p.current_names[mine ? 1 : 0];
          var dot = window.TeamColors ? TeamColors.dot("CFB", opp, season) : "";
          return '<tr><td class="rank">' + (i + 1) + "</td>" +
            '<td class="name"><button type="button" class="ts-rival" data-opp="' + state.nameToSlug[opp] + '" data-season="' + season + '" title="' + oppName + '">' +
            '<span class="top5-name-inner"><span class="top5-name-text">' + dot + rvSch(opp) + "</span></span></button></td>" +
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
    state.userPickedTab = true;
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

  // ═══════════════════════════════ URL state ═══════════════════════════════
  // Shareable URLs (see sports-url.js): per tab, which settings go in the
  // address bar and how a link restores them.

  var U = window.SportUrl;
  var url = null;
  function writeUrl(push) { if (url) url.write(push); }

  // Conferences go in the URL as short codes: "Big Ten" is big-ten.
  function confSlug(c) { return c.toLowerCase().replace(/ /g, "-"); }
  function confFromSlug(s) {
    return CONFERENCES.filter(function (c) { return confSlug(c) === s; })[0] || "all";
  }

  var URL_TABS = {
    "standings": {
      query: function (add) {
        if (!state.seasonData) return;
        var snaps = state.seasonData.snapshots, i = Number(weekSelect.value);
        if (state.seasonData.season !== U.optionNumbers(seasonSelect)[0]) add("season", state.seasonData.season);
        if (snaps[i] && i !== snaps.length - 1) add("week", snaps[i].date);
        if (state.standingsConf !== "all") add("conf", confSlug(state.standingsConf));
      },
      apply: function (p) {
        state.standingsConf = confFromSlug(p.get("conf"));
        U.setPills("ncaafbConfPills", state.standingsConf);
        var season = U.seasonFrom(p.get("season"), U.optionNumbers(seasonSelect));
        seasonSelect.value = String(season);
        var load = state.seasonData && state.seasonData.season === season ? Promise.resolve() : loadSeason(season);
        return load.then(function () {
          if (!state.seasonData) return;
          var snaps = state.seasonData.snapshots, i = snaps.length - 1, week = p.get("week");
          snaps.forEach(function (s, j) { if (s.date === week) i = j; });
          weekSelect.value = String(i);
          renderStandings();
        });
      },
    },
    "weekly-matchups": {
      query: function (add) {
        if (state.wmSeason !== state.wmIndex.seasons[0]) add("season", state.wmSeason);
        if (Number(wmWeekSelect.value) !== state.wmDefaultWeek[state.wmSeason]) add("week", wmWeekSelect.value);
        if (state.wmSort === "kickoff") add("sort", "kickoff");
      },
      apply: function (p) {
        var season = U.seasonFrom(p.get("season"), state.wmIndex.seasons);
        // The link sets the sort for this visit without touching the saved preference.
        state.wmSort = p.get("sort") === "kickoff" ? "kickoff" : "juice";
        syncWmSortPills();
        return loadWmSeason(season).then(function () {
          var week = p.get("week");
          if (U.hasOption(wmWeekSelect, week)) wmWeekSelect.value = week;
          renderWeeklyMatchups();
        });
      },
    },
    "rivalries": {
      query: function (add) {
        if (state.rvSeason !== state.rvIndex.season) add("season", state.rvSeason);
        if (rvTeamSelect.value) add("team", rvTeamSelect.value);
        if (rvOppSelect.value) add("opp", rvOppSelect.value);
        var pair = rvTeamSelect.value && rvOppSelect.value;
        if (!pair && (state.rvSort !== "score" || state.rvAsc)) add("sort", state.rvSort + (state.rvAsc ? "-asc" : ""));
        if (pair && (state.rvMeetSort !== "date" || state.rvMeetAsc)) add("sort", state.rvMeetSort + (state.rvMeetAsc ? "-asc" : ""));
        if (pair && rvChartView.value === "all") add("view", "all");
      },
      apply: function (p) {
        if (!state.rvIndex) return Promise.resolve();
        var season = U.seasonFrom(p.get("season"), state.rvIndex.seasons);
        var load = season === state.rvIndex.season ? Promise.resolve(rvUseSeason(state.rvIndex)) : rvLoadSeason(season);
        rvSeasonSelect.value = String(season);
        return load.then(function () {
          rvTeamSelect.value = U.hasOption(rvTeamSelect, p.get("team")) ? p.get("team") : "";
          rvOppSelect.value = U.hasOption(rvOppSelect, p.get("opp")) ? p.get("opp") : "";
          rvChartView.value = p.get("view") === "all" ? "all" : "eos";
          var sort = (p.get("sort") || "").split("-"), pair = rvTeamSelect.value && rvOppSelect.value;
          var keys = (pair ? RV_MEET_COLS : RV_COLS).map(function (c) { return c.key; });
          var k = keys.indexOf(sort[0]) !== -1 ? sort[0] : (pair ? "date" : "score");
          if (pair) { state.rvMeetSort = k; state.rvMeetAsc = sort[1] === "asc"; }
          else { state.rvSort = k; state.rvAsc = sort[1] === "asc"; }
          return renderRivalries();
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
        if (state.tsConf !== "all") add("conf", confSlug(state.tsConf));
      },
      apply: function (p) {
        state.tsConf = confFromSlug(p.get("conf"));
        U.setPills("tsConfPills", state.tsConf);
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
          tsRivals.hidden = true;
          document.getElementById("tsDisruptedTop").hidden = true;
          document.getElementById("tsDisruptedBottom").hidden = true;
          tsTableWrap.innerHTML = '<p class="sport-loading">Select a team above</p>';
          return Promise.resolve();
        }
        tsTeamSelect.value = slug;
        return loadTeam(slug).then(function () {
          var season = p.get("season");
          if (U.hasOption(tsSeasonSelect, season)) tsSeasonSelect.value = season;
          else if (tsSeasonSelect.options.length) tsSeasonSelect.selectedIndex = 0;
          renderTeamTable();
        });
      },
    },
    "cfp": {
      // The date dropdown holds view indexes; the URL uses the view's date.
      query: function (add) {
        var d = state.cfpSeasons[state.cfpSeason];
        if (!d) return;
        var i = Number(cfpDateSelect.value);
        if (String(state.cfpSeason) !== cfpSeasonSelect.options[0].value) add("season", state.cfpSeason);
        if (d.views[i] && i !== d.views.length - 1) add("date", d.views[i].date);
      },
      apply: function (p) {
        var season = U.seasonFrom(p.get("season"), U.optionNumbers(cfpSeasonSelect));
        return loadCfpSeason(season).then(function () {
          var d = state.cfpSeasons[season], date = p.get("date");
          d.views.forEach(function (v, i) { if (v.date === date) cfpDateSelect.value = String(i); });
          renderCfp();
        });
      },
    },
    "league-history": {
      query: function (add) {
        if (state.historyConf !== "all") add("conf", confSlug(state.historyConf));
        if (document.getElementById("historyRankingsView").hidden) return;
        // A category's first list is its default, so only later lists need naming.
        var active = document.querySelector("#historyRankPills .pill.active");
        if (!active) return;
        if (active === U.findPill("historyRankPills", "cat", active.dataset.cat)) add("list", active.dataset.cat);
        else add("rank", active.dataset.rank);
      },
      apply: function (p) {
        state.historyConf = confFromSlug(p.get("conf"));
        U.setPills("historyConfPills", state.historyConf);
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
        if (state.goatConf !== "all") add("conf", confSlug(state.goatConf));
      },
      apply: function (p) {
        state.goatMode = p.get("mode") === "rs" ? "rs" : "ps";
        state.goatMetric = U.pick(p.get("metric"), ["o", "d"], "react");
        state.goatConf = confFromSlug(p.get("conf"));
        U.setPills("goatModePills", state.goatMode);
        U.setPills("goatMetricPills", state.goatMetric);
        U.setPills("goatConfPills", state.goatConf);
        if (state.goatData) renderGoat();
      },
    },
  };

  // ═══════════════════════════════ init ═══════════════════════════════

  // Any link beats the automatic landing tab.
  url = U.create({ tabs: URL_TABS, activateTab: activateTab, onLink: function () { state.userPickedTab = true; } });
  U.steppers();   // ◀ ▶ around every Season / Week / Date / Day dropdown (sports-url.js)

  buildPills("tsViewPills", state.tsView, onTsView, TS_VIEW_OPTS);
  tsSeasonSelect.hidden = true;

  Promise.all([
    fetch(BASE + "/seasons_index.json").then(function (r) { return r.json(); }),
    loadTeamsIndex(),
  ]).then(function (results) {
    var data = results[0];
    state.seasonsIndex = data;
    state.disruptedSeasons = data.disrupted_seasons || {};
    dateRangeEl.textContent = "Ratings include games from " + fmtDate(data.first_date) + " to " + fmtDate(data.last_date);
    if (data.generated_at) {
      var refreshed = new Date(data.generated_at);
      refreshedEl.textContent = "Last refreshed: " + refreshed.toLocaleString(undefined, {
        year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
      });
    }
    seasonSelect.innerHTML = data.seasons.map(function (y) { return '<option value="' + y + '">' + y + "</option>"; }).join("");
    seasonSelect.value = String(data.seasons[0]);
    buildPills("ncaafbConfPills", state.standingsConf, function (v) { state.standingsConf = v; renderStandings(); writeUrl(); });
    var ready = {
      "standings": loadSeason(data.seasons[0]),
      "league-history": loadChampions(),
      "goat": loadGoat(),
      "cfp": loadCfp(data),
      "weekly-matchups": loadWeeklyMatchups(),
      "rivalries": loadRivalries(),
      "team-summary": Promise.resolve(),
    };
    // The landing view settles once the CFP has decided whether to take over.
    url.start(ready, [ready["standings"], ready["cfp"]]);
  }).catch(function () {
    standingsTableWrap.innerHTML = '<p class="sport-error">Could not load standings</p>';
  });
})();
