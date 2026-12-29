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

  var BAR_D = 10, BAR_CAP = 24;
  var PLACEHOLDER_LM = ["No match yet", "No competitive match yet", "No Game", "Bye / No Game"];
  var CONFERENCES = ["AFC", "NFC"];

  var state = {
    seasonsIndex: null,
    disruptedSeasons: {},
    seasonData: null,
    prevSeasonFinalRankByTeam: null,
    standingsConf: "ALL",
    teamsIndex: null,
    nameToSlug: {},
    teamCache: {},
    tsConf: "ALL",
    tsView: "cross",
  };

  // ── formatting helpers, ported 1:1 from DILLON's docs/index.html ──────────

  function fmtDate(ds) {
    var d = new Date(ds + "T00:00:00");
    return (d.getUTCMonth() + 1) + "/" + d.getUTCDate() + "/" + d.getUTCFullYear();
  }

  // NFL records can be "10-5" or "10-5-1" (W-L or W-L-T). Win pct counts ties
  // as half-wins per NFL convention, shown dimmed in parens.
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

  function fmtRecordSmart(reg, playoff, fallback) {
    var top = fmtRecord(reg || fallback);
    var pm = playoff ? playoff.match(/^(\d+)-(\d+)$/) : null;
    var hasPlayoffs = pm && (parseInt(pm[1], 10) + parseInt(pm[2], 10) > 0);
    if (!hasPlayoffs) return top;
    return top + '<div class="sub-line">' + playoff + "</div>";
  }

  function finishBadge(sbStatus) {
    if (sbStatus === 2) return '<span class="finish-emoji" title="Super Bowl Champion">👑</span>';
    if (sbStatus === 1) return '<span class="finish-emoji" title="Super Bowl Runner-Up">🥈</span>';
    return "";
  }

  function confBadge(conf, sbStatus) {
    if (!conf) return "";
    if (sbStatus >= 1) {
      return '<span class="finish-badge finish-champion" title="' + conf + ' Champion">' + conf + " 🏆</span>";
    }
    return '<span class="finish-badge conf-pill">' + conf + "</span>";
  }

  function confDivBadge(conf, divName, divisionWinner, sbStatus) {
    var html = confBadge(conf, sbStatus);
    if (divName && divName !== "Other") {
      var divClass = divisionWinner ? "finish-badge finish-champion" : "finish-badge conf-pill";
      var divIcon = divisionWinner ? " 🥇" : "";
      var divTitle = divisionWinner ? divName + " Division Winner" : divName;
      html += ' <span class="' + divClass + '" title="' + divTitle + '">' + divName + divIcon + "</span>";
    }
    return html;
  }

  function fmtOD(rating, rank) {
    if (rating == null) return "-";
    var r = rating.toFixed(2);
    if (rank == null) return r;
    return '<div class="od-val">' + r + '</div><div class="od-rank">' + rank + "</div>";
  }

  // 0% (eliminated) and rounds-to-0.0% render as '-'; 100% drops the decimal.
  var PLAYOFF_ODDS_TITLE = "Probability of making the playoffs, from simulating the rest of the regular season with current ratings";
  var PROJ_TITLE = "Median record from simulating the rest of the regular season with current ratings. The bar shows the 10th to 90th percentile of wins.";
  // Playoff and Super Bowl odds in one cell: both values, then both ranks.
  function fmtOddsPair(po, poRank, sb, sbRank) {
    if (po == null && sb == null) return "-";
    var sep = ' <span class="odds-sep">|</span> ';
    var rk = function (r) { return r == null ? "-" : r; };
    return '<div class="od-val">' + oddsPct(po) + sep + oddsPct(sb) + '</div>' +
      '<div class="od-rank">' + rk(poRank) + sep + rk(sbRank) + "</div>";
  }

  // Projected record: median simulated record over a bar on a 0-to-season-
  // length wins scale (band = 20th-80th percentile, tick = median).
  function fmtProj(t) {
    if (!t.proj) return "-";
    var n = t.proj_games, ties = t.proj_ties || 0;
    var rec = function (w) { return w + "-" + (n - w - ties) + (ties ? "-" + ties : ""); };
    // The bar and its labels count a tie as half a win, like the standings.
    var half = ties / 2;
    return '<div class="od-val">' + rec(t.proj[1]) + "</div>" +
      projBar(t.proj.map(function (w) { return w + half; }), n, "wins");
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

  function fmtSBOdds(odds, rank) {
    if (odds == null) return "-";
    var value = oddsPct(odds);
    if (rank == null) return value;
    return '<div class="od-val">' + value + '</div><div class="od-rank">' + rank + "</div>";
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
    ratings.forEach(function (r) {
      m = Math.max(m, Math.abs(r || 0));
    });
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

  // Generic disrupted-season note: dedupes a list of seasons against the
  // lookup and renders a footnote listing every distinct disruption found.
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
    var opts = options || [{ value: "ALL", label: "All" }].concat(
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
    state.tsConf = "ALL";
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
      if (window.TeamColors) TeamColors.decorate(el, "NFL");   // team-color circle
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

  // ── tabs ─────────────────────────────────────────────────────────────────

  document.getElementById("nflTabs").addEventListener("click", function (e) {
    var btn = e.target.closest(".sport-tab");
    if (!btn) return;
    state.userPickedTab = true;
    activateTab(btn.dataset.tab);
    if (btn.dataset.tab === "podcast") renderPodcast();
    writeUrl(true);
  });

  // ═══════════════════════════════ Standings ═══════════════════════════════

  var seasonSelect = document.getElementById("nflSeason");
  var weekSelect = document.getElementById("nflWeek");
  var countEl = document.getElementById("nflCount");
  var warmupNote = document.getElementById("nflWarmup");
  var standingsTableWrap = document.getElementById("nflStandingsTable");
  var dateRangeEl = document.getElementById("nflDateRange");
  var refreshedEl = document.getElementById("nflRefreshed");

  function renderStandings() {
    var snapshot = state.seasonData.snapshots[Number(weekSelect.value)];
    var idx = Number(weekSelect.value);
    var prevSnapshot = idx > 0 ? state.seasonData.snapshots[idx - 1] : null;
    var prevRankByTeam = {};
    if (prevSnapshot) {
      prevSnapshot.teams.forEach(function (t) { prevRankByTeam[t.team] = t.rank; });
    } else if (state.prevSeasonFinalRankByTeam) {
      prevRankByTeam = state.prevSeasonFinalRankByTeam;
    }
    var teams = snapshot.teams.filter(function (t) {
      return state.standingsConf === "ALL" || t.conference === state.standingsConf;
    });
    var season = state.seasonData.season;

    countEl.textContent = teams.length + " team" + (teams.length !== 1 ? "s" : "");

    var barSc = barScale(teams.map(function (t) { return t.rating; }));
    // Proj Record only while the regular season is still going.
    var hasProj = snapshot.teams.some(function (t) { return t.proj; });

    var rows = teams
      .map(function (t) {
        var isStale = !!(prevSnapshot && t.last_match_date && t.last_match_date <= prevSnapshot.date);
        var slug = state.nameToSlug[t.team];
        var badge = finishBadge(t.sb_status);
        var label = (t.display_name || t.team) + (badge ? " " + badge : "");
        var teamTd = slug
          ? '<td class="team-cell linked" data-team-slug="' + slug + '" data-season="' + season + '">' + label + "</td>"
          : '<td class="team-cell">' + label + "</td>";
        var lastGameHtml = renderLastMatch(t.last_match, season, isStale);
        var lastGameCell = t.last_match_date
          ? lastGameHtml + '<div class="sub-line-italic">' + t.last_match_date + "</div>"
          : lastGameHtml;
        return (
          "<tr>" +
          '<td class="col-rank">' + fmtRankMove(t.rank, prevRankByTeam[t.team]) + "</td>" +
          teamTd +
          '<td class="col-hide-mobile col-conf">' + confDivBadge(t.conference, t.division, t.division_winner, t.sb_status) + "</td>" +
          '<td class="col-record">' + fmtRecordSmart(t.regular_record, t.playoff_record, t.record) + "</td>" +
          "<td>" + ratingBar(t.rating, barSc) + "</td>" +
          '<td class="rating-cell col-od col-hide-mobile">' + fmtOD(t.rating_o, t.rank_o) + "</td>" +
          '<td class="rating-cell col-od col-hide-mobile">' + fmtOD(t.rating_d, t.rank_d) + "</td>" +
          (hasProj ? '<td class="rating-cell col-od col-hide-mobile">' + fmtProj(t) + "</td>" : "") +
          '<td class="rating-cell col-od col-hide-mobile">' + fmtOddsPair(t.playoff_odds, t.playoff_odds_rank, t.sb_odds, t.sb_odds_rank) + "</td>" +
          '<td class="col-last-match">' + lastGameCell + "</td>" +
          "</tr>"
        );
      })
      .join("");

    var sbOddsTitle = "Probability of winning the Super Bowl, from simulating the rest of the regular season and the playoffs with current ratings. League-wide probabilities sum to 100%.";
    standingsTableWrap.innerHTML =
      '<table class="sport-table"><thead><tr>' +
      '<th class="col-rank">Rank</th><th>Team</th><th class="col-hide-mobile col-conf">Conf</th>' +
      '<th class="col-record">W-L (Pct)</th><th>Rating</th>' +
      '<th class="col-hide-mobile col-od">OFF</th><th class="col-hide-mobile col-od">DEF</th>' +
      (hasProj ? '<th class="col-hide-mobile col-od" title="' + PROJ_TITLE + '">Proj Record</th>' : "") +
      '<th class="col-hide-mobile col-od" title="' + PLAYOFF_ODDS_TITLE + " " + sbOddsTitle + '">Playoff / SB Odds</th><th class="col-last-match">Last Game</th>' +
      "</tr></thead><tbody>" + rows + "</tbody></table>";
    attachLinks(standingsTableWrap);
  }

  function populateWeekSelect() {
    var snapshots = state.seasonData.snapshots;
    // value stays the chronological (ascending) index so renderStandings'
    // prevSnapshot math keeps working - only the displayed option ORDER
    // reverses, newest week on top, matching DILLON's own [...snaps].reverse().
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
        finalSnapshot.teams.forEach(function (t) { map[t.team] = t.rank; });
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
        warmupNote.hidden = Number(year) !== 1971;
        updateDisruptedNote("nflDisrupted", [year]);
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
    var filtered = state.tsConf === "ALL"
      ? state.teamsIndex
      : state.teamsIndex.filter(function (t) { return t.conference === state.tsConf; });
    tsTeamSelect.innerHTML = '<option value="">- Select a team -</option>' + filtered.map(function (t) {
      var priors = t.historical_names || [];
      var label = priors.length ? t.name + " (" + priors.join(" / ") + ")" : t.name;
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
          var row = Object.assign({}, g, { season: s, _isStale: stale });
          rows.push(row);
          prevLastMatch = g.last_match;
        });
      });
      var prevSeasonGames = data.seasons[String(Number(seasonFilter) - 1)];
      rows.forEach(function (g, i) {
        if (i > 0) {
          g._prevRank = rows[i - 1].rank;
        } else if (prevSeasonGames && prevSeasonGames.length) {
          g._prevRank = prevSeasonGames[prevSeasonGames.length - 1].rank;
        }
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

    var canonical = data.team;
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
      var era = g.display_name && g.display_name !== canonical ? g.display_name : "";
      var badge = finishBadge(g.sb_status);
      var badgeStr = badge ? " " + badge : "";
      // The team's own game day; the week's date on rows it sat out.
      var rowDate = g.game_date || g.date;
      var snapshotCell = wkLabel
        ? wkLabel + '<div class="sub-line-italic">' + rowDate + "</div>"
        : rowDate;
      // All-seasons view: the team's circle for that year beside the season.
      var dot = state.tsView !== "single" && window.TeamColors ? TeamColors.dot("NFL", canonical, g.season) : "";
      var seasonText = dot ? '<span class="tc-glue">' + dot + g.season + "</span>" : g.season;
      var seasonCell = era
        ? seasonText + badgeStr + '<div class="sub-line-italic">' + era + "</div>"
        : seasonText + badgeStr;
      return (
        "<tr>" +
        '<td class="col-rank linked" data-season-link="' + g.season + '">' + seasonCell + (state.tsView !== "single" ? seasonTag(g.season) : "") + "</td>" +
        '<td class="sport-week-cell">' + snapshotCell + "</td>" +
        '<td class="col-last-match">' + renderLastMatch(g.last_match, g.season, !!g._isStale) + "</td>" +
        '<td class="col-record">' + fmtRecordSmart(g.regular_record, g.playoff_record, g.record) + "</td>" +
        '<td class="col-rank">' + fmtRankMove(g.rank, g._prevRank) + "</td>" +
        "<td>" + ratingBar(g.rating, barSc) + "</td>" +
        '<td class="rating-cell col-od col-hide-mobile">' + fmtOD(g.rating_o, g.rank_o) + "</td>" +
        '<td class="rating-cell col-od col-hide-mobile">' + fmtOD(g.rating_d, g.rank_d) + "</td>" +
        (hasProj ? '<td class="rating-cell col-od col-hide-mobile">' + fmtProj(g) + "</td>" : "") +
        '<td class="rating-cell col-od col-hide-mobile">' + fmtOddsPair(g.playoff_odds, g.playoff_odds_rank, g.sb_odds, g.sb_odds_rank) + "</td>" +
        '<td class="col-hide-mobile col-conf">' + confDivBadge(g.conference || data.conference, g.division || data.division, g.division_winner, g.sb_status) + "</td>" +
        "</tr>"
      );
    }).join("");

    var sbOddsTitle = "Probability of winning the Super Bowl, from simulating the rest of the regular season and the playoffs with current ratings. League-wide probabilities sum to 100%.";
    tsTableWrap.innerHTML =
      '<table class="sport-table"><thead><tr>' +
      '<th class="col-rank">Season</th><th>Week</th><th class="col-last-match">Last Game</th>' +
      '<th class="col-record">W-L (Pct)</th><th class="col-rank">Rank</th><th>Rating</th>' +
      '<th class="col-hide-mobile col-od">OFF</th><th class="col-hide-mobile col-od">DEF</th>' +
      (hasProj ? '<th class="col-hide-mobile col-od" title="' + PROJ_TITLE + '">Proj Record</th>' : "") +
      '<th class="col-hide-mobile col-od" title="' + PLAYOFF_ODDS_TITLE + " " + sbOddsTitle + '">Playoff / SB Odds</th><th class="col-hide-mobile col-conf">Conf</th>' +
      "</tr></thead><tbody>" + tableRows + "</tbody></table>";
    attachLinks(tsTableWrap);
  }

  // Hand-rolled SVG rating-over-time chart, ported from DILLON's drawChart().
  function drawChart(rows, seasonFilter) {
    if (rows.length < 2) { tsChartWrap.hidden = true; return; }
    tsChartWrap.hidden = false;

    var W = tsChart.parentElement.clientWidth - 32;
    var H = 180;
    tsChart.setAttribute("viewBox", "0 0 " + W + " " + H);

    var D_DEFAULT = 10, D_CAP = 24;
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
    var tc = tsTeamSelect.value && window.TeamColors ? TeamColors.chartLine("NFL", tsTeamSelect.value, rows, px, py, zeroY, H) : null;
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
      if (!r.sb_status || r.week !== 104) return;
      var emoji = r.sb_status === 2 ? "👑" : "🥈";
      var titleText = (r.sb_status === 2 ? "Champ (" : "Runner-Up (") + r.season + ")";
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

  // ═══════════════════════════════ Super Bowls (League History) ═══════════════════════════════

  var historyTableWrap = document.getElementById("historyTableWrap");
  var championsDisrupted = document.getElementById("championsDisrupted");
  var historyRankNote = document.getElementById("historyRankNote");
  var historyRankTableWrap = document.getElementById("historyRankTableWrap");

  function superBowlRoman(season) {
    var n = parseInt(season, 10);
    if (!isFinite(n) || n < 1966) return "";
    if (n === 2015) return "50";
    var lookup = [["M", 1000], ["CM", 900], ["D", 500], ["CD", 400], ["C", 100], ["XC", 90],
      ["L", 50], ["XL", 40], ["X", 10], ["IX", 9], ["V", 5], ["IV", 4], ["I", 1]];
    n = n - 1965;
    var out = "";
    lookup.forEach(function (pair) {
      while (n >= pair[1]) { out += pair[0]; n -= pair[1]; }
    });
    return out;
  }

  function countStr(t) {
    if (t.title_count) return ' <span class="dim-pct">(' + t.title_count + " 👑)</span>";
    if (t.runner_up_count) return ' <span class="dim-pct">(' + t.runner_up_count + " 🥈)</span>";
    return "";
  }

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

  function championTeamCell(t, bg, season, preRated) {
    if (!t) return '<td class="' + bg + '" colspan="5">-</td>';
    var afl = t.afl ? ' <em class="sport-afl-tag">AFL</em>' : "";
    var label = t.display_name || t.team;
    if (preRated) {
      var recordCell = t.regular_record
        ? '<td class="' + bg + ' col-hide-mobile col-record">' + fmtRecordSmart(t.regular_record, t.playoff_record) + "</td>"
        : '<td class="' + bg + ' col-hide-mobile sport-dim-dash">-</td>';
      return (
        '<td class="' + bg + ' team-cell">' + label + afl + countStr(t) + "</td>" +
        '<td class="' + bg + ' rating-cell sport-dim-dash">-</td>' +
        '<td class="' + bg + ' rating-cell col-od col-hide-mobile sport-dim-dash">-</td>' +
        '<td class="' + bg + ' rating-cell col-od col-hide-mobile sport-dim-dash">-</td>' +
        recordCell
      );
    }
    var slug = state.nameToSlug[t.team] || state.nameToSlug[label];
    var teamTd = slug
      ? '<td class="' + bg + ' team-cell linked" data-team-slug="' + slug + '" data-season="' + season + '">' + label + countStr(t) + "</td>"
      : '<td class="' + bg + ' team-cell">' + label + countStr(t) + "</td>";
    return (
      teamTd +
      '<td class="' + bg + ' rating-cell col-od">' + fmtOD(t.rating, t.rank) + "</td>" +
      '<td class="' + bg + ' rating-cell col-od col-hide-mobile">' + fmtOD(t.rating_o, t.rank_o) + "</td>" +
      '<td class="' + bg + ' rating-cell col-od col-hide-mobile">' + fmtOD(t.rating_d, t.rank_d) + "</td>" +
      '<td class="' + bg + ' col-hide-mobile col-record">' + fmtRecordSmart(t.regular_record, t.playoff_record) + "</td>"
    );
  }

  function renderChampions() {
    if (!state.championsData) return;
    var entries = state.championsData.NFL || [];
    if (!entries.length) {
      historyTableWrap.innerHTML = '<p class="sport-loading">No champions data</p>';
      return;
    }
    var anyPreRated = false;
    updateDisruptedNote("championsDisrupted", entries.map(function (e) { return e.season; }));

    var rows = entries.map(function (e) {
      var preRated = !!e.pre_rated;
      if (preRated) anyPreRated = true;
      var sb = superBowlRoman(e.season);
      var sbSuffix = preRated ? ' <sup class="sport-dagger">†</sup>' : "";
      var seasonInner = sb
        ? e.season + '<div class="sub-line">(' + sb + ")" + sbSuffix + "</div>"
        : e.season + sbSuffix;
      var seasonTd = preRated
        ? '<td class="season-cell">' + seasonInner + "</td>"
        : '<td class="season-cell linked" data-season-link="' + e.season + '">' + seasonInner + seasonTag(e.season) + "</td>";
      var rowClass = preRated ? ' class="sport-prerated-row"' : "";
      return (
        "<tr" + rowClass + ">" +
        seasonTd +
        championTeamCell(e.champion, "col-champ", e.season, preRated) +
        '<td class="divider-col">' + (e.final_score || "") + "</td>" +
        championTeamCell(e.runner_up, "col-ru", e.season, preRated) +
        "</tr>"
      );
    }).join("");

    var footnote = anyPreRated
      ? '<p class="sport-note"><sup>†</sup> Pre-1971 Super Bowls. Results shown for completeness; teams from these seasons are not modeled in ratings (DILLON anchors at 1971 due to a 20-week warm-up).</p>'
      : "";

    historyTableWrap.innerHTML =
      '<table class="sport-table"><thead><tr>' +
      '<th class="col-rank">Season</th><th class="col-champ">Champion</th>' +
      '<th class="col-champ col-od">Rating</th>' +
      '<th class="col-champ col-hide-mobile col-od">OFF</th><th class="col-champ col-hide-mobile col-od">DEF</th>' +
      '<th class="col-champ col-hide-mobile col-record">W-L</th>' +
      '<th class="divider-col">Score</th>' +
      '<th class="col-ru">Runner-Up</th><th class="col-ru col-od">Rating</th>' +
      '<th class="col-ru col-hide-mobile col-od">OFF</th><th class="col-ru col-hide-mobile col-od">DEF</th>' +
      '<th class="col-ru col-hide-mobile col-record">W-L</th>' +
      "</tr></thead><tbody>" + rows + "</tbody></table>" + footnote;
    attachLinks(historyTableWrap);
  }

  // ── Super Bowl rankings sub-view ────────────────────────────────────────

  var PRE_SB_MODES = ["best-matchup", "worst-matchup", "closest", "blowout", "upset"];
  var OFF_MODES = ["best-off-champs", "worst-off-champs"];
  var DEF_MODES = ["best-def-champs", "worst-def-champs"];

  function preSBView(t) { return Object.assign({}, t, { rating: t.rating_pre, rank: t.rank_pre, playoff_record: t.playoff_record_pre }); }
  function offView(t) { return Object.assign({}, t, { rating: t.rating_o, rank: t.rank_o }); }
  function defView(t) { return Object.assign({}, t, { rating: t.rating_d, rank: t.rank_d }); }
  function fmtSigned(n) { return (n >= 0 ? "+" : "") + n.toFixed(2); }
  function flipScore(s) {
    var m = s && s.match(/^(\d+)-(\d+)$/);
    return m ? m[2] + "-" + m[1] : s;
  }

  function rankSeasonCell(e) {
    var sb = superBowlRoman(e.season);
    var inner = sb ? e.season + '<div class="sub-line">(' + sb + ")</div>" : String(e.season);
    return '<td class="season-cell linked" data-season-link="' + e.season + '">' + inner + seasonTag(e.season) + "</td>";
  }

  function rankTeamBlock(t, bg, season, sortReact) {
    if (!t) return '<td class="' + bg + '" colspan="3">-</td>';
    var label = t.display_name || t.team;
    var slug = state.nameToSlug[t.team] || state.nameToSlug[label];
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
    var isPreSB = showCombined || showDiff;
    var loserFocal = mode === "loser-vs-champ";
    var leftLabel = loserFocal ? "Runner-Up" : "Champion";
    var rightLabel = loserFocal ? "Champion" : "Runner-Up";
    var preTag = isPreSB ? '<div class="sub-line">(pre-SB)</div>' : "";
    var metricHeader = showCombined
      ? '<th class="sort-col">Quality' + preTag + "</th>"
      : showDiff
      ? '<th class="sort-col">Pred. Diff' + preTag + "</th>"
      : "";
    var label = metricLabel || "Rating";
    var sortLeftReact = !isPreSB;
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
        '<td class="divider-col">' + displayScore + "</td>" +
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
    var isPreSB = PRE_SB_MODES.indexOf(rankType) !== -1;
    var metricLabel = isOff ? "Offense" : isDef ? "Defense" : "Rating";

    var entries = (state.championsData.NFL || []).filter(function (e) {
      if (!e.champion || !e.runner_up) return false;
      if (isOff) return e.champion.rating_o != null && e.runner_up.rating_o != null;
      if (isDef) return e.champion.rating_d != null && e.runner_up.rating_d != null;
      return e.champion.rating != null && e.runner_up.rating != null;
    });

    var rows = entries.map(function (e) {
      var c, r;
      if (isPreSB) { c = preSBView(e.champion); r = preSBView(e.runner_up); }
      else if (isOff) { c = offView(e.champion); r = offView(e.runner_up); }
      else if (isDef) { c = defView(e.champion); r = defView(e.runner_up); }
      else { c = e.champion; r = e.runner_up; }
      var hi = Math.max(c.rating, r.rating);
      var lo = Math.min(c.rating, r.rating);
      return { season: e.season, score: e.final_score || "", champ: c, loser: r, quality: hi + 2 * lo, diff: c.rating - r.rating };
    });

    var sorted, note, mode;
    switch (rankType) {
      case "best-champs":
        sorted = rows.slice().sort(function (a, b) { return b.champ.rating - a.champ.rating; }).slice(0, 10);
        note = "Top 10 champions by overall Rating. The strongest teams ever to win a Super Bowl.";
        mode = "team-vs-opp"; break;
      case "worst-champs":
        sorted = rows.slice().sort(function (a, b) { return a.champ.rating - b.champ.rating; }).slice(0, 10);
        note = "Bottom 10 champions by overall Rating. The weakest teams ever to win a Super Bowl.";
        mode = "team-vs-opp"; break;
      case "best-losers":
        sorted = rows.slice().sort(function (a, b) { return b.loser.rating - a.loser.rating; }).slice(0, 10);
        note = "Top 10 runner-ups by overall Rating. The strongest teams ever to lose a Super Bowl.";
        mode = "loser-vs-champ"; break;
      case "worst-losers":
        sorted = rows.slice().sort(function (a, b) { return a.loser.rating - b.loser.rating; }).slice(0, 10);
        note = "Bottom 10 runner-ups by overall Rating. The weakest teams ever to lose a Super Bowl.";
        mode = "loser-vs-champ"; break;
      case "best-off-champs":
        sorted = rows.slice().sort(function (a, b) { return b.champ.rating - a.champ.rating; }).slice(0, 10);
        note = "Top 10 champions by Offense rating. The most explosive offenses ever to win a Super Bowl.";
        mode = "team-vs-opp"; break;
      case "worst-off-champs":
        sorted = rows.slice().sort(function (a, b) { return a.champ.rating - b.champ.rating; }).slice(0, 10);
        note = "Bottom 10 champions by Offense rating. The weakest offenses ever to ride a championship defense.";
        mode = "team-vs-opp"; break;
      case "best-def-champs":
        sorted = rows.slice().sort(function (a, b) { return b.champ.rating - a.champ.rating; }).slice(0, 10);
        note = "Top 10 champions by Defense rating. The most suffocating defenses ever to win a Super Bowl.";
        mode = "team-vs-opp"; break;
      case "worst-def-champs":
        sorted = rows.slice().sort(function (a, b) { return a.champ.rating - b.champ.rating; }).slice(0, 10);
        note = "Bottom 10 champions by Defense rating. The weakest defenses ever to win on the back of an elite offense.";
        mode = "team-vs-opp"; break;
      case "best-matchup":
        sorted = rows.slice().sort(function (a, b) { return b.quality - a.quality; }).slice(0, 10);
        note = "Top 10 by pre-SB matchup quality. Formula: max(Rating) + 2 × min(Rating), which weights the weaker team double to reward balanced strength over one-sided star power.";
        mode = "matchup"; break;
      case "worst-matchup":
        sorted = rows.slice().sort(function (a, b) { return a.quality - b.quality; }).slice(0, 10);
        note = "Bottom 10 by pre-SB matchup quality. Formula: max(Rating) + 2 × min(Rating), which weights the weaker team double to penalize lopsided matchups over evenly-mediocre ones.";
        mode = "matchup"; break;
      case "closest":
        sorted = rows.slice().sort(function (a, b) { return Math.abs(a.diff) - Math.abs(b.diff); }).slice(0, 10);
        note = "Top 10 by smallest pre-SB rating gap. Signed diff is from the champion's POV (negative = upset).";
        mode = "spread"; break;
      case "blowout":
        sorted = rows.slice().sort(function (a, b) { return Math.abs(b.diff) - Math.abs(a.diff); }).slice(0, 10);
        note = "Top 10 by largest pre-SB rating gap. The biggest predicted mismatches, regardless of who actually won.";
        mode = "spread"; break;
      case "upset":
        sorted = rows.filter(function (r) { return r.diff < 0; }).sort(function (a, b) { return a.diff - b.diff; });
        note = sorted.length + " Super Bowls where the model picked the loser by pre-SB rating. Sorted from biggest upset down.";
        mode = "spread"; break;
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

  function pairRow(e, isPairEnd) {
    var rowClass = isPairEnd ? ' class="row-group-end"' : "";
    return (
      "<tr" + rowClass + ">" +
      rankSeasonCell(e) +
      rankTeamBlock(e.champion, "col-champ", e.season, false) +
      '<td class="divider-col">' + (e.final_score || "") + "</td>" +
      rankTeamBlock(e.runner_up, "col-ru", e.season, false) +
      "</tr>"
    );
  }

  function renderRepeatChamps() {
    var entries = (state.championsData.NFL || []).slice().sort(function (a, b) { return a.season - b.season; });
    var runs = [];
    var current = [];
    entries.forEach(function (e) {
      if (!e.champion) {
        if (current.length >= 2) runs.push(current);
        current = [];
        return;
      }
      var prev = current.length ? current[current.length - 1] : null;
      var continues = prev && prev.champion.team === e.champion.team && e.season - prev.season === 1;
      if (continues) { current.push(e); }
      else { if (current.length >= 2) runs.push(current); current = [e]; }
    });
    if (current.length >= 2) runs.push(current);
    runs.sort(function (a, b) { return b[b.length - 1].season - a[a.length - 1].season; });

    var totalSeasons = runs.reduce(function (sum, r) { return sum + r.length; }, 0);
    historyRankNote.textContent = runs.length + " repeat-championship runs (" + totalSeasons + " total seasons across consecutive titles).";
    if (!runs.length) {
      historyRankTableWrap.innerHTML = '<p class="sport-loading">No repeat champions in this dataset</p>';
      return;
    }
    var body = runs.map(function (run) {
      var rev = run.slice().reverse();
      return rev.map(function (e, i) { return pairRow(e, i === rev.length - 1); }).join("");
    }).join("");
    historyRankTableWrap.innerHTML = '<table class="sport-table"><thead><tr>' + PAIR_HEAD + "</tr></thead><tbody>" + body + "</tbody></table>";
    attachLinks(historyRankTableWrap);
  }

  function renderRematches() {
    var REMATCH_GAP_THRESHOLD = 5;
    var entries = (state.championsData.NFL || [])
      .filter(function (e) { return e.champion && e.runner_up && e.champion.rating != null && e.runner_up.rating != null; })
      .sort(function (a, b) { return a.season - b.season; });

    function pairKey(e) { return [e.champion.team, e.runner_up.team].sort().join("|"); }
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
    historyRankNote.textContent = groups.length + " Super Bowl rematch groups (" + totalMeetings + " total meetings). A group continues as long as the same two teams meet again within " + REMATCH_GAP_THRESHOLD + " years.";
    if (!groups.length) {
      historyRankTableWrap.innerHTML = '<p class="sport-loading">No qualifying rematches</p>';
      return;
    }
    var body = groups.map(function (group) {
      var rev = group.slice().reverse();
      return rev.map(function (e, i) { return pairRow(e, i === rev.length - 1); }).join("");
    }).join("");
    historyRankTableWrap.innerHTML = '<table class="sport-table"><thead><tr>' + PAIR_HEAD + "</tr></thead><tbody>" + body + "</tbody></table>";
    attachLinks(historyRankTableWrap);
  }

  function renderBiggestLeap() {
    var rows = (state.championsData.NFL || [])
      .filter(function (e) { return e.champion && e.champion.rating != null && e.champion.rating_rs != null; })
      .map(function (e) {
        var c = e.champion;
        return { e: e, c: c, rs: c.rating_rs, ps: c.rating, leap: c.rating - c.rating_rs };
      })
      .sort(function (a, b) { return b.leap - a.leap; })
      .slice(0, 10);

    historyRankNote.textContent = "Top 10 champions by rating gained from end of regular season to end of playoffs. The teams that leveled up the most over their title run.";
    if (!rows.length) {
      historyRankTableWrap.innerHTML = '<p class="sport-loading">No data</p>';
      return;
    }
    var body = rows.map(function (r, i) {
      var c = r.c;
      var label = c.display_name || c.team;
      var slug = state.nameToSlug[c.team] || state.nameToSlug[label];
      var teamTd = slug
        ? '<td class="team-cell linked" data-team-slug="' + slug + '" data-season="' + r.e.season + '">' + label + countStr(c) + "</td>"
        : '<td class="team-cell">' + label + countStr(c) + "</td>";
      var sign = r.leap >= 0 ? "+" : "";
      return (
        "<tr>" +
        '<td class="col-rank">' + (i + 1) + "</td>" +
        rankSeasonCell(r.e) +
        teamTd +
        '<td class="col-hide-mobile col-record">' + fmtRecordSmart(c.regular_record, c.playoff_record) + "</td>" +
        '<td class="rating-cell">' + r.rs.toFixed(2) + " &rarr; " + r.ps.toFixed(2) + "</td>" +
        '<td class="sort-col rating-cell col-od">' + sign + r.leap.toFixed(2) + "</td>" +
        "</tr>"
      );
    }).join("");
    historyRankTableWrap.innerHTML =
      '<table class="sport-table sport-table-narrow"><thead><tr>' +
      '<th class="col-rank">#</th><th class="col-rank">Season</th><th>Champion</th><th class="col-hide-mobile col-record">W-L</th>' +
      '<th>Rating<div class="sub-line">Season &rarr; Playoffs</div></th><th class="sort-col col-od">Rating Increase</th>' +
      "</tr></thead><tbody>" + body + "</tbody></table>";
    attachLinks(historyRankTableWrap);
  }

  function renderTitleOddsList(direction) {
    var rows = (state.championsData.NFL || [])
      .filter(function (e) { return e.champion && e.champion.rs_sb_odds != null; })
      .map(function (e) { return { e: e, c: e.champion, odds: e.champion.rs_sb_odds }; })
      .sort(function (a, b) { return direction === "high" ? b.odds - a.odds : a.odds - b.odds; })
      .slice(0, 10);

    historyRankNote.textContent = direction === "high"
      ? "Top 10 champions based on odds to win it all at the end of the regular season"
      : "Bottom 10 champions based on odds to win it all at the end of the regular season";
    if (!rows.length) {
      historyRankTableWrap.innerHTML = '<p class="sport-loading">No data</p>';
      return;
    }
    var body = rows.map(function (r, i) {
      var c = r.c;
      var label = c.display_name || c.team;
      var slug = state.nameToSlug[c.team] || state.nameToSlug[label];
      var teamTd = slug
        ? '<td class="team-cell linked" data-team-slug="' + slug + '" data-season="' + r.e.season + '">' + label + countStr(c) + "</td>"
        : '<td class="team-cell">' + label + countStr(c) + "</td>";
      var oddsRank = c.rs_sb_odds_rank != null ? String(c.rs_sb_odds_rank) : "-";
      return (
        "<tr>" +
        '<td class="col-rank">' + (i + 1) + "</td>" +
        rankSeasonCell(r.e) +
        teamTd +
        '<td class="col-hide-mobile col-record">' + fmtRecordSmart(c.regular_record, c.playoff_record) + "</td>" +
        '<td class="col-hide-mobile col-rank sport-dim-rank">' + oddsRank + "</td>" +
        '<td class="sort-col rating-cell col-od">' + oddsPct(r.odds) + "</td>" +
        "</tr>"
      );
    }).join("");
    historyRankTableWrap.innerHTML =
      '<table class="sport-table sport-table-narrow"><thead><tr>' +
      '<th class="col-rank">#</th><th class="col-rank">Season</th><th>Champion</th><th class="col-hide-mobile col-record">W-L</th>' +
      '<th class="col-hide-mobile col-rank">Odds rank</th><th class="sort-col col-od">Super Bowl odds</th>' +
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
  state.goatConf = "ALL";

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
    var teams = state.goatConf === "ALL" ? data : data.filter(function (t) { return t.conference === state.goatConf; });
    updateDisruptedNote("goatDisrupted", teams.map(function (t) { return t.season; }));
    var barSc = barScale(teams.map(function (t) { return t[pick.field]; }));

    var rows = teams.map(function (t) {
      var badge = finishBadge(t.sb_status);
      var label = (t.display_name || t.team) + (badge ? " " + badge : "");
      var slug = state.nameToSlug[t.team] || state.nameToSlug[t.display_name || t.team];
      var teamTd = slug
        ? '<td class="team-cell linked" data-team-slug="' + slug + '" data-season="' + t.season + '">' + label + "</td>"
        : '<td class="team-cell">' + label + "</td>";
      var metricCells = GOAT_METRICS.map(function (m) {
        return m.field === pick.field
          ? '<td class="col-od">' + ratingBar(t[m.field], barSc) + "</td>"
          : '<td class="rating-cell col-od col-hide-mobile">' + fmtOD(t[m.field], null) + "</td>";
      }).join("");
      return (
        "<tr>" +
        '<td class="col-rank">' + t.rank + "</td>" +
        '<td class="col-rank linked" data-season-link="' + t.season + '">' + t.season + "</td>" +
        teamTd +
        '<td class="col-hide-mobile col-conf">' + confDivBadge(t.conference, t.division, t.division_winner, t.sb_status) + "</td>" +
        '<td class="col-hide-mobile col-record">' + fmtRecordSmart(t.regular_record, t.playoff_record) + "</td>" +
        metricCells +
        "</tr>"
      );
    }).join("");

    var headerCells = GOAT_METRICS.map(function (m) {
      return '<th class="col-od' + (m.field === pick.field ? "" : " col-hide-mobile") + '">' + m.label + "</th>";
    }).join("");

    goatTableWrap.innerHTML =
      '<table class="sport-table"><thead><tr>' +
      '<th class="col-rank">All-time rank</th><th class="col-rank">Season</th><th>Team</th>' +
      '<th class="col-hide-mobile col-conf">Conf</th><th class="col-hide-mobile col-record">W-L</th>' +
      headerCells +
      "</tr></thead><tbody>" + rows + "</tbody></table>";
    attachLinks(goatTableWrap);
  }

  buildPills("goatConfPills", state.goatConf, function (v) { state.goatConf = v; renderGoat(); writeUrl(); }, [
    { value: "ALL", label: "All" }, { value: "AFC", label: "AFC" }, { value: "NFC", label: "NFC" },
  ]);
  buildPills("goatMetricPills", state.goatMetric, function (v) { state.goatMetric = v; renderGoat(); writeUrl(); }, [
    { value: "react", label: "Rating (overall)" }, { value: "o", label: "Offense only" }, { value: "d", label: "Defense only" },
  ]);
  buildPills("goatModePills", state.goatMode, function (v) { state.goatMode = v; renderGoat(); writeUrl(); }, [
    { value: "rs", label: "End of regular season" }, { value: "ps", label: "End of playoffs" },
  ]);

  // ═══════════════════════════════ Weekly Matchups ════════════════════════
  // Every game of a week, previewed from DILLON's ratings going into it: win
  // probability, line, projected score, and the stakes (each team's playoff
  // and Super Bowl odds with a win vs a loss, from simulations of the rest of
  // the season split by that game's result). Results + DILLON's record once
  // played. Data: weekly_matchups/<season>.json. Purely for fun.

  var wmNav = document.getElementById("nflWmNav");
  var wmNote = document.getElementById("wmNote");
  var wmSeasonSelect = document.getElementById("wmSeasonSelect");
  var wmWeekSelect = document.getElementById("wmWeekSelect");
  var wmSortPills = document.getElementById("wmSortPills");
  // Sort choice persists across weeks/seasons and visits (per device).
  state.wmSort = "juice";
  try { if (localStorage.getItem("dillonWmSort") === "kickoff") state.wmSort = "kickoff"; } catch (e) {}
  state.wmDefaultWeek = {};
  function syncWmSortPills() {
    wmSortPills.querySelectorAll(".pill").forEach(function (p) { p.classList.toggle("active", p.dataset.wmsort === state.wmSort); });
  }
  syncWmSortPills();
  wmSortPills.addEventListener("click", function (e) {
    var btn = e.target.closest(".pill");
    if (!btn || btn.dataset.wmsort === state.wmSort) return;
    state.wmSort = btn.dataset.wmsort;
    try { localStorage.setItem("dillonWmSort", state.wmSort); } catch (err) {}
    syncWmSortPills();
    renderWeeklyMatchups();
    writeUrl();
  });
  var wmStamp = document.getElementById("wmStamp");
  var wmWrap = document.getElementById("wmWrap");
  state.wmSeasons = {};

  var WM_QUALITY_TITLE = "How good and how even the matchup is: both teams' ratings and how close DILLON has the game. 0-100, ranked against every game.";
  var WM_STAKES_TITLE = "How much the result swings both teams' playoff and Super Bowl odds. 0-100, ranked against every game.";
  var WM_JUICE_TITLE = "Quality and Stakes combined (their geometric mean). A game needs both to score high.";
  var WM_PS_WEEKS = { 101: "Wild Card", 102: "Divisional Round", 103: "Conference Championships", 104: "Super Bowl" };
  function wmWeekLabel(w) { return WM_PS_WEEKS[w] || "Week " + w; }
  function wmNick(name) {
    if (/Football Team$/.test(name)) return "Washington";
    var parts = name.split(" ");
    return parts[parts.length - 1];
  }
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
  function wmSwing(s) { return s.po_win == null ? 0 : s.po_win - s.po_loss; }

  function wmPick(g) {
    var home = g.p_home >= 0.5;
    return { team: home ? g.home : g.away, p: home ? g.p_home : 1 - g.p_home, home: home };
  }
  function wmLine(g) {
    if (Math.abs(g.line) < 0.25) return "Pick'em";
    return wmNick(g.line > 0 ? g.home : g.away) + " by " + Math.abs(g.line);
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
        return '<option value="' + w.week + '">' + wmWeekLabel(w.week) + "</option>";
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
      if (key === "po") {
        if (s.po_win == null) return "";
        return '<div class="wm-stake">' + wmPct(s.po_win) + ' <span class="wm-dim">/</span> ' + wmPct(s.po_loss) + "</div>";
      }
      return '<div class="wm-stake">' + wmPct(s.sb_win) + ' <span class="wm-dim">/</span> ' + (ps ? "out" : wmPct(s.sb_loss)) + "</div>";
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
    return "<div>" + g.away + " " + g.result.away + wlt(g.result.away, g.result.home) + "</div>" +
      "<div>" + g.home + " " + g.result.home + wlt(g.result.home, g.result.away) + "</div>" +
      (wmKickoff(g) ? '<div class="wm-mark-line sub-line-italic">' + mark + "</div>" : "");
  }


  function renderWeeklyMatchups() {
    var d = state.wmSeasons[state.wmSeason];
    if (!d) return;
    var week = Number(wmWeekSelect.value);
    var wk = d.weeks.filter(function (w) { return w.week === week; })[0];
    var ps = week >= 100;
    wmNote.textContent = "Win probability, line, and O/U for every game from DILLON's ratings going into the week. " +
      "Stakes show each team's playoff and Super Bowl odds with a win and with a loss.";

    // DILLON's record picking winners: this week, and the season through it.
    function tally(weeks) {
      var w = 0, l = 0;
      weeks.forEach(function (x) { x.games.forEach(function (g) { var c = wmCorrect(g); if (c === true) w++; else if (c === false) l++; }); });
      return [w, l];
    }
    var thisWk = tally([wk]);
    // Regular season and playoffs split once the view reaches the playoffs.
    var season = tally(d.weeks.filter(function (w) { return w.week <= week && w.week < 100; }));
    var playoffs = tally(d.weeks.filter(function (w) { return w.week <= week && w.week >= 100; }));
    var stamp = '<span class="wc-md-label">DILLON pick record</span>';
    // Broadest first: season (or regular season), playoffs, then this week.
    if (season[0] + season[1]) stamp += '<span class="wc-result">' + d.season + (ps ? " regular season" : " season") + " <b>" + season[0] + "-" + season[1] + "</b></span>";
    if (ps && playoffs[0] + playoffs[1]) stamp += '<span class="wc-result">' + d.season + " playoffs <b>" + playoffs[0] + "-" + playoffs[1] + "</b></span>";
    if (thisWk[0] + thisWk[1]) stamp += '<span class="wc-result">' + wmWeekLabel(week) + " <b>" + thisWk[0] + "-" + thisWk[1] + "</b></span>";
    wmStamp.innerHTML = stamp;

    var byJuice = function (a, b) { return (b.juice || 0) - (a.juice || 0); };
    var games = wk.games.slice().sort(byJuice);

    // Markers: the game of the week (top Juice) and upset-watch picks
    // (DILLON favors the team with the worse record). Set before any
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
      if (ps) return false;
      var pk = wmPick(g);
      return wmPctOf(pk.home ? g.home_record : g.away_record) < wmPctOf(pk.home ? g.away_record : g.home_record);
    }
    var nUpset = games.filter(isUpset).length;
    wmStamp.innerHTML += '<span class="wm-legend">&#11088; Game of the week</span>' +
      (nUpset ? '<span class="wm-legend" title="DILLON favors the team with the worse record">&#9889; Upset watch</span>' : "");

    var rows = games.map(function (g) {
      var pk = wmPick(g);
      var mark = (g === gotw ? "&#11088;" : "") + (isUpset(g) ? "&#9889;" : "");
      return '<tr' + (g === gotw ? ' class="wm-gotw"' : "") + ">" +
        '<td class="wm-mark">' + mark + "</td>" +
        '<td class="wm-matchup"><div><span class="wm-at"></span><span class="wm-rank">' + (g.away_rank || "") + "</span>" + wmTeamLink(g.away, d.season) + ' <span class="wm-dim">' + g.away_record + "</span></div>" +
        '<div><span class="wm-at">' + (g.neutral ? "vs." : "@") + '</span><span class="wm-rank">' + (g.home_rank || "") + "</span>" + wmTeamLink(g.home, d.season) + ' <span class="wm-dim">' + g.home_record + "</span></div>" +
          (wmKickoff(g) ? '<div class="wm-kick sub-line-italic">' + wmKickoff(g) + "</div>" : "") + "</td>" +
        '<td class="col-od col-hide-mobile">' + g.quality + "</td>" +
        '<td class="col-od col-hide-mobile">' + g.stakes_score + "</td>" +
        '<td class="col-od wm-juice">' + g.juice + "</td>" +
        '<td class="col-od"><div class="od-val">' + wmNick(pk.team) + '</div><div class="od-rank">' + wmPct(pk.p) + "</div></td>" +
        '<td class="col-hide-mobile">' + wmLine(g) + "</td>" +
        '<td class="col-od col-hide-mobile">' + (g.total != null ? g.total.toFixed(1) : "-") + "</td>" +
        (ps ? "" : "<td>" + wmStakesLines(g, "po", ps) + "</td>") +
        '<td class="' + (ps ? "" : "col-hide-mobile") + '">' + wmStakesLines(g, "sb", ps) + "</td>" +
        '<td class="wm-result">' + wmResult(g) + "</td>" +
        "</tr>";
    }).join("");
    wmWrap.innerHTML =
      '<table class="sport-table wm-table"><thead><tr>' +
      '<th class="wm-mark"></th>' + "<th>Matchup</th>" +
      '<th class="col-od col-hide-mobile" title="' + WM_QUALITY_TITLE + '">Quality</th>' +
      '<th class="col-od col-hide-mobile" title="' + WM_STAKES_TITLE + '">Stakes</th>' +
      '<th class="col-od" title="' + WM_JUICE_TITLE + '">Juice</th>' +
      "<th class=\"col-od\">DILLON pick</th><th class=\"col-hide-mobile\">DILLON Line</th><th class=\"col-od col-hide-mobile\">DILLON O/U</th>" +
      (ps ? "" : '<th title="Playoff odds with a win / with a loss">Playoff Odds (W/L)</th>') +
      '<th class="' + (ps ? "" : "col-hide-mobile") + '" title="Super Bowl odds with a win / with a loss">SB Odds (W/L)</th>' +
      "<th>Result</th></tr></thead><tbody>" + rows + "</tbody></table>";
    attachLinks(wmWrap);
  }

  // ═══════════════════════════════ Rivalries ══════════════════════════════
  // Every pair of franchises that has met (rivalries/index.json), sortable by
  // any column, plus one page per pair (rivalries/pairs/<A>__<B>.json): the
  // series, each team's side of it, and every meeting with the Weekly
  // Matchups numbers going in. Teams are DILLON's franchises: a rename stays
  // one team, a relocation starts a new one.

  var rvNav = document.getElementById("nflRvNav");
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
  var RV_ZEIT_TITLE = "Recent meetings, playoff games, Conference Championships and Super Bowls, Juice";
  var RV_LEG_TITLE = "All-time meetings, playoff games, Conference Championships and Super Bowls, matchup quality";
  var RV_ADJ_TITLE = function (m) { return "Average " + m + " of their meetings, recent seasons weighted more"; };
  var RV_HIGH_TITLE = function () { return "Meetings at 80 or more, last 30 seasons"; };
  function rvNum(v) { return v == null ? '<span class="wm-dim">-</span>' : Math.round(v); }

  function rvName(team) { return state.rvCurrent[team] || team; }
  function rvNick(team) { return wmNick(rvName(team)); }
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
  var RV_PS_SHORT = { 101: "Wild Card", 102: "Divisional Round", 103: "Conference Championship", 104: "Super Bowl" };   // one game, so singular
  function rvWeekShort(w) { return RV_PS_SHORT[w] || "Week " + w; }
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
      x.season + " " + rvWeekShort(x.week) + "</div>";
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
    { key: "series", label: "Series", cls: "col-od", title: "Series leader and record", val: function (p) { return p.balance; }, html: function (p) { return rvLead2(p, p.a_w, p.b_w, p.ties); } },
    { key: "ps", label: "Playoffs", cls: "col-od", val: function (p) { return p.ps_games; }, html: function (p) { return rvCount(p.ps_games, p.ps_record, p); } },
    { key: "sb", label: "Super Bowls", cls: "col-od rv-hide-720", val: function (p) { return p.sb_games; }, html: function (p) { return rvCount(p.sb_games, p.sb_record, p); } },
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
    rvWrap.innerHTML = '<table class="sport-table rv-table"><thead><tr><th class="col-num">Rank</th><th>Rivalry</th>' +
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
        .catch(function () { rvMeetWrap.innerHTML = '<p class="sport-loading">These two have not met since 1970</p>'; });
    }
    rvNote.textContent = "";
    rvWrap.innerHTML = '<table class="sport-table rv-table"><thead><tr><th class="col-num">Rank</th>' +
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

  // Each team's side: wins by venue, playoff and Super Bowl wins, scoring.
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
      home: m.home_name, away: m.away_name, neutral: m.neutral, kickoff: m.kickoff, date: m.kickoff ? null : m.date,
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

  // ── Rating timeline: both teams' DILLON rating from the first meeting on.
  // Each team keeps one of its two colors for the whole chart, whichever pair
  // of colors differs most (current colors, light theme), so no two rivals
  // share a look. Meetings sit on the winner's line: playoff games larger,
  // Super Bowls a star. A season a team didn't exist breaks its line.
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
  // x = season + position in it (weeks 1-18, then the playoff rounds).
  function rvX(season, week) { return season + (week < 100 ? week : 18 + (week - 100)) / 23; }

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
        lines.push(rvWeekShort(m.week) + ": " + (w ? rvNick(w) + " " + sc : "Tie " + sc));
      });
    } else {
      var parts = {}, keys = [];
      gs.forEach(function (m) {
        var k = m.week >= 100 ? rvWeekShort(m.week) : "Regular season";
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
      // A season with no color era (some teams' 1970) borrows the nearest one.
      function cols(t, s) {
        if (!TC) return null;
        for (var k = 0; k <= 10; k++) {
          var c = TC.line("NFL", t, s + k) || TC.line("NFL", t, s - k);
          if (c) return c;
        }
        return TC.line("NFL", t, null);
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
      // Same range as the Team Summary chart: +/-10 at least, out to the
      // peak rating (+12% room), capped at +/-24; guides at +/-10.
      var RV_D_DEFAULT = 10, RV_D_CAP = 24;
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
      // that season (a playoff win shows as a larger ring, a Super Bowl win as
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
        // Super Bowl), replacing its dot, so a split between the regular-season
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
        '<span><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="5.5" fill="var(--muted)" stroke="var(--fg)" stroke-width="1.4"/></svg>Playoff win</span>' +
        '<span><svg width="18" height="18" aria-hidden="true"><polygon points="9,1 10.9,6.4 16.6,6.5 12,10 13.7,15.5 9,12.2 4.3,15.5 6,10 1.4,6.5 7.1,6.4" fill="var(--muted)" stroke="var(--fg)" stroke-width="1"/></svg>Super Bowl win</span>' +
        '<span><svg width="10" height="16" aria-hidden="true"><line x1="5" y1="2" x2="5" y2="14" stroke="var(--muted)" stroke-width="1.2" stroke-dasharray="2,2.5"/></svg>Regular season tie</span>';
    }).catch(function () { rvChartBox.hidden = true; });
  }

  function renderRivalryDetail(d, ta, tb) {
    var stamp = "";
    if (d.upcoming) {
      var u = d.upcoming, g = rvGameObj(Object.assign({}, u, { home_pts: null, away_pts: null }));
      var pk = wmPick(Object.assign(g, { home: u.home_name, away: u.away_name }));
      stamp += '<span class="wc-md-label">Next meeting</span><span class="wc-result">' + u.season + " " + wmWeekLabel(u.week) +
        (wmKickoff(u) ? " &middot; " + wmKickoff(u) : "") + " &middot; DILLON pick <b>" + wmNick(pk.team) + " " + wmPct(pk.p) + "</b></span>";
    }
    rvStamp.innerHTML = stamp;

    var sides = [ta, tb].map(function (t) { return { team: t, s: rvSplit(d, t) }; });
    function rec(w, l, t) { return w + "-" + l + (t ? "-" + t : ""); }
    rvSplitWrap.innerHTML = '<table class="sport-table rv-split-table"><thead><tr><th>Team</th><th>W-L</th>' +
      '<th class="col-hide-mobile">Home</th><th class="col-hide-mobile">Away</th><th class="col-hide-mobile rv-hide-t">Neutral</th>' +
      "<th>Playoffs</th><th class=\"col-hide-mobile\">Super Bowls</th>" +
      '<th class="col-od col-hide-mobile rv-hide-t" title="Points per meeting">PPG</th><th class="col-hide-mobile rv-hide-m8">Biggest Win</th></tr></thead><tbody>' +
      sides.map(function (x) {
        var s = x.s, n = s.w + s.l + s.t, b = s.best;
        var big = b ? b.us + "-" + b.them + '<div class="sub-line-italic">' + b.m.season + " " + wmWeekLabel(b.m.week) + "</div>" : "-";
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
    return slug ? '<span class="team-link linked" data-team-slug="' + slug + '" data-season="' + season + '" title="' + name + '">' + wmNick(name) + "</span>" : wmNick(name);
  }
  // Phones fold the score into the matchup cell (Result column hidden there).
  function rvMScore(g, side) {
    var us = g.result[side], them = g.result[side === "home" ? "away" : "home"];
    return ' <span class="rv-mscore' + (us > them ? " rv-win" : "") + '">' + us + "</span>";
  }
  function rvResult(g) {
    var h = g.result.home, a = g.result.away;
    var ok = g.p_home == null ? null : wmCorrect(g);   // 1970: no pick
    var mark = ok == null ? "" : (ok ? ' <span class="wc-w">&#10003;</span>' : ' <span class="wc-l">&#10007;</span>');
    if (h === a) return '<span class="wc-t">T</span> ' + h + "-" + a + mark;
    return wmNick(h > a ? g.home : g.away) + " " + Math.max(h, a) + "-" + Math.min(h, a) + mark;
  }

  // NFL pairs meet 1-3 times a season, so seasons start open; a sport with
  // many meetings a season would start them collapsed.
  var RV_COLLAPSED_DEFAULT = false;
  state.rvOpen = {};
  // Each team's final regular-season record and DILLON rank that season, from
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
      else { var win = m.home_pts > m.away_pts ? m.home : m.away; w[win] = (w[win] || 0) + 1; if (m.week >= 100) po.push(rvNick(win) + " won the " + rvWeekShort(m.week)); }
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
      if (a == null || b == null) return a == null ? (b == null ? 0 : 1) : -1;   // 1970 (no metrics) sorts last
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
        td("date", m.season + '<div class="sub-line-italic rv-round">' + rvWeekShort(m.week) + "</div>", "col-hide-mobile rv-hide-720") +
        '<td class="wm-matchup"><div><span class="wm-at"></span><span class="wm-rank">' + (g.away_rank || "") + "</span>" + rvNickLink(g.away, m.season) + rvMScore(g, "away") + ' <span class="wm-dim rv-mrec">' + g.away_record + "</span></div>" +
        '<div><span class="wm-at">' + (g.neutral ? "vs." : "@") + '</span><span class="wm-rank">' + (g.home_rank || "") + "</span>" + rvNickLink(g.home, m.season) + rvMScore(g, "home") + ' <span class="wm-dim rv-mrec">' + g.home_record + "</span></div>" +
        (wmKickoff(g) ? '<div class="wm-kick sub-line-italic">' + wmKickoff(g) + "</div>" : "") + "</td>" +
        td("quality", has ? m.quality : "-", "col-od col-hide-mobile rv-hide-m8") +
        td("stakes", has ? m.stakes : "-", "col-od col-hide-mobile rv-hide-m8") +
        td("juice", has ? m.juice : "-", "col-od wm-juice") +
        '<td class="col-od col-hide-mobile">' + (pk ? '<div class="od-val">' + wmNick(pk.team) + '</div><div class="od-rank">' + wmPct(pk.p) + "</div>" : "-") + "</td>" +
        '<td class="col-hide-tablet">' + (has && !ps ? wmStakesLines(g, "po", ps) : "-") + "</td>" +
        '<td class="col-hide-tablet">' + (has ? wmStakesLines(g, "sb", ps) : "-") + "</td>" +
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
      '<th class="col-od col-hide-mobile">DILLON pick</th><th class="col-hide-tablet" title="Playoff odds with a win / with a loss">Playoff Odds (W/L)</th>' +
      '<th class="col-hide-tablet" title="Super Bowl odds with a win / with a loss">SB Odds (W/L)</th><th class="col-hide-mobile">Result</th></tr></thead><tbody>' + rows + "</tbody></table>";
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

  // ═══════════════════════════════ NFL Playoffs ═══════════════════════════
  // Knockout odds, ported from MESSI's World Cup grid (same code as sports-wnba.js,
  // plus match scores and penalties for single-match rounds). Data: per-season
  // snapshots from the end of the regular season on (playoff_odds/<season>.json).
  // The tab always shows, defaulting to the newest postseason with data (the
  // current one once its regular season is over, else last year's).

  var poNav = document.getElementById("nflPoNav");
  var poTitle = document.getElementById("poTitle");
  var poNote = document.getElementById("poNote");
  var poSeasonSelect = document.getElementById("poSeasonSelect");
  var poDateSelect = document.getElementById("poDateSelect");
  var poStamp = document.getElementById("poStamp");
  var poWrap = document.getElementById("poWrap");
  state.poSeasons = {};

  function loadPlayoffOdds() {
    return fetch(BASE + "/playoff_odds/index.json")
      .then(function (r) { return r.json(); })
      .then(function (idx) {
        state.poIndex = idx;
        if (!idx.seasons.length) return;
        poNav.hidden = false;
        poSeasonSelect.innerHTML = idx.seasons.map(function (y) { return '<option value="' + y + '">' + y + "</option>"; }).join("");
        poSeasonSelect.onchange = function () { loadPoSeason(Number(poSeasonSelect.value), null).then(function () { writeUrl(); }); };
        return loadPoSeason(idx.seasons[0], null).then(function () {
          // Land here while the current season's playoffs are undecided.
          var snaps = state.poSeasons[idx.seasons[0]].snapshots;
          var last = snaps[snaps.length - 1];
          var live = idx.seasons[0] === idx.current_season && last.stage !== "Champion";
          if (live && !state.userPickedTab) activateTab("playoff-odds");
        });
      })
      .catch(function () {});
  }

  function loadPoSeason(season, date) {
    var have = state.poSeasons[season];
    var p = have ? Promise.resolve(have) : fetch(BASE + "/playoff_odds/" + season + ".json").then(function (r) { return r.json(); });
    return p.then(function (d) {
      state.poSeasons[season] = d;
      state.poSeason = season;
      poSeasonSelect.value = String(season);
      var snaps = d.snapshots;
      poDateSelect.innerHTML = snaps.slice().reverse().map(function (s) {
        return '<option value="' + s.date + '">' + s.date + " | " + s.stage + "</option>";
      }).join("");
      poDateSelect.value = date || snaps[snaps.length - 1].date;
      poDateSelect.onchange = function () { renderPlayoffOdds(); writeUrl(); };
      renderPlayoffOdds();
    });
  }

  function renderPlayoffOdds() {
    var d = state.poSeasons[state.poSeason];
    if (!d) return;
    var view = d.snapshots.filter(function (s) { return s.date === poDateSelect.value; })[0] || d.snapshots[d.snapshots.length - 1];
    var short = d.rounds_short;
    var nR = short.length;
    poTitle.textContent = d.season + " NFL Playoffs 🏆 Win Probability";
    poNote.textContent = (view.n_sims || state.poIndex.n_sims || 0).toLocaleString() + " Monte Carlo simulations · each column is the chance to advance past that round";

    if (view.results && view.results.length) {
      poStamp.innerHTML = '<span class="wc-md-label">Results · ' + view.date + "</span>" + view.results.map(function (g) {
        var so = g.pens ? ' <span class="wc-so">(pens)</span>' : "";
        return '<span class="wc-result">' + g.home + " <b>" + g.hp + "-" + g.vp + "</b> " + g.away + so + "</span>";
      }).join("");
    } else {
      poStamp.innerHTML = '<span class="wc-md-label">' + view.stage + "</span>";
    }

    var teams = view.teams.map(function (t) {
      var byRound = {};
      t.series.forEach(function (x) { byRound[x.round] = x; });
      // Round the team was knocked out in (latest lost matchup). Counting
      // matchups played instead misorders brackets with byes or play-ins.
      var out = -1;
      t.series.forEach(function (x) { if (x.done && !x.won) out = Math.max(out, short.indexOf(x.round)); });
      return Object.assign({}, t, { _by: byRound, _out: out });
    });
    var ordered = teams.slice().sort(function (a, b) {
      if (!a.eliminated !== !b.eliminated) return a.eliminated ? 1 : -1;
      if (!a.eliminated) return b.adv[nR - 1] - a.adv[nR - 1];
      return (b._out - a._out) || (b.rating - a.rating);
    });

    function pct(v) { return oddsPct(v); }
    var MAXA = 0.70;
    var alive = teams.filter(function (t) { return !t.eliminated; });
    var range = short.map(function (rd, k) {
      var vs = alive.filter(function (t) { return !(t._by[rd] && t._by[rd].done) && k + 1 >= t.enter; }).map(function (t) { return t.adv[k]; });
      return [vs.length ? Math.min.apply(null, vs) : Infinity, vs.length ? Math.max.apply(null, vs) : -Infinity];
    });
    function heat(v, r) {
      var lo = r[0], hi = r[1];
      if (!isFinite(lo) || hi <= lo) return "background:color-mix(in srgb, var(--accent) 6%, #fff)";
      var x = Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
      if (x >= 0.5) return "background:color-mix(in srgb, var(--accent) " + ((x - 0.5) * 2 * MAXA * 100).toFixed(1) + "%, #fff)";
      return "background:color-mix(in srgb, var(--accent-2) " + ((0.5 - x) * 2 * MAXA * 100).toFixed(1) + "%, #fff)";
    }
    function cell(t, k) {
      var rd = short[k];
      var cls = "col-od wc-heat" + (k === nR - 1 ? " wc-champ-cell" : "") + (k < nR - 2 ? " col-hide-mobile" : "");
      var x = t._by[rd];
      if (x && x.done) return '<td class="' + cls + '"><span class="' + (x.won ? "wc-w" : "wc-l") + ' wc-wl">' + (x.won ? "W" : "L") + "</span></td>";
      if (k + 1 < t.enter) return '<td class="' + cls + '"><span style="color:var(--muted)">bye</span></td>';
      if (t.eliminated) return '<td class="' + cls + '"><span style="color:var(--muted)">-</span></td>';
      // Series under way: its score sits under the odds until it's clinched.
      var inner = x && (x.w || x.l)
        ? '<div class="od-val">' + pct(t.adv[k]) + '</div><div class="od-rank" style="color:inherit;opacity:0.75">' + x.w + "-" + x.l + "</div>"
        : pct(t.adv[k]);
      return '<td class="' + cls + '" style="' + heat(t.adv[k], range[k]) + '">' + inner + "</td>";
    }
    function resultsCell(t) {
      var lines = t.series.slice().reverse().map(function (x) {
        var rd = '<span class="wc-rd">' + x.round + "</span>";
        var opp = '<span class="wc-vs">vs. ' + x.opp + "</span>";
        if (!x.w && !x.l) return rd + " " + opp;
        if (x.score) {
          var p = x.pens ? ' <span class="wc-so">p</span>' : "";
          return rd + ' <span class="' + (x.won ? "wc-w" : "wc-l") + '">' + (x.won ? "W" : "L") + " " + x.score + p + "</span> " + opp;
        }
        // Best-of-3 Round One: a series record, labeled so it doesn't read as a score.
        var score = x.w + "-" + x.l + (x.best_of === 3 ? " series" : "");
        if (!x.done) return rd + " <b>" + score + "</b> " + opp;
        return rd + ' <span class="' + (x.won ? "wc-w" : "wc-l") + '">' + (x.won ? "W" : "L") + " " + score + "</span> " + opp;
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
      '<th style="text-align:center;width:56px">Seed</th><th style="width:152px">Team</th>' +
      '<th class="col-od" style="width:60px">Rating</th>' +
      '<th class="col-hide-mobile col-od" style="width:56px">OFF</th>' +
      '<th class="col-hide-mobile col-od" style="width:56px">DEF</th>' +
      "<th>Results</th>" + heads +
      "</tr></thead><tbody>" + rows + "</tbody></table>";
    attachLinks(poWrap);
  }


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
          var dot = window.TeamColors ? TeamColors.dot("NFL", opp, season) : "";
          return '<tr><td class="rank">' + (i + 1) + "</td>" +
            '<td class="name"><button type="button" class="ts-rival" data-opp="' + state.nameToSlug[opp] + '" data-season="' + season + '" title="' + oppName + '">' +
            '<span class="top5-name-inner"><span class="top5-name-text">' + dot + wmNick(oppName) + "</span></span></button></td>" +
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

  // ═══════════════════════════════ Podcast ═══════════════════════════════
  // Fake Takes: NFL episodes, oldest first; the player shows the newest. Dates are M/D/YYYY like the rest of the fleet.
  var FT_EPISODES = [
    { youtube: "ZJAtbLnoYMU", title: "Week 13 Review and Week 14 Picks", date: "12/9/2026", runtime: "7:30", thumb: "/img/fake-takes/thumb-2026-wk14.jpg" },
    { youtube: "lcp8AjSxcKM", title: "Week 14 Review and Week 15 Picks", date: "12/15/2026", runtime: "6:45", thumb: "/img/fake-takes/thumb-2026-wk15.jpg" },
    { youtube: "mifUgTPNkJ4", title: "Week 16 Review and Week 17 Picks", date: "12/29/2026", runtime: "6:23", thumb: "/img/fake-takes/thumb-2026-wk17.jpg" },
  ];
  function ftEsc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  // Mirrors the Post-Mortem page: the player shows one episode (the newest by default), and All Episodes lists
  // every one, newest first; clicking a card plays it in the player.
  function ftShow(ep, autoplay) {
    var pl = document.getElementById("ftkPlayer"), meta = document.getElementById("ftkMeta");
    var name = "Fake Takes: NFL · " + ep.title, newest = FT_EPISODES[FT_EPISODES.length - 1];
    if (autoplay) {
      pl.innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' + ep.youtube + '?autoplay=1&rel=0" title="' + ftEsc(name) + '" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>';
    } else {
      pl.innerHTML = '<button type="button" aria-label="Play ' + ftEsc(name) + '"><img src="' + ep.thumb + '" alt=""><span class="ftk-play"></span></button>';
      pl.querySelector("button").addEventListener("click", function () { ftShow(ep, true); });
    }
    document.getElementById("ftkLabel").textContent = ep === newest ? "Latest Episode" : "Now Playing";
    meta.innerHTML = '<span class="ftk-title">' + ftEsc(name) + '</span><span class="ftk-when">' + ep.date + " · " + ep.runtime +
      ' <a class="ftk-yt" href="https://www.youtube.com/watch?v=' + ep.youtube + '" target="_blank" rel="noopener">Open on YouTube ↗</a></span>';
    ftList(ep);
  }
  function ftList(current) {
    var list = FT_EPISODES.slice().reverse(), el = document.getElementById("ftkEpisodes");
    if (!el) return;
    el.innerHTML = list.map(function (ep, i) {
      return '<div class="ftk-ep' + (ep === current ? " now" : "") + '">' +
        '<button type="button" class="ftk-ep-btn" data-i="' + i + '" aria-label="Play Fake Takes: NFL · ' + ftEsc(ep.title) + '">' +
        '<img src="' + ep.thumb + '" alt="" loading="lazy"><span class="ftk-ep-meta">' +
        (ep === current ? '<span class="ftk-now">Now playing</span>' : "") +
        '<span class="ftk-ep-title">' + ftEsc(ep.title) + '</span></span></button>' +
        '<div class="ftk-ep-row"><span class="ftk-when">' + ep.date + " · " + ep.runtime + '</span>' +
        '<a class="ftk-yt" href="https://www.youtube.com/watch?v=' + ep.youtube + '" target="_blank" rel="noopener">Open on YouTube ↗</a></div></div>';
    }).join("");
    Array.prototype.forEach.call(el.querySelectorAll(".ftk-ep-btn"), function (b) {
      b.addEventListener("click", function () {
        ftShow(list[+b.dataset.i], true);
        document.getElementById("ftkLabel").scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
  }
  function renderPodcast() {
    var ep = FT_EPISODES[FT_EPISODES.length - 1], pl = document.getElementById("ftkPlayer");
    if (!ep || !pl || pl.dataset.done) return;
    pl.dataset.done = "1";
    ftShow(ep, false);
  }

  // ═══════════════════════════════ URL state ═══════════════════════════════
  // Shareable URLs (see sports-url.js): per tab, which settings go in the
  // address bar and how a link restores them.

  var U = window.SportUrl;
  var url = null;
  function writeUrl(push) { if (url) url.write(push); }

  var URL_TABS = {
    "standings": {
      query: function (add) {
        if (!state.seasonData) return;
        var snaps = state.seasonData.snapshots, i = Number(weekSelect.value);
        if (state.seasonData.season !== state.seasonsIndex.seasons[0]) add("season", state.seasonData.season);
        if (snaps[i] && i !== snaps.length - 1) add("week", snaps[i].date);
        if (state.standingsConf !== "ALL") add("conf", state.standingsConf);
      },
      apply: function (p) {
        state.standingsConf = U.pick(p.get("conf"), CONFERENCES, "ALL");
        U.setPills("nflConfPills", state.standingsConf);
        var season = U.seasonFrom(p.get("season"), state.seasonsIndex.seasons);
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
        if (state.tsConf !== "ALL") add("conf", state.tsConf);
      },
      apply: function (p) {
        state.tsConf = U.pick(p.get("conf"), CONFERENCES, "ALL");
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
    "playoff-odds": {
      query: function (add) {
        var d = state.poSeasons[state.poSeason];
        if (!d) return;
        if (state.poSeason !== state.poIndex.seasons[0]) add("season", state.poSeason);
        if (poDateSelect.value !== d.snapshots[d.snapshots.length - 1].date) add("date", poDateSelect.value);
      },
      apply: function (p) {
        var season = U.seasonFrom(p.get("season"), state.poIndex.seasons);
        return loadPoSeason(season, null).then(function () {
          var date = p.get("date");
          if (U.hasOption(poDateSelect, date)) { poDateSelect.value = date; renderPlayoffOdds(); }
        });
      },
    },
    "league-history": {
      query: function (add) {
        if (document.getElementById("historyRankingsView").hidden) return;
        // A category's first list is its default, so only later lists need naming.
        var active = document.querySelector("#historyRankPills .pill.active");
        if (!active) return;
        if (active === U.findPill("historyRankPills", "cat", active.dataset.cat)) add("list", active.dataset.cat);
        else add("rank", active.dataset.rank);
      },
      apply: function (p) {
        var rankBtn = p.get("rank") ? U.findPill("historyRankPills", "rank", p.get("rank")) : null;
        var cat = rankBtn ? rankBtn.dataset.cat : p.get("list");
        var viewBtn = (cat && U.findPill("historyViewPills", "cat", cat)) || U.findPill("historyViewPills", "hview", "list");
        document.querySelectorAll("#historyViewPills .pill").forEach(function (b) { b.classList.toggle("active", b === viewBtn); });
        var view = viewBtn.dataset.hview;
        document.getElementById("historyListView").hidden = view !== "list";
        document.getElementById("historyRankingsView").hidden = view !== "rankings";
        if (view === "rankings") {
          document.querySelectorAll("#historyRankPills .pill").forEach(function (b) { b.classList.toggle("active", b === rankBtn); });
          showRankCategory(viewBtn.dataset.cat);
        }
      },
    },
    "podcast": {
      query: function () {},
      apply: function () { renderPodcast(); return Promise.resolve(); },
    },
    "goat": {
      query: function (add) {
        if (state.goatMode === "rs") add("mode", "rs");
        if (state.goatMetric !== "react") add("metric", state.goatMetric);
        if (state.goatConf !== "ALL") add("conf", state.goatConf);
      },
      apply: function (p) {
        state.goatMode = p.get("mode") === "rs" ? "rs" : "ps";
        state.goatMetric = U.pick(p.get("metric"), ["o", "d"], "react");
        state.goatConf = U.pick(p.get("conf"), CONFERENCES, "ALL");
        U.setPills("goatModePills", state.goatMode);
        U.setPills("goatMetricPills", state.goatMetric);
        U.setPills("goatConfPills", state.goatConf);
        if (state.goatData) renderGoat();
      },
    },
  };

  // ═══════════════════════════════ init ═══════════════════════════════

  // Any link beats the live-playoffs landing.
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
    buildPills("nflConfPills", state.standingsConf, function (v) { state.standingsConf = v; renderStandings(); writeUrl(); }, [
      { value: "ALL", label: "All" }, { value: "AFC", label: "AFC" }, { value: "NFC", label: "NFC" },
    ]);
    var ready = {
      "standings": loadSeason(data.seasons[0]),
      "league-history": loadChampions(),
      "goat": loadGoat(),
      "playoff-odds": loadPlayoffOdds(),
      "weekly-matchups": loadWeeklyMatchups(),
      "rivalries": loadRivalries(),
      "team-summary": Promise.resolve(),
      "podcast": Promise.resolve(),
    };
    // The landing view settles once Playoffs has decided whether to take over.
    url.start(ready, [ready["standings"], ready["playoff-odds"]]);
  }).catch(function () {
    standingsTableWrap.innerHTML = '<p class="sport-error">Could not load standings</p>';
  });
})();
