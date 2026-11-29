(function () {
  var page = document.getElementById("sportPage");
  var SOURCE = page.dataset.source;
  var BASE = SOURCE + "/data";

  var BAR_D = 2, BAR_CAP = 5;

  var LEAGUE_OPTIONS = [
    { value: "EPL", label: "🏴󠁧󠁢󠁥󠁮󠁧󠁿 EPL" },
    { value: "La Liga", label: "🇪🇸 La Liga" },
    { value: "Bundesliga", label: "🇩🇪 Bundesliga" },
    { value: "Serie A", label: "🇮🇹 Serie A" },
    { value: "Ligue 1", label: "🇫🇷 Ligue 1" },
  ];
  var UEFA_OPTIONS = [
    { value: "Champions League", label: "🏆 Champions League" },
    { value: "Europa League", label: "🏆 Europa League" },
  ];

  var state = {
    seasonsIndex: null,
    disruptedSeasons: {},
    seasonData: null,
    currentSnapshot: null,
    standingsLeague: "all",
    teamsIndex: null,
    nameToSlug: {},
    teamCache: {},
    tsLeague: "",
    tsView: "cross",
    goatLeague: "all",
    goatMetric: "overall",
    goatCache: {},
    goatData: null,
    championsData: null,
    historyComp: "Champions League",
  };

  // ── formatting helpers, ported 1:1 from ZIDANE's docs/index.html ──────────

  function fmtDate(ds) {
    var d = new Date(ds + "T00:00:00");
    return (d.getUTCMonth() + 1) + "/" + d.getUTCDate() + "/" + d.getUTCFullYear();
  }

  // First season each league gave 3 points for a win (2 before; zidane_rules.py).
  var THREE_POINTS_FROM = { "EPL": 1981, "Serie A": 1994, "Ligue 1": 1994, "La Liga": 1995, "Bundesliga": 1995 };

  // W-D-L record with dimmed points in parens, at that league season's points
  // for a win.
  function fmtRecord(rec, league, season) {
    if (!rec || rec === "-") return "0-0-0";
    var parts = rec.split("-");
    if (parts.length !== 3) return rec;
    var w = parseInt(parts[0], 10), d = parseInt(parts[1], 10), l = parseInt(parts[2], 10);
    if (w + d + l === 0) return rec;
    var from = THREE_POINTS_FROM[league];
    var pts = (from && parseInt(String(season), 10) < from ? 2 : 3) * w + d;
    return rec + ' <span class="dim-pct">(' + pts + ")</span>";
  }

  // Abbreviates competition tags inside Last Match strings only
  // (Bundesliga->BL, Champions League->CL, Europa League->EL) - ZIDANE's own
  // site uses this (unlike MESSI, which has no abbrevComp at all).
  function abbrevComp(str) {
    if (!str) return str;
    return str
      .replace(/\bBundesliga\b/g, "BL")
      .replace(/\bChampions League\b/g, "CL")
      .replace(/\bEuropa League\b/g, "EL");
  }

  var LEAGUE_SHORT = { EPL: "EPL", "La Liga": "La Liga", Bundesliga: "BL", "Serie A": "Serie A", "Ligue 1": "Ligue 1" };
  // Map a team's domestic league to the short label of its national cup.
  var CUP_SHORT = { EPL: "FA Cup", "La Liga": "Copa del Rey", Bundesliga: "DFB-Pokal", "Serie A": "Coppa Italia" };
  var LEAGUE_BADGE_CLS = { EPL: "badge-EPL", "La Liga": "badge-LaLiga", Bundesliga: "badge-Bundesliga", "Serie A": "badge-SerieA", "Ligue 1": "badge-Ligue1" };
  var LEAGUE_BADGE_LABEL = { EPL: "🏴󠁧󠁢󠁥󠁮󠁧󠁿 EPL", "La Liga": "🇪🇸 La Liga", Bundesliga: "🇩🇪 BL", "Serie A": "🇮🇹 Serie A", "Ligue 1": "🇫🇷 Ligue 1" };

  function fmtRankMove(rank, prevRank) {
    if (rank == null) return "-";
    if (prevRank == null || prevRank === rank) return String(rank);
    var delta = prevRank - rank;
    var cls = delta > 0 ? "rank-move-up" : "rank-move-down";
    var arrow = delta > 0 ? "&#9650;" : "&#9660;";
    return rank + ' <span class="rank-move ' + cls + '">' + arrow + Math.abs(delta) + "</span>";
  }

  // Chronologically-prior season label ("2024-25" -> "2023-24"), looked up
  // from seasonsIndex's own ordered list rather than string arithmetic -
  // safe against whatever format quirks the label carries. Newest-first
  // array, so the previous season is the next index. Null at either end
  // (index not found, or already the earliest season).
  function prevSeasonLabel(season) {
    var seasons = state.seasonsIndex && state.seasonsIndex.seasons;
    if (!seasons) return null;
    var idx = seasons.indexOf(season);
    return idx >= 0 && idx + 1 < seasons.length ? seasons[idx + 1] : null;
  }

  function leagueBadge(league, dom) {
    if (!league) return "";
    var lg = LEAGUE_SHORT[league] || league;
    if (dom === "Champion") return '<span class="finish-badge finish-champion">' + lg + " 🏆</span>";
    if (dom === "Runner-Up") return '<span class="finish-badge finish-runner">' + lg + " 🥈</span>";
    // In-progress leaders (dom === '1st'/'2nd') fall through to the default
    // colored pill - only confirmed end-of-season finishes earn a badge.
    var cls = LEAGUE_BADGE_CLS[league] || "badge-Other";
    var label = LEAGUE_BADGE_LABEL[league] || league;
    return '<span class="league-badge ' + cls + '">' + label + "</span>";
  }

  // Treble: domestic league + Champions League + domestic cup all won.
  function finishBadge(dom, cl, el, league, cup) {
    cup = cup || "";
    var bits = [];
    var cupLabel = CUP_SHORT[league] || "Cup";
    var isTreble = dom === "Champion" && cl === "Champion" && cup === "Champion";
    if (isTreble) bits.push('<span class="finish-badge finish-treble">TREBLE 👑</span>');
    if (cl === "Champion") bits.push('<span class="finish-badge finish-champion">CL 🏆</span>');
    if (cl === "Runner-Up") bits.push('<span class="finish-badge finish-runner">CL 🥈</span>');
    if (el === "Champion") bits.push('<span class="finish-badge finish-champion">EL 🏆</span>');
    if (el === "Runner-Up") bits.push('<span class="finish-badge finish-runner">EL 🥈</span>');
    if (cup === "Champion") bits.push('<span class="finish-badge finish-champion">' + cupLabel + " 🏆</span>");
    if (cup === "Runner-Up") bits.push('<span class="finish-badge finish-runner">' + cupLabel + " 🥈</span>");
    return bits.join(" ");
  }

  function resultClass(match, isStale) {
    if (!match) return "";
    var first = match[0];
    var suffix = isStale ? "-stale" : "";
    if (first === "W") return "result-W" + suffix;
    if (first === "L") return "result-L" + suffix;
    if (first === "D") return "result-D" + suffix;
    return "";
  }

  var PLACEHOLDER_LM = ["No match yet", "No competitive match yet", "No Game", "Bye / No Game"];
  function displayMatch(s) {
    return !s || PLACEHOLDER_LM.indexOf(s) !== -1 ? "" : s;
  }

  var LAST_MATCH_RE = /^([WLD])\s+(\d+\s*-\s*\d+)\s+(vs\.?(?:\s*\(N\))?|@)\s+(.+?)\s*(\([^)]+\))?\s*$/;

  // ZIDANE format: "W vs. AC Milan 2-0 (Serie A)" - opponent may be from any
  // of the 5 leagues or a UEFA opponent in CL/EL knockouts.
  function renderLastMatch(raw, season, isStale) {
    var display = displayMatch(raw);
    if (!display) return "-";
    var rc = resultClass(raw, isStale);
    var m = display.match(LAST_MATCH_RE);
    if (!m) return '<span class="' + rc + '">' + abbrevComp(display) + "</span>";
    var letter = m[1], score = m[2], venue = m[3], opponent = m[4], comp = m[5];
    var slug = state.nameToSlug[opponent.trim()];
    var oppHtml = slug
      ? '<span class="team-link linked" data-team-slug="' + slug + '" data-season="' + season + '">' + opponent + "</span>"
      : opponent;
    var compStr = comp ? " " + abbrevComp(comp) : "";
    return '<span class="' + rc + '">' + letter + " " + score + " " + venue + " " + oppHtml + compStr + "</span>";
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

  // Whole-percent odds (fleet convention): "<1%", ">99%", and "-" for zero.
  function oddsPct(v) {
    if (v == null) return "-";
    var x = v * 100;
    if (x <= 0) return "-";
    if (x < 0.5) return "&lt;1%";
    if (x >= 99.5 && x < 100) return "&gt;99%";
    return Math.round(x) + "%";
  }

  // Two odds in one cell, each with its rank under it (DILLON's fmtOddsPair).
  function fmtOddsPair(a, aRank, b, bRank) {
    if (a == null && b == null) return "-";
    var sep = ' <span class="odds-sep">|</span> ';
    var rk = function (r) { return r == null ? "-" : r; };
    return '<div class="od-val">' + oddsPct(a) + sep + oddsPct(b) + "</div>" +
      '<div class="od-rank">' + rk(aRank) + sep + rk(bRank) + "</div>";
  }

  // Rank of each club's value within its league (1 = highest), clubs at 0
  // or without a value unranked.
  function leagueOddsRanks(teams, field) {
    var out = {};
    var byLeague = {};
    teams.forEach(function (t) { if (t[field] > 0) (byLeague[t.league] = byLeague[t.league] || []).push(t); });
    Object.keys(byLeague).forEach(function (lg) {
      byLeague[lg].sort(function (x, y) { return y[field] - x[field]; })
        .forEach(function (t, i) { out[t.team] = i + 1; });
    });
    return out;
  }

  var CL_ODDS_TITLE = "CL Win: chance of winning this season's Champions League, from simulating the rest of the competition 10,000 times with current ratings, including draws not yet made. Clubs outside the Big Five leagues are rated from their European results. CL Qual: chance of finishing in a guaranteed Champions League place for next season (top 4; top 3 in Ligue 1), from the same league simulation. Extra places for the two best leagues in Europe and the title holders' places aren't counted.";

  var LEAGUE_ODDS_TITLE = "Chance of winning the league and of being relegated, from simulating the rest of the league season 10,000 times with current ratings. A relegation playoff place counts at that league's historical rate of losing the playoff. Each league's title chances sum to 100%.";

  function fmtOD(val, rank) {
    if (val == null) return "-";
    var v = val.toFixed(2);
    if (rank == null) return v;
    return '<div class="od-val">' + v + '</div><div class="od-rank">' + rank + "</div>";
  }

  // ── Disrupted-season helpers (established fleet pattern, ported from DILLON/GRIFFEY/etc) ──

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

  function buildPillsFromOpts(containerId, opts, current, onSelect, clearSiblings) {
    var wrap = document.getElementById(containerId);
    if (!wrap) return;
    wrap.innerHTML = "";
    opts.forEach(function (o) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "pill" + (o.value === current ? " active" : "");
      b.innerHTML = o.label;
      b.dataset.value = o.value;
      b.addEventListener("click", function () {
        wrap.querySelectorAll(".pill").forEach(function (x) { x.classList.remove("active"); });
        (clearSiblings || []).forEach(function (sid) {
          document.querySelectorAll("#" + sid + " .pill").forEach(function (x) { x.classList.remove("active"); });
        });
        b.classList.add("active");
        onSelect(o.value);
      });
      wrap.appendChild(b);
    });
  }

  function buildLeaguePills(containerId, includeAll, current, onSelect) {
    var opts = includeAll
      ? [{ value: "all", label: "All Leagues" }].concat(LEAGUE_OPTIONS)
      : LEAGUE_OPTIONS;
    buildPillsFromOpts(containerId, opts, current, onSelect);
  }

  // ── tab switching ────────────────────────────────────────────────────────

  function activateTab(tabName) {
    document.querySelectorAll(".sport-tab").forEach(function (b) { b.classList.remove("active"); });
    document.querySelectorAll(".sport-view").forEach(function (v) { v.hidden = true; v.classList.remove("active"); });
    var btn = document.querySelector('.sport-tab[data-tab="' + tabName + '"]');
    var view = document.getElementById(tabName);
    if (btn) btn.classList.add("active");
    if (view) { view.hidden = false; view.classList.add("active"); }
  }

  document.getElementById("zdTabs").addEventListener("click", function (e) {
    var btn = e.target.closest(".sport-tab");
    if (!btn) return;
    activateTab(btn.dataset.tab);
    writeUrl(true);
  });

  // ── deep-link handlers ──────────────────────────────────────────────────

  function onStandingsLeague(v) { state.standingsLeague = v; renderStandings(); writeUrl(); }
  function onTsLeague(v) {
    state.tsLeague = v;
    populateTeams(v);
    tsChartWrap.hidden = true;
    tsTableWrap.innerHTML = '<p class="sport-loading">Select a club above</p>';
    tsSeasonSelect.innerHTML = "";
    writeUrl();
  }
  var TS_VIEW_OPTS = [
    { value: "cross", label: "All season summary" },
    { value: "single", label: "All matches within one season" },
  ];
  function onTsView(v) {
    state.tsView = v;
    tsSeasonSelect.hidden = v !== "single";
    tsDateTypeSelect.hidden = v !== "cross";
    renderTeamTable();
    writeUrl();
  }

  // Valid Standings league filter values (the 5 domestic leagues). UEFA cups
  // (CL/EL) don't map - passing one through is a no-op.
  var STANDINGS_LEAGUES = {};
  LEAGUE_OPTIONS.forEach(function (o) { STANDINGS_LEAGUES[o.value] = true; });

  function seasonLinkClick(season, targetLeague) {
    if (!season) return;
    activateTab("standings");
    if (targetLeague && STANDINGS_LEAGUES[targetLeague]) {
      state.standingsLeague = targetLeague;
      buildLeaguePills("zdLeaguePills", true, state.standingsLeague, onStandingsLeague);
    }
    seasonSelect.value = season;
    loadSeason(season).then(function () { writeUrl(true); });
  }

  // ZIDANE Team Summary pill has no "All" option - it must match the team's
  // own league or populateTeams returns an empty dropdown.
  function teamLinkClick(slug, season) {
    if (!slug) return;
    var t = state.teamsIndex && state.teamsIndex.filter(function (x) { return x.slug === slug; })[0];
    if (!t) return;
    activateTab("team-summary");
    state.tsLeague = t.league;
    buildLeaguePills("tsLeaguePills", false, state.tsLeague, onTsLeague);
    populateTeams(state.tsLeague);
    tsTeamSelect.value = slug;
    var wantSingle = season != null && season !== "";
    state.tsView = wantSingle ? "single" : "cross";
    buildPillsFromOpts("tsViewPills", TS_VIEW_OPTS, state.tsView, onTsView);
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
      if (window.TeamColors) TeamColors.decorate(el, "EURO");   // club-color circle
      el.addEventListener("click", function (e) {
        e.stopPropagation();
        teamLinkClick(el.dataset.teamSlug, el.dataset.season);
      });
    });
    root.querySelectorAll("[data-season-link].linked").forEach(function (el) {
      el.addEventListener("click", function (e) {
        e.stopPropagation();
        seasonLinkClick(el.dataset.seasonLink, el.dataset.targetLeague);
      });
    });
  }

  // ═══════════════════════════════ Standings ═══════════════════════════════

  var seasonSelect = document.getElementById("zdSeason");
  var dateSelect = document.getElementById("zdDate");
  var countEl = document.getElementById("zdCount");
  var standingsTableWrap = document.getElementById("zdStandingsTable");
  var dateRangeEl = document.getElementById("zdDateRange");
  var refreshedEl = document.getElementById("zdRefreshed");

  function renderStandings() {
    if (!state.currentSnapshot) return;
    var league = state.standingsLeague;

    var teams = state.currentSnapshot.teams;
    if (league !== "all") teams = teams.filter(function (t) { return t.league === league; });

    var snaps = state.seasonData.snapshots;
    var idx = -1;
    snaps.forEach(function (s, i) { if (s.date === state.currentSnapshot.date) idx = i; });
    var prevDate = idx > 0 ? snaps[idx - 1].date : null;
    var prevByTeam = {};
    if (idx > 0) {
      snaps[idx - 1].teams.forEach(function (t) { prevByTeam[t.team] = { rank: t.rank, lgRank: t.lg_rank }; });
    } else if (state.prevSeasonFinalRankByTeam) {
      prevByTeam = state.prevSeasonFinalRankByTeam;
    }
    var season = state.seasonData.season;

    countEl.textContent = teams.length + " club" + (teams.length !== 1 ? "s" : "");
    updateDisruptedNote("zdDisrupted", [season]);

    var barSc = barScale(teams.map(function (t) { return t.rating; }));
    // League ranks come from the whole snapshot, so a league filter doesn't change them.
    var titleRanks = leagueOddsRanks(state.currentSnapshot.teams, "title_odds");
    var relegRanks = leagueOddsRanks(state.currentSnapshot.teams, "releg_odds");
    var qualRanks = leagueOddsRanks(state.currentSnapshot.teams, "cl_qual_odds");

    var rows = teams.map(function (t) {
      var isStale = !!(prevDate && t.last_match_date && t.last_match_date <= prevDate);
      var slug = state.nameToSlug[t.team];
      var teamTd = slug
        ? '<td class="team-cell linked" data-team-slug="' + slug + '" data-season="' + season + '">' + t.team + "</td>"
        : '<td class="team-cell">' + t.team + "</td>";
      var prev = prevByTeam[t.team];
      // Last Match + Date merged into one column - fleet-wide override;
      // ZIDANE's own source keeps them split.
      return (
        "<tr>" +
        '<td class="col-rank">' + fmtRankMove(t.rank, prev ? prev.rank : null) + "</td>" +
        '<td class="col-rank col-hide-mobile">' + fmtRankMove(t.lg_rank, prev ? prev.lgRank : null) + "</td>" +
        teamTd +
        "<td>" + leagueBadge(t.league, t.domestic_finish) + "</td>" +
        '<td class="col-record">' + fmtRecord(t.record, t.league, season) + "</td>" +
        "<td>" + ratingBar(t.rating, barSc) + "</td>" +
        '<td class="rating-cell col-od col-hide-mobile" title="Attacking strength: goals scored vs an average opponent. Sums with Defense to Rating.">' + fmtOD(t.rating_o, t.rank_o) + "</td>" +
        '<td class="rating-cell col-od col-hide-mobile" title="Defending strength: goals prevented vs an average opponent. Sums with Offense to Rating.">' + fmtOD(t.rating_d, t.rank_d) + "</td>" +
        '<td class="rating-cell col-od col-hide-mobile">' + fmtOddsPair(t.title_odds, titleRanks[t.team], t.releg_odds, relegRanks[t.team]) + "</td>" +
        '<td class="rating-cell col-od col-hide-mobile">' + fmtOddsPair(t.cl_win_odds, t.cl_win_rank, t.cl_qual_odds, qualRanks[t.team]) + "</td>" +
        '<td class="col-last-match">' + renderLastMatch(t.last_match, season, isStale) +
        (t.last_match_date ? '<div class="sub-line-italic">' + t.last_match_date + "</div>" : "") + "</td>" +
        '<td class="col-hide-mobile" style="font-size:11px">' + finishBadge(t.domestic_finish, t.cl_finish, t.el_finish, t.league, t.domestic_cup_finish) + "</td>" +
        "</tr>"
      );
    }).join("");

    standingsTableWrap.innerHTML =
      '<table class="sport-table"><thead><tr>' +
      '<th class="col-rank">OVR #</th><th class="col-hide-mobile col-rank">LG #</th>' +
      "<th>Club</th><th>League</th>" +
      '<th class="col-record">League W-D-L (Pts)</th><th>Rating</th>' +
      '<th class="col-hide-mobile col-od">OFF</th><th class="col-hide-mobile col-od">DEF</th>' +
      '<th class="col-hide-mobile col-od" title="' + LEAGUE_ODDS_TITLE + '">Lg Champ / Rel Odds</th>' +
      '<th class="col-hide-mobile col-od" title="' + CL_ODDS_TITLE + '">CL Win / CL Qual Odds</th>' +
      '<th class="col-last-match">Last Match</th>' +
      '<th class="col-hide-mobile">Honors</th>' +
      "</tr></thead><tbody>" + rows + "</tbody></table>";
    attachLinks(standingsTableWrap);
  }

  // ZIDANE's own dropdown is a simple reverse-chronological list of every
  // snapshot (a season has ~228 game-days across 5 leagues), with the label
  // appended inline on the handful that carry one (5 milestones/season) -
  // not the "prestige-sorted shortcuts + separator" pattern the international
  // sites use, which only makes sense with a sparse handful of tournament
  // dates. Ported faithfully; default is always the single latest snapshot.
  function populateDateSelect() {
    var snaps = state.seasonData.snapshots;
    dateSelect.innerHTML = snaps.slice().reverse().map(function (s) {
      var label = s.label ? s.date + " | " + s.label : s.date;
      return '<option value="' + s.date + '">' + label + "</option>";
    }).join("");
    selectSnapshot(snaps[snaps.length - 1].date);
  }

  function selectSnapshot(date) {
    state.currentSnapshot = state.seasonData.snapshots.filter(function (s) { return s.date === date; })[0];
    dateSelect.value = date;
    renderStandings();
  }

  function loadPrevSeasonFinalRank(season) {
    var prevSeason = prevSeasonLabel(season);
    if (!prevSeason) return Promise.resolve(null);
    return fetch(BASE + "/seasons/" + prevSeason + ".json")
      .then(function (r) { if (!r.ok) throw new Error("no prior season"); return r.json(); })
      .then(function (data) {
        var finalSnapshot = data.snapshots[data.snapshots.length - 1];
        var map = {};
        finalSnapshot.teams.forEach(function (t) { map[t.team] = { rank: t.rank, lgRank: t.lg_rank }; });
        return map;
      })
      .catch(function () { return null; });
  }

  function loadSeason(season) {
    return Promise.all([
      fetch(BASE + "/seasons/" + season + ".json").then(function (r) { return r.json(); }),
      loadPrevSeasonFinalRank(season)
    ])
      .then(function (results) {
        state.seasonData = results[0];
        state.prevSeasonFinalRankByTeam = results[1];
        populateDateSelect();
      })
      .catch(function () {
        standingsTableWrap.innerHTML = '<p class="sport-error">Could not load season data</p>';
      });
  }

  seasonSelect.addEventListener("change", function () {
    loadSeason(seasonSelect.value).then(function () { writeUrl(); });
  });
  dateSelect.addEventListener("change", function () {
    selectSnapshot(dateSelect.value);
    writeUrl();
  });

  // ═══════════════════════════════ Team Summary ═══════════════════════════════

  var tsTeamSelect = document.getElementById("tsTeamSelect");
  var tsSeasonSelect = document.getElementById("tsSeasonSelect");
  var tsDateTypeSelect = document.getElementById("tsDateTypeSelect");
  var tsChartWrap = document.getElementById("tsChartWrap");
  var tsChart = document.getElementById("tsChart");
  var tsTableWrap = document.getElementById("tsTableWrap");

  function populateTeams(league) {
    tsTeamSelect.innerHTML = '<option value="">- Select a club -</option>';
    if (!league || !state.teamsIndex) { tsTeamSelect.disabled = true; return; }
    state.teamsIndex.filter(function (t) { return t.league === league; }).forEach(function (t) {
      tsTeamSelect.innerHTML += '<option value="' + t.slug + '">' + t.name + "</option>";
    });
    tsTeamSelect.disabled = false;
  }

  function loadTeamsIndex() {
    return fetch(BASE + "/teams_index.json")
      .then(function (r) { return r.json(); })
      .then(function (data) {
        state.teamsIndex = data;
        state.nameToSlug = {};
        data.forEach(function (t) { state.nameToSlug[t.name] = t.slug; });
      })
      .catch(function () {
        tsTeamSelect.innerHTML = "<option>Could not load clubs</option>";
      });
  }

  function loadTeam(slug) {
    if (!slug) return Promise.resolve();
    if (state.teamCache[slug]) return Promise.resolve(finishLoadTeam(slug));
    tsTableWrap.innerHTML = '<p class="sport-loading">Loading club data...</p>';
    return fetch(BASE + "/teams/" + slug + ".json")
      .then(function (r) { return r.json(); })
      .then(function (data) {
        state.teamCache[slug] = data;
        return finishLoadTeam(slug);
      })
      .catch(function () {
        tsTableWrap.innerHTML = '<p class="sport-error">Could not load club data</p>';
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

    var rows = [];
    var seasons = Object.keys(data.seasons).sort();
    var seasonFilter;
    if (state.tsView === "single") {
      // One-season view: every snapshot in the selected season. Rows where
      // last_match hasn't changed since the prior snapshot are stale
      // (synthetic post-elimination snapshots carrying the last match forward).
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
      var prevSeasonGames = data.seasons[prevSeasonLabel(seasonFilter)];
      var prevSeasonFinal = prevSeasonGames && prevSeasonGames.length ? prevSeasonGames[prevSeasonGames.length - 1] : null;
      rows.forEach(function (g, i) {
        var prevRow = i > 0 ? rows[i - 1] : prevSeasonFinal;
        if (!prevRow) return;
        g._prevRank = prevRow.rank;
        g._prevLgRank = prevRow.lg_rank;
      });
    } else {
      // Cross-season summary: one snapshot per season, per the selected anchor.
      //   'dom' -> team's last domestic-league game
      //   'cl'  -> Champions League Final day (only teams that played CL that season)
      seasonFilter = "all";
      var dateType = tsDateTypeSelect.value;
      seasons.forEach(function (s) {
        data.seasons[s].forEach(function (g) {
          if (dateType === "dom" && g.is_domestic_final_day === 1) {
            rows.push(Object.assign({}, g, { season: s }));
          } else if (dateType === "cl" && g.is_cl_final_day === 1 && g.played_cl) {
            rows.push(Object.assign({}, g, { season: s }));
          }
        });
      });
    }

    // Reserve the Top Rivals card's space before the chart measures its width,
    // so the chart is drawn at its final size (and the card matches its height).
    tsRivals.hidden = false;
    drawChart(rows, seasonFilter);
    renderTopRivals(slug, seasonFilter);

    // Disrupted-season footnote: single-season -> top, cross-season -> bottom.
    var isSingle = state.tsView === "single";
    var seasonsList = isSingle ? [seasonFilter] : rows.map(function (g) { return g.season; });
    if (isSingle) {
      updateDisruptedNote("tsDisruptedTop", seasonsList);
      updateDisruptedNote("tsDisruptedBottom", []);
    } else {
      updateDisruptedNote("tsDisruptedBottom", seasonsList);
      updateDisruptedNote("tsDisruptedTop", []);
    }

    var barSc = barScale(rows.slice().reverse().filter(function (g) { return g.rank != null; }).map(function (g) { return g.rating; }));
    var tableRows = rows.slice().reverse().map(function (g) {
      var dateLabel = g.is_domestic_final_day === 1 && g.is_cl_final_day === 1 && g.played_cl
        ? "End of domestic season · End of Champions League"
        : g.is_cl_final_day === 1 && g.played_cl ? "End of Champions League"
        : g.is_domestic_final_day === 1 ? "End of domestic season" : "";
      var dateCell = dateLabel ? g.date + '<div class="sub-line-italic">' + dateLabel + "</div>" : g.date;
      // All-seasons view: the club's circle for that season beside it.
      var dot = !isSingle && window.TeamColors ? TeamColors.dot("EURO", data.team, g.season) : "";
      var seasonText = dot ? '<span class="tc-glue">' + dot + g.season + "</span>" : g.season;
      return (
        "<tr>" +
        '<td class="col-rank linked" data-season-link="' + g.season + '" data-target-league="' + (data.league || "") + '" style="text-align:center">' + seasonText + (state.tsView !== "single" ? seasonTag(g.season) : "") + "</td>" +
        '<td class="col-hide-mobile">' + dateCell + "</td>" +
        '<td class="col-last-match">' + renderLastMatch(g.last_match, g.season, !!g._isStale) + "</td>" +
        '<td class="col-record">' + fmtRecord(g.record, data.league, g.season) + "</td>" +
        '<td class="col-rank">' + fmtRankMove(g.rank, g._prevRank) + "</td>" +
        '<td class="col-rank col-hide-mobile">' + fmtRankMove(g.lg_rank, g._prevLgRank) + "</td>" +
        "<td>" + (g.rank != null ? ratingBar(g.rating, barSc) : '<span style="color:var(--muted)">-</span>') + "</td>" +
        '<td class="rating-cell col-od col-hide-mobile">' + fmtOD(g.rating_o, g.rank_o) + "</td>" +
        '<td class="rating-cell col-od col-hide-mobile">' + fmtOD(g.rating_d, g.rank_d) + "</td>" +
        '<td class="rating-cell col-od col-hide-mobile">' + fmtOddsPair(g.title_odds, g.title_odds_rank, g.releg_odds, g.releg_odds_rank) + "</td>" +
        '<td class="rating-cell col-od col-hide-mobile">' + fmtOddsPair(g.cl_win_odds, g.cl_win_rank, g.cl_qual_odds, g.cl_qual_rank) + "</td>" +
        '<td class="col-hide-mobile">' + leagueBadge(data.league, g.domestic_finish) + "</td>" +
        '<td class="col-hide-mobile" style="font-size:11px">' + finishBadge(g.domestic_finish, g.cl_finish, g.el_finish, data.league, g.domestic_cup_finish) + "</td>" +
        "</tr>"
      );
    }).join("");

    tsTableWrap.innerHTML =
      '<table class="sport-table"><thead><tr>' +
      '<th style="text-align:center">Season</th><th class="col-hide-mobile">Date</th>' +
      "<th>Last Match</th>" +
      '<th class="col-record">League W-D-L (Pts)</th>' +
      '<th class="col-rank">OVR #</th><th class="col-hide-mobile col-rank">LG #</th>' +
      "<th>Rating</th>" +
      '<th class="col-hide-mobile col-od">OFF</th><th class="col-hide-mobile col-od">DEF</th>' +
      '<th class="col-hide-mobile col-od" title="' + LEAGUE_ODDS_TITLE + '">Lg Champ / Rel Odds</th>' +
      '<th class="col-hide-mobile col-od" title="' + CL_ODDS_TITLE + '">CL Win / CL Qual Odds</th>' +
      '<th class="col-hide-mobile">League</th>' +
      '<th class="col-hide-mobile">Honors</th>' +
      "</tr></thead><tbody>" + tableRows + "</tbody></table>";
    attachLinks(tsTableWrap);
  }

  function drawChart(rows, seasonFilter) {
    if (rows.length < 2) { tsChartWrap.hidden = true; return; }
    tsChartWrap.hidden = false;

    var W = tsChart.parentElement.clientWidth - 32;
    var H = 180;
    tsChart.setAttribute("viewBox", "0 0 " + W + " " + H);

    var D_DEFAULT = 2, D_CAP = 5;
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

    // Club colors when every season has them (js/team-colors.js); otherwise
    // the usual cyan/pink line.
    var tc = tsTeamSelect.value && window.TeamColors ? TeamColors.chartLine("EURO", tsTeamSelect.value, rows, px, py, zeroY, H) : null;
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

    tsChart.innerHTML =
      '<defs><linearGradient id="lineGrad" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="' + H + '">' +
      '<stop offset="' + (zeroY / H - 0.0001).toFixed(4) + '" stop-color="var(--accent)"/>' +
      '<stop offset="' + (zeroY / H + 0.0001).toFixed(4) + '" stop-color="var(--accent-2)"/></linearGradient>' + (tc ? tc.defs : "") + "</defs>" +
      contextLines +
      '<line x1="10" y1="' + zeroY.toFixed(1) + '" x2="' + (W - 10).toFixed(1) + '" y2="' + zeroY.toFixed(1) + '" stroke="var(--muted)" stroke-width="1" stroke-dasharray="4,3"/>' +
      '<line x1="10" y1="' + (CBOT + 2) + '" x2="' + (W - 10).toFixed(1) + '" y2="' + (CBOT + 2) + '" stroke="var(--muted)" stroke-width="1"/>' +
      ticks.join("") + xlabels.join("") +
      (tc ? tc.lines : '<polyline points="' + points + '" fill="none" stroke="url(#lineGrad)" stroke-width="2.5" stroke-linejoin="round"/>') +
      clipMarks.join("");
  }

  tsTeamSelect.addEventListener("change", function () { loadTeam(tsTeamSelect.value).then(function () { writeUrl(); }); });
  tsSeasonSelect.addEventListener("change", function () { renderTeamTable(); writeUrl(); });
  tsDateTypeSelect.addEventListener("change", function () { renderTeamTable(); writeUrl(); });

  // ═══════════════════════════════ League Winners ═══════════════════════════════

  var historyTableWrap = document.getElementById("historyTableWrap");

  function loadChampions() {
    return fetch(BASE + "/champions.json")
      .then(function (r) { return r.json(); })
      .then(function (data) {
        state.championsData = data;
        renderLeagueHistory(state.historyComp);
      })
      .catch(function () {
        historyTableWrap.innerHTML = '<p class="sport-error">Could not load league history</p>';
      });
  }

  function renderLeagueHistory(league) {
    if (!state.championsData || !league) return;
    var entries = state.championsData[league] || [];
    if (!entries.length) {
      historyTableWrap.innerHTML = '<p class="sport-loading">No data for this competition</p>';
      return;
    }

    var isCup = league === "Champions League" || league === "Europa League";

    function honorBadges(t) {
      var bits = [];
      var lg = LEAGUE_SHORT[t.league] || "League";
      var cupLabel = CUP_SHORT[t.league] || "Cup";
      // Treble call-out only makes sense on the league pages (the team won
      // league + CL + cup) - the CL/EL pages already imply CL.
      var isTreble = t.domestic_finish === "Champion" && t.cl_finish === "Champion" && t.domestic_cup_finish === "Champion";
      if (isTreble && !isCup) bits.push('<span class="finish-badge finish-treble">TREBLE 👑</span>');
      if (isCup) {
        if (t.domestic_finish === "Champion") bits.push('<span class="finish-badge finish-champion">' + lg + " 🏆</span>");
        if (t.domestic_finish === "Runner-Up") bits.push('<span class="finish-badge finish-runner">' + lg + " 🥈</span>");
        if (t.domestic_cup_finish === "Champion") bits.push('<span class="finish-badge finish-champion">' + cupLabel + " 🏆</span>");
        if (t.domestic_cup_finish === "Runner-Up") bits.push('<span class="finish-badge finish-runner">' + cupLabel + " 🥈</span>");
      } else {
        if (t.cl_finish === "Champion") bits.push('<span class="finish-badge finish-champion">CL 🏆</span>');
        if (t.cl_finish === "Runner-Up") bits.push('<span class="finish-badge finish-runner">CL 🥈</span>');
        if (t.el_finish === "Champion") bits.push('<span class="finish-badge finish-champion">EL 🏆</span>');
        if (t.el_finish === "Runner-Up") bits.push('<span class="finish-badge finish-runner">EL 🥈</span>');
        if (t.domestic_cup_finish === "Champion") bits.push('<span class="finish-badge finish-champion">' + cupLabel + " 🏆</span>");
        if (t.domestic_cup_finish === "Runner-Up") bits.push('<span class="finish-badge finish-runner">' + cupLabel + " 🥈</span>");
      }
      return bits.join(" ");
    }

    function teamCell(t, bg, season) {
      if (!t) return '<td class="' + bg + '" colspan="5">-</td>';
      var honors = honorBadges(t);
      var rating = t.rating != null ? t.rating.toFixed(2) : "-";
      var ovrRank = t.rank != null ? String(t.rank) : "-";
      var lgRank = t.lg_rank != null ? String(t.lg_rank) : "-";
      var slug = state.nameToSlug[t.team];
      var cellInner = t.team + (honors ? " " + honors : "");
      var teamTd = slug
        ? '<td class="' + bg + ' team-cell linked" data-team-slug="' + slug + '" data-season="' + season + '" style="white-space:nowrap">' + cellInner + "</td>"
        : '<td class="' + bg + ' team-cell" style="white-space:nowrap">' + cellInner + "</td>";
      return (
        teamTd +
        '<td class="' + bg + ' col-hide-mobile" style="font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--muted);font-size:0.85em;text-align:center">' + ovrRank + "</td>" +
        '<td class="' + bg + ' col-hide-mobile" style="font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--muted);font-size:0.85em;text-align:center">' + lgRank + "</td>" +
        '<td class="' + bg + ' rating-cell">' + rating + "</td>" +
        '<td class="' + bg + ' col-hide-mobile col-record">' + fmtRecord(t.record, t.league, season) + "</td>"
      );
    }

    // Carry through the source pill only when it's a domestic league. UEFA
    // cups don't map to a Standings filter.
    var targetLg = isCup ? "" : league;
    updateDisruptedNote("historyDisrupted", entries.map(function (e) { return e.season; }));
    var rows = entries.map(function (e) {
      var divCell = isCup && e.final_score
        ? '<td class="divider-col" style="width:3.4rem">' + e.final_score + "</td>"
        : '<td class="divider-col"></td>';
      return (
        "<tr>" +
        '<td class="season-cell linked" data-season-link="' + e.season + '" data-target-league="' + targetLg + '">' + e.season + seasonTag(e.season) + "</td>" +
        teamCell(e.champion, "col-champ", e.season) +
        divCell +
        teamCell(e.runner_up, "col-ru", e.season) +
        "</tr>"
      );
    }).join("");

    var dividerHeader = isCup
      ? '<th class="divider-col" style="width:3.4rem">Score</th>'
      : '<th class="divider-col"></th>';

    var note = league === "Europa League"
      ? '<p class="sport-note">Known as the UEFA Cup before the 2009-10 rebrand</p>'
      : "";

    historyTableWrap.innerHTML =
      note +
      '<table class="sport-table"><thead><tr>' +
      '<th style="text-align:center">Season</th>' +
      '<th class="col-champ">Champion</th>' +
      '<th class="col-champ col-hide-mobile col-rank">OVR #</th>' +
      '<th class="col-champ col-hide-mobile col-rank">LG #</th>' +
      '<th class="col-champ">Rating</th>' +
      '<th class="col-champ col-hide-mobile col-record">League W-D-L (Pts)</th>' +
      dividerHeader +
      '<th class="col-ru">Runner-Up</th>' +
      '<th class="col-ru col-hide-mobile col-rank">OVR #</th>' +
      '<th class="col-ru col-hide-mobile col-rank">LG #</th>' +
      '<th class="col-ru">Rating</th>' +
      '<th class="col-ru col-hide-mobile col-record">League W-D-L (Pts)</th>' +
      "</tr></thead><tbody>" + rows + "</tbody></table>";
    attachLinks(historyTableWrap);
  }

  var onHistoryPick = function (v) { state.historyComp = v; renderLeagueHistory(v); writeUrl(); };
  buildPillsFromOpts("historyDomesticPills", LEAGUE_OPTIONS, state.historyComp, onHistoryPick, ["historyUefaPills"]);
  buildPillsFromOpts("historyUefaPills", UEFA_OPTIONS, state.historyComp, onHistoryPick, ["historyDomesticPills"]);

  // ═══════════════════════════════ GOAT Table ═══════════════════════════════

  var goatTableWrap = document.getElementById("goatTableWrap");
  var GOAT_METRIC_FILE = { overall: "goat_teams.json", offense: "goat_teams_o.json", defense: "goat_teams_d.json" };
  var GOAT_METRICS = [
    { field: "rating", label: "Rating", title: "" },
    { field: "rating_o", label: "OFF", title: "Attacking strength: goals scored vs an average opponent. Sums with Defense to Rating." },
    { field: "rating_d", label: "DEF", title: "Defending strength: goals prevented vs an average opponent. Sums with Offense to Rating." },
  ];
  var GOAT_FIELD = { overall: "rating", offense: "rating_o", defense: "rating_d" };

  function loadGoat() {
    if (state.goatCache[state.goatMetric]) { state.goatData = state.goatCache[state.goatMetric]; renderGoat(); return; }
    return fetch(BASE + "/" + GOAT_METRIC_FILE[state.goatMetric])
      .then(function (r) { return r.json(); })
      .then(function (data) {
        state.goatCache[state.goatMetric] = data;
        state.goatData = data;
        renderGoat();
      })
      .catch(function () {
        goatTableWrap.innerHTML = '<p class="sport-error">Could not load GOAT table</p>';
      });
  }

  function renderGoat() {
    if (!state.goatData) return;
    var teams = state.goatLeague === "all" ? state.goatData : state.goatData.filter(function (t) { return t.league === state.goatLeague; });

    var activeField = GOAT_FIELD[state.goatMetric];
    var barSc = barScale(teams.map(function (t) { return t[activeField]; }));
    updateDisruptedNote("goatDisrupted", teams.map(function (t) { return t.season; }));
    var rows = teams.map(function (t) {
      var slug = state.nameToSlug[t.team];
      var teamTd = slug
        ? '<td class="team-cell linked" data-team-slug="' + slug + '" data-season="' + t.season + '">' + t.team + "</td>"
        : '<td class="team-cell">' + t.team + "</td>";
      var targetLg = (state.goatLeague !== "all" ? state.goatLeague : t.league) || "";
      var metricCells = GOAT_METRICS.map(function (m) {
        return m.field === activeField
          ? '<td class="col-od">' + ratingBar(t[m.field], barSc) + "</td>"
          : '<td class="rating-cell col-od col-hide-mobile">' + fmtOD(t[m.field], null) + "</td>";
      }).join("");
      return (
        "<tr>" +
        '<td class="col-rank">' + t.rank + "</td>" +
        '<td class="season-cell linked" data-season-link="' + t.season + '" data-target-league="' + targetLg + '" style="text-align:center">' + t.season + seasonTag(t.season) + "</td>" +
        teamTd +
        "<td>" + leagueBadge(t.league, t.domestic_finish) + "</td>" +
        '<td class="col-hide-mobile col-record">' + fmtRecord(t.record, t.league, t.season) + "</td>" +
        metricCells +
        '<td class="col-hide-mobile" style="font-size:11px">' + finishBadge(t.domestic_finish, t.cl_finish, t.el_finish, t.league, t.domestic_cup_finish) + "</td>" +
        "</tr>"
      );
    }).join("");

    var metricHeaders = GOAT_METRICS.map(function (m) {
      return '<th class="col-od' + (m.field === activeField ? "" : " col-hide-mobile") + '"' + (m.title ? ' title="' + m.title + '"' : "") + ">" + m.label + "</th>";
    }).join("");

    goatTableWrap.innerHTML =
      '<table class="sport-table"><thead><tr>' +
      '<th style="text-align:center">All time rank</th>' +
      '<th style="text-align:center">Season</th>' +
      "<th>Club</th><th>League</th>" +
      '<th class="col-hide-mobile col-record">League W-D-L (Pts)</th>' +
      metricHeaders +
      '<th class="col-hide-mobile">Honors</th>' +
      "</tr></thead><tbody>" + rows + "</tbody></table>";
    attachLinks(goatTableWrap);
  }

  buildLeaguePills("goatLeaguePills", true, state.goatLeague, function (v) { state.goatLeague = v; renderGoat(); writeUrl(); });
  buildPillsFromOpts("goatMetricPills", [
    { value: "overall", label: "Rating (overall)" },
    { value: "offense", label: "Offense only" },
    { value: "defense", label: "Defense only" },
  ], state.goatMetric, function (v) { state.goatMetric = v; Promise.resolve(loadGoat()).then(function () { writeUrl(); }); });

  // ═══════════════════════════════ Daily Matchups ═══════════════════════════
  // COBI's Daily Matchups (sports-mls.js) for the Big-5 leagues and the
  // Champions League: league pills like Standings ("All Leagues" = the five
  // leagues; the CL on its own pill), title / relegation / CL-qualification
  // stakes for league matches, CL-winner stakes for CL matches.

  var dmNav = document.getElementById("zdDmNav");
  var dmNote = document.getElementById("dmNote");
  var dmSeasonSelect = document.getElementById("dmSeasonSelect");
  var dmDaySelect = document.getElementById("dmDaySelect");
  var dmSortPills = document.getElementById("dmSortPills");
  var dmStamp = document.getElementById("dmStamp");
  var dmWrap = document.getElementById("dmWrap");
  state.dmSeasons = {};
  state.dmLeague = "all";
  var DM_LEAGUE_OPTS = [{ value: "all", label: "All Leagues" }].concat(LEAGUE_OPTIONS, [UEFA_OPTIONS[0]]);
  function dmInLeague(g) { return state.dmLeague === "all" ? g.league !== "Champions League" : g.league === state.dmLeague; }
  function dmDays(d) {
    return d.days.map(function (x) { return { date: x.date, games: x.games.filter(dmInLeague) }; })
      .filter(function (x) { return x.games.length; });
  }
  function onDmLeague(v) {
    state.dmLeague = v;
    if (state.dmSeasons[state.dmSeason]) fillDmDays(state.dmSeasons[state.dmSeason], dmDaySelect.value);
    writeUrl();
  }
  state.dmSort = "juice";
  try { if (localStorage.getItem("zidaneDmSort") === "kickoff") state.dmSort = "kickoff"; } catch (e) {}
  function syncDmSortPills() {
    dmSortPills.querySelectorAll(".pill").forEach(function (p) { p.classList.toggle("active", p.dataset.dmsort === state.dmSort); });
  }
  syncDmSortPills();
  dmSortPills.addEventListener("click", function (e) {
    var btn = e.target.closest(".pill");
    if (!btn || btn.dataset.dmsort === state.dmSort) return;
    state.dmSort = btn.dataset.dmsort;
    try { localStorage.setItem("zidaneDmSort", state.dmSort); } catch (err) {}
    syncDmSortPills();
    renderDailyMatchups();
    writeUrl();
  });

  var DM_QUALITY_TITLE = "How good and how even the matchup is: both clubs' ratings and how close ZIDANE has the match. 0-100, ranked against every match.";
  var DM_STAKES_TITLE = "How much the result swings both clubs' title, relegation, and Champions League odds. 0-100, ranked against every match.";
  var DM_JUICE_TITLE = "Quality and Stakes combined (their geometric mean). A match needs both to score high.";

  // Short club names in the matchup, line, and result (three stakes columns
  // leave no room for full names): the name a club goes by where it's well
  // known (Man City, Bayern, PSG), else the name without its club-form tags
  // and founding year ("AS Roma" -> Roma, "1. FSV Mainz 05" -> Mainz).
  var DM_SHORT = {
    "Manchester City FC": "Man City", "Manchester United FC": "Man United", "Tottenham Hotspur FC": "Tottenham",
    "Brighton & Hove Albion FC": "Brighton", "Wolverhampton Wanderers FC": "Wolves", "Nottingham Forest FC": "Nott'm Forest",
    "West Ham United FC": "West Ham", "Newcastle United FC": "Newcastle", "Sheffield Wednesday FC": "Sheffield Wed",
    "Sheffield United FC": "Sheffield Utd", "Queens Park Rangers FC": "QPR", "West Bromwich Albion FC": "West Brom",
    "Huddersfield Town AFC": "Huddersfield", "Leicester City FC": "Leicester", "Crystal Palace FC": "Palace",
    "FC Bayern München": "Bayern", "Bayer 04 Leverkusen": "Leverkusen", "Borussia Mönchengladbach": "Gladbach",
    "Borussia Dortmund": "Dortmund", "Eintracht Frankfurt": "Frankfurt", "TSG 1899 Hoffenheim": "Hoffenheim",
    "Paris Saint-Germain FC": "PSG", "Olympique de Marseille": "Marseille", "Olympique Lyonnais": "Lyon",
    "OGC Nice": "Nice", "Racing Club de Lens": "Lens", "Stade Rennais FC 1901": "Rennes", "Stade Brestois 29": "Brest",
    "FC Internazionale Milano": "Inter", "Club Atlético de Madrid": "Atlético", "Real Betis Balompié": "Betis",
    "RCD Espanyol de Barcelona": "Espanyol", "Deportivo de La Coruña": "Deportivo", "Real Sociedad de Fútbol": "Real Sociedad",
    "Athletic Club de Bilbao": "Athletic Club", "Rayo Vallecano de Madrid": "Rayo Vallecano", "RC Celta de Vigo": "Celta",
    "Sporting Clube de Portugal": "Sporting CP", "Sport Lisboa e Benfica": "Benfica",
    "US Città di Palermo": "Palermo",
  };
  var DM_TAG = /^(1\. FC|1\. FSV|FC|AFC|CF|AC|ACF|AS|US|SS|SSC|SC|SV|VfB|VfL|SpVgg|RC|RCD|CD|UD|SD|OGC|Club) /;
  function dmNick(name) {
    if (DM_SHORT[name]) return DM_SHORT[name];
    var n = name;
    for (var i = 0; i < 2; i++) n = n.replace(DM_TAG, "").replace(/^\d{2,4} /, "");
    n = n.replace(/ (FC|AFC|CF|SC|BC|CFC|Calcio|\d{2,4})$/, "").replace(/ (FC|AFC|CF|Calcio|\d{2,4})$/, "");
    return n || name;
  }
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
  // Kickoff in the viewer's own time zone (data is UTC).
  function dmTipoff(g) {
    if (!g.kickoff) return "";
    return new Date(g.kickoff).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZoneName: "short" });
  }
  // Playoff matches: the round, and where a best-of-three stands.
  function dmSeries(g) {
    var s = g.series;
    if (!s) return "";
    if (s.kind !== "bo3") return s.round;
    var h = s.home_wins, a = s.away_wins;
    var game = s.round + ", Game " + (h + a + 1);
    if (h === a) return game + (h ? ", series tied " + h + "-" + a : "");
    var leader = dmNick(h > a ? dmShown(g, "home") : dmShown(g, "away"));
    // Plural nicknames take "lead" (Brewers lead), the rest "leads" (Heat leads).
    return game + ", " + leader + (/s$/.test(leader) ? " lead " : " leads ") + Math.max(h, a) + "-" + Math.min(h, a);
  }
  function dmKickLine(g) {
    return [dmSeries(g), dmTipoff(g)].filter(Boolean).join(" · ");
  }
  // The pick: the most likely of home win, draw, away win.
  function dmPick(g) {
    var d = g.p_draw == null ? -1 : g.p_draw;
    if (d > g.p_home && d > g.p_away) return { side: "draw", team: "Draw", p: d };
    var home = g.p_home >= g.p_away;
    return { side: home ? "home" : "away", team: home ? dmShown(g, "home") : dmShown(g, "away"), p: home ? g.p_home : g.p_away, home: home };
  }
  function dmLine(g) {
    if (Math.abs(g.line) < 0.125) return "Pick'em";
    return dmNick(g.line > 0 ? dmShown(g, "home") : dmShown(g, "away")) + " by " + Math.abs(g.line);
  }
  function dmOutcome(g) {
    var r = g.result;
    if (!r) return null;
    if (r.home > r.away || r.pens === "home") return "home";
    if (r.away > r.home || r.pens === "away") return "away";
    return "draw";
  }
  function dmCorrect(g) {
    var o = dmOutcome(g);
    return o == null ? null : dmPick(g).side === o;
  }
  // Points per match from a W-D-L record.
  function dmPctOf(rec) {
    var m = rec.match(/^(\d+)-(\d+)-(\d+)$/);
    if (!m) return 0;
    var w = +m[1], d = +m[2], l = +m[3];
    return w + d + l ? (3 * w + d) / (w + d + l) : 0;
  }

  function loadDailyMatchups() {
    return fetch(BASE + "/daily_matchups/index.json")
      .then(function (r) { return r.json(); })
      .then(function (idx) {
        if (!idx.seasons || !idx.seasons.length) return;
        state.dmIndex = idx;
        dmNav.hidden = false;
        dmSeasonSelect.innerHTML = idx.seasons.map(function (y) { return '<option value="' + y + '">' + y + "</option>"; }).join("");
        dmSeasonSelect.onchange = function () { loadDmSeason(dmSeasonSelect.value).then(function () { writeUrl(); }); };
        buildPillsFromOpts("dmLeaguePills", DM_LEAGUE_OPTS, state.dmLeague, onDmLeague);
        dmDaySelect.onchange = function () { renderDailyMatchups(); writeUrl(); };
        return loadDmSeason(idx.seasons[0]);
      })
      .catch(function () {});
  }

  // Default day: today if there are matches, else the latest day on or
  // before today, else (preseason) the first day.
  function dmDefaultDay(d) {
    var now = new Date();
    var today = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0") + "-" + String(now.getDate()).padStart(2, "0");
    var days = dmDays(d);
    if (!days.length) return null;
    var pick = days[0].date;
    days.forEach(function (x) { if (x.date <= today) pick = x.date; });
    return pick;
  }

  function loadDmSeason(season) {
    var have = state.dmSeasons[season];
    var p = have ? Promise.resolve(have) : fetch(BASE + "/daily_matchups/" + season + ".json").then(function (r) { return r.json(); });
    return p.then(function (d) {
      state.dmSeasons[season] = d;
      state.dmSeason = season;
      dmSeasonSelect.value = String(season);
      fillDmDays(d, null);
    });
  }

  // Day dropdown (ISO dates, newest first): only days with a match for the
  // league pill. Keeps the chosen day when it still has one.
  function fillDmDays(d, keep) {
    var days = dmDays(d);
    dmDaySelect.innerHTML = days.slice().reverse().map(function (x) {
      return '<option value="' + x.date + '">' + x.date + "</option>";
    }).join("");
    if (keep && U.hasOption(dmDaySelect, keep)) dmDaySelect.value = keep;
    else if (days.length) dmDaySelect.value = dmDefaultDay(d);
    renderDailyMatchups();
  }


  // name = canonical (links), shown = the era's name.
  function dmTeamLink(name, shown, season) {
    var slug = state.nameToSlug[name];
    return slug ? '<span class="team-link linked" data-team-slug="' + slug + '" data-season="' + season + '">' + shown + "</span>" : shown;
  }
  function dmShown(g, side) { return g[side + "_display"] || g[side]; }

  // The pick column: each club's chance to win (away, home) and the draw's,
  // the pick (the most likely) in bold.
  function dmWinLines(g) {
    var side = dmPick(g).side;
    function line(key, label) {
      return '<div class="wm-stake' + (key === side ? " wm-juice" : key === "draw" ? " wm-dim" : "") + '">' + label + "</div>";
    }
    return line("away", dmPct(g.p_away)) + line("home", dmPct(g.p_home)) +
      (g.p_draw == null ? "" : line("draw", "Draw " + dmPct(g.p_draw)));
  }

  function dmResult(g) {
    if (!g.result) return '<span class="wm-dim">-</span>';
    var ok = dmCorrect(g);
    var mark = ok == null ? "&nbsp;" : (ok ? '<span class="wc-w">&#10003;</span>' : '<span class="wc-l">&#10007;</span>');
    var o = dmOutcome(g);
    var pens = g.result.pens ? ' <span class="wm-dim">(pens)</span>' : "";
    function wdl(side) {
      if (o === "draw") return ' <span class="wm-dim">D</span>';
      return o === side ? ' <span class="wc-w">W</span>' + pens : ' <span class="wc-l">L</span>';
    }
    return "<div>" + dmNick(dmShown(g, "away")) + " " + g.result.away + wdl("away") + "</div>" +
      "<div>" + dmNick(dmShown(g, "home")) + " " + g.result.home + wdl("home") + "</div>" +
      (dmKickLine(g) ? '<div class="wm-mark-line sub-line-italic">' + mark + "</div>" : "");
  }

  function renderDailyMatchups() {
    var d = state.dmSeasons[state.dmSeason];
    if (!d) return;
    var date = dmDaySelect.value;
    var day = dmDays(d).filter(function (x) { return x.date === date; })[0];
    if (!day) { dmWrap.innerHTML = '<p class="sport-note">No matches</p>'; dmStamp.innerHTML = ""; return; }
    var ps = false;
    var isCl = state.dmLeague === "Champions League";
    var showQual = !isCl && day.games.some(function (g) { return g.stakes.home.qual_win != null; });
    dmNote.textContent = "Win, draw, and loss probabilities, line, and O/U for every match from ZIDANE's ratings going into the day. " +
      "Stakes show each club's title, relegation, and Champions League odds with a win and with a loss.";

    // ZIDANE's record picking results: this day, and the season through it.
    function tally(days) {
      var w = 0, l = 0;
      days.forEach(function (x) { x.games.forEach(function (g) { var c = dmCorrect(g); if (c === true) w++; else if (c === false) l++; }); });
      return [w, l];
    }
    var thisDay = tally([day]);
    var season = tally(dmDays(d).filter(function (x) { return x.date <= date; }));
    var stamp = '<span class="wc-md-label">ZIDANE pick record</span>';
    // Broadest first: the season (for the league pill), then this day.
    if (season[0] + season[1]) stamp += '<span class="wc-result">' + d.season + " season <b>" + season[0] + "-" + season[1] + "</b></span>";
    if (thisDay[0] + thisDay[1]) stamp += '<span class="wc-result">' + dmDayLabel(date) + " <b>" + thisDay[0] + "-" + thisDay[1] + "</b></span>";
    dmStamp.innerHTML = stamp;

    var byJuice = function (a, b) { return (b.juice == null ? -1 : b.juice) - (a.juice == null ? -1 : a.juice); };
    var games = day.games.slice().sort(byJuice);

    // Markers: the match of the day (top Juice) and upset-watch picks
    // (ZIDANE favors the club with fewer points per match). Set before any re-sort
    // so both sorts mark the same matches.
    var gotn = games[0] && games[0].juice != null ? games[0] : null;
    if (state.dmSort === "kickoff") {
      games.sort(function (a, b) {
        var ka = a.kickoff || "", kb = b.kickoff || "";
        return ka < kb ? -1 : ka > kb ? 1 : byJuice(a, b);
      });
    }
    function isUpset(g) {
      if (ps) return false;
      var pk = dmPick(g);
      if (pk.side === "draw") return false;
      return dmPctOf(pk.home ? g.home_record : g.away_record) < dmPctOf(pk.home ? g.away_record : g.home_record);
    }
    var nUpset = games.filter(isUpset).length;
    dmStamp.innerHTML += (gotn ? '<span class="wm-legend">&#11088; Match of the day</span>' : "") +
      (nUpset ? '<span class="wm-legend" title="ZIDANE favors the club with fewer points per match">&#9889; Upset watch</span>' : "");

    function num(v) { return v == null ? '<span class="wm-dim">-</span>' : v; }
    function wdlCell(g, key) {
      var sep = ' <span class="wm-dim">/</span> ';
      return ["away", "home"].map(function (side) {
        var s = g.stakes[side];
        if (s[key + "_win"] == null) return side === "away" ? '<span class="wm-dim">-</span>' : "";
        return '<div class="wm-stake">' + dmPct(s[key + "_win"]) + sep + dmPct(s[key + "_loss"]) + "</div>";
      }).join("");
    }
    var rows = games.map(function (g) {
      var mark = (g === gotn ? "&#11088;" : "") + (isUpset(g) ? "&#9889;" : "");
      var kick = dmKickLine(g);
      return '<tr' + (g === gotn ? ' class="wm-gotw"' : "") + ">" +
        '<td class="wm-mark">' + mark + "</td>" +
        '<td class="wm-matchup"><div><span class="wm-at"></span><span class="wm-rank">' + (g.away_rank || "") + "</span>" + dmTeamLink(g.away, dmNick(dmShown(g, "away")), d.season) + ' <span class="wm-dim">' + g.away_record + "</span></div>" +
        '<div><span class="wm-at">@</span><span class="wm-rank">' + (g.home_rank || "") + "</span>" + dmTeamLink(g.home, dmNick(dmShown(g, "home")), d.season) + ' <span class="wm-dim">' + g.home_record + "</span></div>" +
          (kick ? '<div class="wm-kick sub-line-italic">' + kick + "</div>" : "") + "</td>" +
        '<td class="col-od col-hide-mobile">' + num(g.quality) + "</td>" +
        '<td class="col-od col-hide-mobile">' + num(g.stakes_score) + "</td>" +
        '<td class="col-od wm-juice">' + num(g.juice) + "</td>" +
        "<td>" + dmWinLines(g) + "</td>" +
        '<td class="col-hide-mobile">' + dmLine(g) + "</td>" +
        '<td class="col-od col-hide-mobile">' + (g.total != null ? g.total.toFixed(1) : "-") + "</td>" +
        (isCl ? "<td>" + wdlCell(g, "cl") + "</td>" :
          "<td>" + wdlCell(g, "title") + "</td>" + '<td class="col-hide-mobile">' + wdlCell(g, "releg") + "</td>" +
          (showQual ? '<td class="col-hide-mobile">' + wdlCell(g, "qual") + "</td>" : "")) +
        '<td class="wm-result">' + dmResult(g) + "</td>" +
        "</tr>";
    }).join("");
    dmWrap.innerHTML =
      '<table class="sport-table wm-table"><thead><tr>' +
      '<th class="wm-mark"></th>' + "<th>Matchup</th>" +
      '<th class="col-od col-hide-mobile" title="' + DM_QUALITY_TITLE + '">Quality</th>' +
      '<th class="col-od col-hide-mobile" title="' + DM_STAKES_TITLE + '">Stakes</th>' +
      '<th class="col-od" title="' + DM_JUICE_TITLE + '">Juice</th>' +
      '<th title="Each club\'s chance to win, and the chance of a draw. The pick, the most likely, in bold.">ZIDANE pick</th>' +
      '<th class="col-hide-mobile">ZIDANE Line</th><th class="col-od col-hide-mobile">ZIDANE O/U</th>' +
      (isCl ? '<th title="Champions League winner odds with a win / with a loss">CL Win Odds (W/L)</th>' :
        '<th title="League title odds with a win / with a loss">Title Odds (W/L)</th>' +
        '<th class="col-hide-mobile" title="Relegation odds with a win / with a loss">Rel Odds (W/L)</th>' +
        (showQual ? '<th class="col-hide-mobile" title="Champions League qualification odds with a win / with a loss">CL Qual Odds (W/L)</th>' : "")) +
      "<th>Result</th></tr></thead><tbody>" + rows + "</tbody></table>";
    attachLinks(dmWrap);
  }

  // ═══════════════════════════════ Rivalries ══════════════════════════════
  // Port of the MLS page's Rivalries (sports-mls.js), Euro terms: every competition,
  // knockout ties (European and domestic cups) in place of playoff series; matches,
  // draws (W-D-L), series won by the club that went through (two legs or penalties). Every pair of
  // franchises that has met (rivalries/index.json), plus one page per pair:
  // the series, each team's side of it, every game with the Daily Matchups
  // numbers going in. NBA differences: playoff meetings are series (by
  // round), regular-season games are labeled by date, seasons read 2023-24.

  var rvNav = document.getElementById("zdRvNav");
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
  var RV_ZEIT_TITLE = "Recent meetings, knockout ties, Champions League semifinals and finals, Europa League and domestic cup finals, Juice";
  var RV_LEG_TITLE = "All-time meetings, knockout ties, Champions League semifinals and finals, Europa League and domestic cup finals, series balance";
  var RV_ADJ_TITLE = function (m) { return "Average " + m + " of their meetings, recent seasons weighted more"; };
  var RV_HIGH_TITLE = function () { return "Meetings at 80 or more, last 30 seasons"; };
  function rvNum(v) { return v == null ? '<span class="wm-dim">-</span>' : Math.round(v); }

  function rvName(team) { return state.rvCurrent[team] || team; }
  function rvNick(team) { return dmNick(rvName(team)); }
  // "Packers 22-17" from the leader's side; "Tied 18-18" when even.
  function rvLead(p, aw, bw, t) {
    var tie = t ? "-" + t : "";
    // Series won/lost (playoff rounds can't be drawn): W-L.
    if (aw === bw) return "Tied " + aw + "-" + bw;
    return aw > bw ? rvNick(p.a) + " " + aw + "-" + bw : rvNick(p.b) + " " + bw + "-" + aw;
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
    if (aw === bw) return '<div class="od-val">Tied</div><div class="od-rank">' + rvWDL(aw, bw, t) + "</div>";
    var lead = aw > bw;
    return '<div class="od-val">' + rvNick(lead ? p.a : p.b) + '</div><div class="od-rank">' + (lead ? rvWDL(aw, bw, t) : rvWDL(bw, aw, t)) + "</div>";
  }
  function rvSeasonLabel(y) { y = parseInt(y, 10); return y + "-" + String(y + 1).slice(-2); }   // 2025 -> "2025-26"
  function rvSKey(y) { return rvSeasonLabel(y); }   // team files key seasons "2025-26"
  var RV_ROUND = {};   // round names come whole in the data ("Champions League Semifinal")
  // Soccer records read W-D-L.
  function rvWDL(w, l, d) { return w + "-" + (d || 0) + "-" + l; }
  // A playoff game's round, or a regular-season game's date (M/D).
  // Odds with a win / with a loss for both clubs (league title in league
  // matches, Champions League win in CL matches); "-" when the match has none.
  function rvStake(g, key) {
    if (!g.stakes || !g.stakes.home || g.stakes.home[key + "_win"] == null) return '<span class="wm-dim">-</span>';
    var sep = ' <span class="wm-dim">/</span> ';
    return ["away", "home"].map(function (side) {
      var st = g.stakes[side];
      return '<div class="wm-stake">' + dmPct(st[key + "_win"]) + sep + dmPct(st[key + "_loss"]) + "</div>";
    }).join("");
  }
  // Knockouts by round ("Champions League Semifinal"); other meetings by
  // competition ("La Liga", "Champions League" group/league phase).
  function rvMeetLabel(m) {
    if (m.round) return m.round;
    if (m.comp) return m.comp;
    var p = m.date.split("-");
    return (+p[1]) + "/" + (+p[2]);
  }
  // Short form for tight cells (Last Meeting): "CL QF", "FA Cup Final".
  var RV_COMP_SHORT = { "Champions League": "CL", "Europa League": "EL", "Conference League": "UECL" };
  var RV_ROUND_SHORT = { Semifinal: "SF", Quarterfinal: "QF", "Round of 16": "R16", "Earlier round": "KO", "Knockout round": "KO" };
  function rvMeetShort(m) {
    var full = rvMeetLabel(m);
    Object.keys(RV_COMP_SHORT).forEach(function (c) { if (full.indexOf(c) === 0) full = RV_COMP_SHORT[c] + full.slice(c.length); });
    Object.keys(RV_ROUND_SHORT).forEach(function (r) { full = full.replace(new RegExp(" " + r + "$"), " " + RV_ROUND_SHORT[r]); });
    return full;
  }
  function rvOrd(m) { return Date.parse(m.date); }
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
    return '<div class="od-val">' + (w ? rvNick(w) + " " + sc : "Draw " + sc) + '</div><div class="od-rank">' +
      rvSeasonLabel(x.season) + " " + rvMeetShort(x) + "</div>";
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
    { key: "games", label: "Matches", cls: "col-od rv-hide-720", val: function (p) { return p.games; }, html: function (p) { return p.games + '<div class="od-rank">' + p.first + "-" + p.last + "</div>"; } },
    { key: "series", label: "Series", cls: "col-od rv-series", title: "Series leader and record", val: function (p) { return p.balance; }, html: function (p) { return rvLead2(p, p.a_w, p.b_w, p.ties); } },
    { key: "ps", label: "Knockouts", title: "Knockout ties in European competition and domestic cups", cls: "col-od", val: function (p) { return p.ps_games; }, html: function (p) { return rvCount(p.ps_games, p.ps_record, p); } },
    { key: "sb", label: "CL Finals", title: "Champions League finals", cls: "col-od rv-hide-720", val: function (p) { return p.sb_games; }, html: function (p) { return rvCount(p.sb_games, p.sb_record, p); } },
    { key: "quality", label: "Quality", cls: "col-od col-hide-narrow", title: RV_ADJ_TITLE("Quality"), val: function (p) { return p.quality_adj; }, html: function (p) { return rvNum(p.quality_adj); } },
    { key: "stakes", label: "Stakes", cls: "col-od col-hide-narrow", title: RV_ADJ_TITLE("Stakes"), val: function (p) { return p.stakes_adj; }, html: function (p) { return rvNum(p.stakes_adj); } },
    { key: "juice", label: "Juice", cls: "col-od col-hide-narrow", title: RV_ADJ_TITLE("Juice"), val: function (p) { return p.juice_adj; }, html: function (p) { return rvNum(p.juice_adj); } },
    { key: "qhigh", label: "Quality 80+", cls: "col-od col-hide-wide", title: RV_HIGH_TITLE("Quality"), val: function (p) { return p.quality_high; }, html: function (p) { return p.quality_high; } },
    { key: "shigh", label: "Stakes 80+", cls: "col-od col-hide-wide", title: RV_HIGH_TITLE("Stakes"), val: function (p) { return p.stakes_high; }, html: function (p) { return p.stakes_high; } },
    { key: "jhigh", label: "Juice 80+", cls: "col-od col-hide-wide", title: RV_HIGH_TITLE("Juice"), val: function (p) { return p.juice_high; }, html: function (p) { return p.juice_high; } },
    { key: "close", label: "One-Goal", cls: "col-od col-hide-wide", title: "Matches decided by 1 goal", val: function (p) { return p.one_score; }, html: function (p) { return Math.round(p.one_score * 100) + "%"; } },
    { key: "streak", label: "Streak", cls: "col-od col-hide-tablet", val: function (p) { return p.streak.n; }, html: rvStreak },
    { key: "last", label: "Last Meeting", cls: "col-od col-hide-tablet", val: function (p) { return rvOrd(p.last_meeting); }, html: rvLast },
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
  // League filter: pairs that met in that league in the 30-season window
  // (cross-border pairs show under All leagues).
  var rvLeaguePills = document.getElementById("rvLeaguePills");
  var RV_LEAGUE_OPTS = [{ value: "all", label: "All Leagues" }].concat(LEAGUE_OPTIONS);
  state.rvLeague = "all";
  function rvBuildLeaguePills() {
    buildPillsFromOpts("rvLeaguePills", RV_LEAGUE_OPTS, state.rvLeague, function (v) { state.rvLeague = v; renderRivalries(); writeUrl(); });
  }
  rvBuildLeaguePills();
  state.rvSeasonDocs = {};
  function rvUseSeason(doc) {
    state.rvSeason = doc.season;
    state.rvRows = doc.pairs;
    state.rvCurrent = {};
    state.rvBySlug = {};
    doc.pairs.forEach(function (p) {
      state.rvCurrent[p.a] = p.current_names ? p.current_names[0] : p.a;
      state.rvCurrent[p.b] = p.current_names ? p.current_names[1] : p.b;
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
        rvSeasonSelect.innerHTML = idx.seasons.map(function (y) { return '<option value="' + y + '">' + rvSeasonLabel(y) + "</option>"; }).join("");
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
    rvLeaguePills.hidden = !!(ta && tb && ta !== tb);   // the filter is for the table
    if (ta && tb && ta !== tb) return renderRivalryPair(ta, tb);
    rvTitle.hidden = true; rvStamp.innerHTML = ""; rvSplitWrap.innerHTML = ""; rvMeetWrap.innerHTML = ""; rvChartBox.hidden = true;
    var only = ta || tb;
    var lg = state.rvLeague;
    var pairs = state.rvRows.filter(function (p) {
      return (!only || p.a === only || p.b === only) && (lg === "all" || (p.leagues || []).indexOf(lg) !== -1);
    });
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
    rvWrap.innerHTML = '<table class="sport-table rv-table rv-long rv-long-xl"><thead><tr><th class="col-num">Rank</th><th>Rivalry</th>' +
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
        .catch(function () { rvMeetWrap.innerHTML = '<p class="sport-loading">These two have not met since 1992</p>'; });
    }
    rvNote.textContent = "";
    rvWrap.innerHTML = '<table class="sport-table rv-table rv-long rv-long-xl"><thead><tr><th class="col-num">Rank</th>' +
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

  // Each team's side: wins by venue, playoff series and Finals won, scoring.
  function rvSplit(d, team) {
    var o = { w: 0, l: 0, t: 0, hw: 0, hl: 0, ht: 0, aw: 0, al: 0, at: 0, nw: 0, nl: 0, nt: 0, pw: 0, pl: 0, sw: 0, sl: 0, pf: 0, pa: 0, best: null };
    d.meetings.forEach(function (m) {
      var home = m.home === team;
      var us = home ? m.home_pts : m.away_pts, them = home ? m.away_pts : m.home_pts;
      var r = us > them ? "w" : us < them ? "l" : "t";
      o[r]++;
      var v = m.neutral ? "n" : home ? "h" : "a";
      o[v + r]++;

      o.pf += us; o.pa += them;
      if (r === "w" && (!o.best || us - them > o.best.margin)) o.best = { margin: us - them, m: m, us: us, them: them };
    });
    rvSeriesOf(d.meetings).forEach(function (sr) {
      var won = sr.winner === team;
      o[won ? "pw" : "pl"]++;
      if (sr.round === "F") o[won ? "sw" : "sl"]++;
    });
    return o;
  }

  // Day and date, plus tip-off time when listed (Daily Matchups' format).
  var rvTipoff = typeof dmTipoff === "function" ? dmTipoff : function (g) {
    return g.kickoff ? new Date(g.kickoff).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZoneName: "short" }) : "";
  };
  function rvKick(m) { return dmDayLabel(m.date) + (m.kickoff ? ", " + rvTipoff(m) : ""); }

  function rvGameObj(m) {
    // Shape a meeting like a Weekly Matchups game so its cell renderers apply.
    return {
      home: m.home_name || m.home, away: m.away_name || m.away, neutral: m.neutral, kickoff: m.kickoff, date: m.kickoff ? null : m.date,
      home_rank: m.home_rank, away_rank: m.away_rank,
      home_record: m.home_record || "", away_record: m.away_record || "",
      p_home: m.p_home, p_away: m.p_away, p_draw: m.p_draw, pens_winner: m.pens_winner, result: { home: m.home_pts, away: m.away_pts },
      stakes: m.odds || null, quality: m.quality, stakes_score: m.stakes, juice: m.juice,
    };
  }

  var RV_MEET_COLS = [
    { key: "date", label: "Season", cls: "col-hide-mobile rv-hide-720", val: rvOrd },
    { key: "quality", label: "Quality", cls: "col-od col-hide-mobile rv-hide-m8", title: DM_QUALITY_TITLE, val: function (m) { return m.quality; } },
    { key: "stakes", label: "Stakes", cls: "col-od col-hide-mobile rv-hide-m8", title: DM_STAKES_TITLE, val: function (m) { return m.stakes; } },
    { key: "juice", label: "Juice", cls: "col-od", title: DM_JUICE_TITLE, val: function (m) { return m.juice; } },
  ];

  // ── Rating timeline: both teams' ZIDANE rating from the first meeting on.
  // Each team keeps one of its two colors for the whole chart, whichever pair
  // of colors differs most (current colors, light theme), so no two rivals
  // share a look. Meetings sit on the winner's line: playoff games larger,
  // Finals wins a star. A season a team didn't exist breaks its line.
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
  // x = season S runs from August S to June S + 1, by date.
  function rvX(season, date) {
    var t = Date.parse(date), start = Date.UTC(season, 7, 1), end = Date.UTC(season + 1, 5, 15);
    return season + Math.max(0, Math.min(1, (t - start) / (end - start)));
  }
  // A pair's playoff series: [{season, round, games, winner, w, l}] in order.
  function rvSeriesOf(ms) {
    var out = [], idx = {};
    ms.forEach(function (m) {
      if (!m.round) return;
      var k = m.season + ":" + m.round;
      if (!(k in idx)) { idx[k] = out.length; out.push({ season: m.season, round: m.round, games: [], wins: {} }); }
      var sr = out[idx[k]];
      sr.games.push(m);
      if (m.home_pts === m.away_pts) return;   // a draw (even one won on penalties) isn't a match win
      var w = m.home_pts > m.away_pts ? m.home : m.away;
      sr.wins[w] = (sr.wins[w] || 0) + 1;
    });
    out.forEach(function (sr) {
      var teams = Object.keys(sr.wins).sort(function (a, b) { return sr.wins[b] - sr.wins[a]; });
      var last = sr.games[sr.games.length - 1];
      sr.winner = last.series_winner || teams[0];   // went through: two legs, penalties, best-of-3
      var other = sr.games[0].home === sr.winner ? sr.games[0].away : sr.games[0].home;
      sr.w = sr.wins[sr.winner] || 0; sr.l = sr.wins[other] || 0;
      if (true) {   // one match or two legs: scored on aggregate goals
        var gw = 0, gl = 0;
        sr.games.forEach(function (m) {
          gw += m.home === sr.winner ? m.home_pts : m.away_pts;
          gl += m.home === sr.winner ? m.away_pts : m.home_pts;
        });
        sr.w = gw; sr.l = gl;
      }
      sr.pens = sr.games.some(function (m) { return !!m.pens_winner; }) || (sr.w === sr.l);
    });
    return out;
  }

  // A season's hover: the series, then each game by part (four or fewer
  // games), or each part summed (more, for sports that meet often).
  function rvSeasonHover(season, gs, teams, wins) {
    var wa = wins[teams[0]] || 0, wb = wins[teams[1]] || 0, t = gs.length - wa - wb;
    function rec(a, b, tie) { return rvWDL(a, b, tie); }
    var head = wa === wb ? "Split " + rec(wa, wb, t) : (wa > wb ? rvNick(teams[0]) + " " + rec(wa, wb, t) : rvNick(teams[1]) + " " + rec(wb, wa, t));
    var lines = [rvSeasonLabel(season) + " \u00b7 " + head];
    if (gs.length <= 4) {
      gs.forEach(function (m) {
        var sc = Math.max(m.home_pts, m.away_pts) + "-" + Math.min(m.home_pts, m.away_pts);
        var w = m.home_pts === m.away_pts ? null : (m.home_pts > m.away_pts ? m.home : m.away);
        lines.push(rvMeetLabel(m) + ": " + (w ? rvNick(w) + " " + sc : "Draw " + sc));
      });
    } else {
      var parts = {}, keys = [];
      gs.forEach(function (m) {
        var k = m.round ? rvMeetLabel(m) : "Regular season";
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
        Object.keys(tf.seasons).map(function (k) { return parseInt(k, 10); }).filter(function (s) { return s >= first; }).sort(function (a, b) { return a - b; }).forEach(function (s) {
          var snaps = tf.seasons[rvSKey(s)].filter(function (r) { return r.rating != null; });
          if (!snaps.length) return;
          if (weekly) snaps.forEach(function (r) { pts.push([rvX(s, r.date), r.rating, s]); });
          else pts.push([s + 0.96, snaps[snaps.length - 1].rating, s]);
        });
        return pts;
      });
      if (!P[0].length && !P[1].length) { rvChartBox.hidden = true; return; }
      rvChartBox.hidden = false;

      // Colors: per season era (team-colors.js), one role per team for the whole chart.
      var TC = window.TeamColors;
      // A season with no color era (some teams' 1970) borrows the nearest one.
      function cols(t, s) {
        if (!TC) return null;
        for (var k = 0; k <= 10; k++) {
          var c = TC.line("EURO", t, s + k) || TC.line("EURO", t, s - k);
          if (c) return c;
        }
        return TC.line("EURO", t, null);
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
      // Same range as the Team Summary chart: +/-2 at least, out to the
      // peak rating (+12% room), capped at +/-5; guides at +/-2.
      var RV_D_DEFAULT = 2, RV_D_CAP = 5;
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
        if (tx - lastX < 24 || tx > W - R || tx < L) continue;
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
      // that season (a playoff series win shows as a larger ring, a Finals win as
      // a star), joined by a dotted line when both teams won one. Every
      // marker's hover gives the whole season.
      var dots = [], bySeason = {}, order = [];
      d.meetings.forEach(function (m) {
        if (!bySeason[m.season]) { bySeason[m.season] = []; order.push(m.season); }
        bySeason[m.season].push(m);
      });
      order.forEach(function (season) {
        // Regular-season series: its winner gets a dot; a tie puts a dot on
        // both lines, joined. A playoff series winner gets the ring (a star for
        // the Finals), replacing its dot, so a split between the regular-season
        // winner and the playoff winner shows as a dot and a ring, unjoined.
        var gs = bySeason[season], best = {}, wins = {}, rs = {};
        gs.forEach(function (m) {
          var w = m.home_pts > m.away_pts ? m.home : m.away;
          wins[w] = (wins[w] || 0) + 1;
          if (!m.round) rs[w] = (rs[w] || 0) + 1;
        });
        var ra = rs[teams[0]] || 0, rb = rs[teams[1]] || 0, rsTie = ra === rb && ra > 0;
        if (ra > rb) best[teams[0]] = 0; else if (rb > ra) best[teams[1]] = 0; else if (rsTie) { best[teams[0]] = 0; best[teams[1]] = 0; }
        rvSeriesOf(gs).forEach(function (sr) {
          best[sr.winner] = Math.max(best[sr.winner] == null ? -1 : best[sr.winner], sr.round === "F" ? 2 : 1);
        });
        var x = weekly ? rvX(season, gs[gs.length - 1].date) : season + 0.96, cx = px(x);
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
        '<span><svg width="10" height="10" aria-hidden="true"><circle cx="5" cy="5" r="3.2" fill="var(--muted)"/></svg>Regular season won</span>' +
        '<span><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="5.5" fill="var(--muted)" stroke="var(--fg)" stroke-width="1.4"/></svg>Knockout tie won</span>' +
        '<span><svg width="18" height="18" aria-hidden="true"><polygon points="9,1 10.9,6.4 16.6,6.5 12,10 13.7,15.5 9,12.2 4.3,15.5 6,10 1.4,6.5 7.1,6.4" fill="var(--muted)" stroke="var(--fg)" stroke-width="1"/></svg>Champions League win</span>' +
        '<span><svg width="10" height="16" aria-hidden="true"><line x1="5" y1="2" x2="5" y2="14" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="2,2.5"/></svg>Regular season tied</span>';
    }).catch(function () { rvChartBox.hidden = true; });
  }

  function renderRivalryDetail(d, ta, tb) {
    var stamp = "";
    if (d.upcoming) {
      var u = d.upcoming, g = rvGameObj(Object.assign({}, u, { home_pts: null, away_pts: null }));
      var pk = dmPick(Object.assign(g, { home: u.home_name || u.home, away: u.away_name || u.away }));
      stamp += '<span class="wc-md-label">Next meeting</span><span class="wc-result">' + rvKick(u) +
        " &middot; ZIDANE pick <b>" + dmNick(pk.team) + " " + dmPct(pk.p) + "</b></span>";
    }
    rvStamp.innerHTML = stamp;

    var sides = [ta, tb].map(function (t) { return { team: t, s: rvSplit(d, t) }; });
    function rec(w, l, t) { return rvWDL(w, l, t); }
    rvSplitWrap.innerHTML = '<table class="sport-table rv-split-table"><thead><tr><th>Team</th><th>W-D-L (Pts)</th>' +
      '<th class="col-hide-mobile">Home</th><th class="col-hide-mobile">Away</th><th class="col-hide-mobile rv-hide-t">Neutral</th>' +
      "<th title=\"Knockout ties in European competition and domestic cups\">Knockouts</th><th class=\"col-hide-mobile\" title=\"Champions League finals\">CL Finals</th>" +
      '<th class="col-od col-hide-mobile rv-hide-t" title="Goals per match">GPM</th><th class="col-hide-mobile rv-hide-m8">Biggest Win</th></tr></thead><tbody>' +
      sides.map(function (x) {
        var s = x.s, n = s.w + s.l + s.t, b = s.best;
        var big = b ? b.us + "-" + b.them + '<div class="sub-line-italic">' + rvSeasonLabel(b.m.season) + " " + rvMeetLabel(b.m) + "</div>" : "-";
        return '<tr><td class="team-cell">' + rvTeamLink(x.team) + "</td>" +
          "<td>" + fmtRecord(rec(s.w, s.l, s.t)) + "</td>" +
          '<td class="col-hide-mobile">' + rec(s.hw, s.hl, s.ht) + '</td><td class="col-hide-mobile">' + rec(s.aw, s.al, s.at) + "</td>" +
          '<td class="col-hide-mobile rv-hide-t">' + (s.nw + s.nl + s.nt ? rec(s.nw, s.nl, s.nt) : "-") + "</td>" +
          "<td>" + (s.pw + s.pl ? s.pw + "-" + s.pl : "-") + '</td><td class="col-hide-mobile">' + (s.sw + s.sl ? s.sw + "-" + s.sl : "-") + "</td>" +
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
    return slug ? '<span class="team-link linked" data-team-slug="' + slug + '" data-season="' + season + '" title="' + name + '">' + dmNick(name) + "</span>" : dmNick(name);
  }
  // Phones fold the score into the matchup cell (Result column hidden there).
  function rvMScore(g, side) {
    var us = g.result[side], them = g.result[side === "home" ? "away" : "home"];
    return ' <span class="rv-mscore' + (us > them ? " rv-win" : "") + '">' + us + "</span>";
  }
  function rvResult(g) {
    var h = g.result.home, a = g.result.away;
    var ok = g.p_home == null ? null : dmCorrect(g);   // 1970: no pick
    var mark = ok == null ? "" : (ok ? ' <span class="wc-w">&#10003;</span>' : ' <span class="wc-l">&#10007;</span>');
    if (h === a) return '<span class="wc-t">D</span> ' + h + "-" + a + (g.pens_winner ? ' <span class="wm-dim">(' + dmNick(g.pens_winner) + " on pens)</span>" : "") + mark;
    return dmNick(h > a ? g.home : g.away) + " " + Math.max(h, a) + "-" + Math.min(h, a) + mark;
  }

  // Pairs meet several times a season here, so seasons start collapsed
  // (football, with 1-3 meetings, starts them open).
  var RV_COLLAPSED_DEFAULT = true;
  state.rvOpen = {};
  // Each team's final regular-season record and ZIDANE rank that season, from
  // its team file (loaded for the chart); blank until it arrives.
  function rvFinal(team, season) {
    var tf = state.teamCache[state.nameToSlug[team]];
    var snaps = tf && tf.seasons[rvSKey(season)];
    if (!snaps || !snaps.length) return null;
    var last = snaps[snaps.length - 1];
    return { rec: last.regular_record || last.record, rank: last.rank };
  }
  function rvSeasonRow(d, grp, key, open) {
    var cp = state.rvChartPair, order = cp ? [cp.ta, cp.tb] : [d.a, d.b];
    var w = {}, t = 0, best = null, po = [];
    grp.games.forEach(function (m) {
      if (m.home_pts === m.away_pts) t++;
      else { var win = m.home_pts > m.away_pts ? m.home : m.away; w[win] = (w[win] || 0) + 1; }
      if (m.juice != null && (best == null || m.juice > best)) best = m.juice;
    });
    rvSeriesOf(grp.games).forEach(function (sr) {
      var name = "the " + sr.round;
      po.push(rvNick(sr.winner) + " won " + name + " " + sr.w + "-" + sr.l + (sr.pens ? " (pens)" : ""));
    });
    var wa = w[order[0]] || 0, wb = w[order[1]] || 0, tie = t ? "-" + t : "";
    var series = wa === wb ? "Split " + rvWDL(wa, wb, t) : (wa > wb ? rvNick(order[0]) + " " + rvWDL(wa, wb, t) : rvNick(order[1]) + " " + rvWDL(wb, wa, t));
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
      var ok = dmCorrect(rvGameObj(m));
      if (ok === true) pw++; else if (ok === false) pl++;
    });
    function btn(inner) {
      return '<button type="button" class="rv-season-btn" data-rv-season="' + key + '" aria-expanded="' + open + '">' +
        '<span class="rv-caret" aria-hidden="true">' + (open ? "&#9662;" : "&#9656;") + "</span>" + inner + "</button>";
    }
    var yr = '<b class="rv-season-yr">' + rvSeasonLabel(grp.season) + "</b>";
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
      if (a == null || b == null) return a == null ? (b == null ? 0 : 1) : -1;   // 1970 (no metrics) sorts last
      var dd = a - b;
      return (state.rvMeetAsc ? dd : -dd) || rvOrd(y) - rvOrd(x);
    });
    function th(c) {
      var on = c.key === state.rvMeetSort;
      return '<th class="' + (c.cls || "") + (on ? " sort-active" : "") + '"' + (c.title ? ' title="' + c.title + '"' : "") +
        '><button type="button" class="th-sort" data-rvmsort="' + c.key + '">' + c.label +
        (on ? ' <span class="sort-arrow">' + (state.rvMeetAsc ? "&uarr;" : "&darr;") + "</span>" : "") + "</button></th>";
    }
    function td(key, html, cls) { return '<td class="' + (cls || "") + (key === state.rvMeetSort ? " sort-active" : "") + '">' + html + "</td>"; }
    function gameRow(m) {
      var g = rvGameObj(m), ps = !!m.round, has = m.quality != null;
      var pk = has ? dmPick(g) : null;
      return "<tr>" +
        td("date", rvSeasonLabel(m.season) + '<div class="sub-line-italic rv-round">' + (m.round ? rvMeetLabel(m) : "Regular season") + "</div>", "col-hide-mobile rv-hide-720") +
        '<td class="wm-matchup"><div><span class="wm-at"></span><span class="wm-rank">' + (g.away_rank || "") + "</span>" + rvNickLink(g.away, m.season) + rvMScore(g, "away") + ' <span class="wm-dim rv-mrec">' + g.away_record + "</span></div>" +
        '<div><span class="wm-at">' + (g.neutral ? "vs." : "@") + '</span><span class="wm-rank">' + (g.home_rank || "") + "</span>" + rvNickLink(g.home, m.season) + rvMScore(g, "home") + ' <span class="wm-dim rv-mrec">' + g.home_record + "</span></div>" +
        '<div class="wm-kick sub-line-italic">' + rvKick(m) + "</div></td>" +
        td("quality", has ? m.quality : "-", "col-od col-hide-mobile rv-hide-m8") +
        td("stakes", has ? m.stakes : "-", "col-od col-hide-mobile rv-hide-m8") +
        td("juice", has ? m.juice : "-", "col-od wm-juice") +
        '<td class="col-od col-hide-mobile">' + (pk ? '<div class="od-val">' + dmNick(pk.team) + '</div><div class="od-rank">' + dmPct(pk.p) + "</div>" : "-") + "</td>" +
        '<td class="col-hide-tablet">' + rvStake(g, "title") + "</td>" +
        '<td class="col-hide-tablet">' + rvStake(g, "cl") + "</td>" +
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
      '<th class="col-od col-hide-mobile">ZIDANE pick</th><th class="col-hide-tablet" title="League title odds with a win / with a loss">Title Odds (W/L)</th>' +
      '<th class="col-hide-tablet" title="Champions League winner odds with a win / with a loss">CL Win Odds (W/L)</th><th class="col-hide-mobile">Result</th></tr></thead><tbody>' + rows + "</tbody></table>";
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
    var season = seasonFilter === "all" ? state.rvIndex.season : parseInt(seasonFilter, 10);
    if (!season) { tsRivals.hidden = true; return; }   // season list not filled yet; the next render has it
    var doc = state.rvSeasonDocs[season];
    var load = doc ? Promise.resolve(doc) : fetch(BASE + "/rivalries/seasons/" + season + ".json")
      .then(function (r) { return r.json(); }).then(function (d) { state.rvSeasonDocs[season] = d; return d; });
    load.then(function (d) {
      if (tsTeamSelect.value !== slug) return;
      var rows = d.pairs.filter(function (p) { return (p.a === team || p.b === team) && p.score != null; }).slice(0, 5);
      if (!rows.length) { tsRivals.hidden = true; return; }
      // Same table as the Sports hub's top-5 cards (table.top5 in style.css).
      tsRivals.innerHTML = '<div class="card-section-label">Top Rivals: ' + rvSeasonLabel(season) + "</div>" +
        '<table class="top5"><thead><tr><th class="col-rank"></th><th class="col-name">Opponent</th>' +
        '<th class="col-num">Legacy</th><th class="col-num">Zeitgeist</th><th class="col-rating">Rivalry<br>Score</th></tr></thead><tbody>' +
        rows.map(function (p, i) {
          var mine = p.a === team, opp = mine ? p.b : p.a, oppName = p.current_names ? p.current_names[mine ? 1 : 0] : opp;
          var dot = window.TeamColors ? TeamColors.dot("EURO", opp, season) : "";
          return '<tr><td class="rank">' + (i + 1) + "</td>" +
            '<td class="name"><button type="button" class="ts-rival" data-opp="' + state.nameToSlug[opp] + '" data-season="' + season + '" title="' + oppName + '">' +
            '<span class="top5-name-inner"><span class="top5-name-text">' + dot + dmNick(oppName) + "</span></span></button></td>" +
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

  // Leagues and cups go in the URL as short codes: "La Liga" is la-liga.
  function compSlug(c) { return c.toLowerCase().replace(/ /g, "-"); }
  function compFromSlug(s, opts) {
    return opts.filter(function (o) { return compSlug(o.value) === s; }).map(function (o) { return o.value; })[0] || null;
  }

  var URL_TABS = {
    "standings": {
      query: function (add) {
        if (!state.seasonData) return;
        var snaps = state.seasonData.snapshots;
        if (String(state.seasonData.season) !== seasonSelect.options[0].value) add("season", state.seasonData.season);
        if (dateSelect.value !== snaps[snaps.length - 1].date) add("date", dateSelect.value);
        if (state.standingsLeague !== "all") add("league", compSlug(state.standingsLeague));
      },
      apply: function (p) {
        state.standingsLeague = compFromSlug(p.get("league"), LEAGUE_OPTIONS) || "all";
        U.setPills("zdLeaguePills", state.standingsLeague);
        var season = U.hasOption(seasonSelect, p.get("season")) ? p.get("season") : seasonSelect.options[0].value;
        seasonSelect.value = season;
        var load = state.seasonData && String(state.seasonData.season) === season ? Promise.resolve() : loadSeason(season);
        return load.then(function () {
          if (!state.seasonData) return;
          var snaps = state.seasonData.snapshots, date = p.get("date");
          selectSnapshot(U.hasOption(dateSelect, date) ? date : snaps[snaps.length - 1].date);
        });
      },
    },
    "daily-matchups": {
      query: function (add) {
        var d = state.dmSeasons[state.dmSeason];
        if (!d) return;
        if (state.dmSeason !== state.dmIndex.seasons[0]) add("season", state.dmSeason);
        if (state.dmLeague !== "all") add("league", compSlug(state.dmLeague));
        if (dmDaySelect.value && dmDaySelect.value !== dmDefaultDay(d)) add("date", dmDaySelect.value);
        if (state.dmSort === "kickoff") add("sort", "kickoff");
      },
      apply: function (p) {
        var season = state.dmIndex.seasons.indexOf(p.get("season")) >= 0 ? p.get("season") : state.dmIndex.seasons[0];
        state.dmLeague = compFromSlug(p.get("league"), DM_LEAGUE_OPTS) || "all";
        U.setPills("dmLeaguePills", state.dmLeague);
        // The link sets the sort for this visit without touching the saved preference.
        state.dmSort = p.get("sort") === "kickoff" ? "kickoff" : "juice";
        syncDmSortPills();
        return loadDmSeason(season).then(function () {
          var date = p.get("date");
          if (U.hasOption(dmDaySelect, date)) dmDaySelect.value = date;
          renderDailyMatchups();
        });
      },
    },
    "rivalries": {
      query: function (add) {
        if (state.rvSeason !== state.rvIndex.season) add("season", state.rvSeason);
        if (rvTeamSelect.value) add("team", rvTeamSelect.value);
        if (rvOppSelect.value) add("opp", rvOppSelect.value);
        if (state.rvLeague !== "all" && !(rvTeamSelect.value && rvOppSelect.value)) add("league", compSlug(state.rvLeague));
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
          state.rvLeague = compFromSlug(p.get("league"), LEAGUE_OPTIONS) || "all";
          rvBuildLeaguePills();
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
      // A club implies its league, so league is only written before a club is picked.
      query: function (add) {
        if (tsTeamSelect.value) add("team", tsTeamSelect.value);
        else if (state.tsLeague) add("league", compSlug(state.tsLeague));
        if (state.tsView === "single") {
          add("view", "single");
          if (tsTeamSelect.value && tsSeasonSelect.value) add("season", tsSeasonSelect.value);
        } else if (tsDateTypeSelect.value === "cl") {
          add("snap", "cl");
        }
      },
      apply: function (p) {
        var slug = p.get("team");
        var t = slug && state.teamsIndex.filter(function (x) { return x.slug === slug; })[0];
        state.tsLeague = t ? t.league : (compFromSlug(p.get("league"), LEAGUE_OPTIONS) || "");
        U.setPills("tsLeaguePills", state.tsLeague);
        populateTeams(state.tsLeague);
        state.tsView = p.get("view") === "single" ? "single" : "cross";
        U.setPills("tsViewPills", state.tsView);
        tsSeasonSelect.hidden = state.tsView !== "single";
        tsDateTypeSelect.hidden = state.tsView !== "cross";
        tsDateTypeSelect.value = p.get("snap") === "cl" ? "cl" : "dom";
        if (!t) {
          tsChartWrap.hidden = true;
          tsRivals.hidden = true;
          tsSeasonSelect.innerHTML = "";
          tsTableWrap.innerHTML = '<p class="sport-loading">Select a club above</p>';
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
    "league-history": {
      query: function (add) {
        if (state.historyComp !== "Champions League") add("comp", compSlug(state.historyComp));
      },
      apply: function (p) {
        state.historyComp = compFromSlug(p.get("comp"), LEAGUE_OPTIONS.concat(UEFA_OPTIONS)) || "Champions League";
        U.setPills("historyDomesticPills", state.historyComp);
        U.setPills("historyUefaPills", state.historyComp);
        renderLeagueHistory(state.historyComp);
      },
    },
    "goat": {
      query: function (add) {
        if (state.goatMetric !== "overall") add("metric", state.goatMetric);
        if (state.goatLeague !== "all") add("league", compSlug(state.goatLeague));
      },
      apply: function (p) {
        state.goatMetric = U.pick(p.get("metric"), ["offense", "defense"], "overall");
        state.goatLeague = compFromSlug(p.get("league"), LEAGUE_OPTIONS) || "all";
        U.setPills("goatMetricPills", state.goatMetric);
        U.setPills("goatLeaguePills", state.goatLeague);
        return Promise.resolve(loadGoat());
      },
    },
  };

  // ═══════════════════════════════ init ═══════════════════════════════

  url = U.create({ tabs: URL_TABS, activateTab: activateTab });
  U.steppers();   // ◀ ▶ around every Season / Week / Date / Day dropdown (sports-url.js)

  buildLeaguePills("tsLeaguePills", false, state.tsLeague, onTsLeague);
  buildPillsFromOpts("tsViewPills", TS_VIEW_OPTS, state.tsView, onTsView);
  tsSeasonSelect.hidden = true;
  tsDateTypeSelect.hidden = false;

  // Load teams_index + seasons_index together before any table renders -
  // avoids a double-render flash on load AND the disruptedSeasons race
  // ZIDANE's own teamLinkClick has to defensively work around (it re-fetches
  // seasons_index there since its init IIFE doesn't await initStandings).
  // Here disruptedSeasons is populated in this same Promise.all before
  // anything downstream fires, so no re-fetch workaround is needed.
  Promise.all([
    fetch(BASE + "/seasons_index.json").then(function (r) { return r.json(); }),
    loadTeamsIndex(),
  ]).then(function (results) {
    var data = results[0];
    state.seasonsIndex = data;
    state.disruptedSeasons = data.disrupted_seasons || {};
    dateRangeEl.textContent = "Ratings include matches from " + fmtDate(data.first_date) + " to " + fmtDate(data.last_date);
    if (data.generated_at) {
      var refreshed = new Date(data.generated_at);
      refreshedEl.textContent = "Last refreshed: " + refreshed.toLocaleString(undefined, { year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
    }
    seasonSelect.innerHTML = data.seasons.map(function (s) { return '<option value="' + s + '">' + s + "</option>"; }).join("");
    seasonSelect.value = data.seasons[0];
    buildLeaguePills("zdLeaguePills", true, state.standingsLeague, onStandingsLeague);
    var ready = {
      "standings": loadSeason(data.seasons[0]),
      "league-history": loadChampions(),
      "goat": Promise.resolve(loadGoat()),
      "daily-matchups": loadDailyMatchups(),
      "rivalries": loadRivalries(),
      "team-summary": Promise.resolve(),
    };
    url.start(ready, [ready["standings"]]);
  }).catch(function () {
    standingsTableWrap.innerHTML = '<p class="sport-error">Could not load standings</p>';
  });
})();
