// Shareable URLs for the sports pages, shared by every sports-*.js.
//
// The address bar mirrors the active tab and its main selections, so any
// view can be shared as a link, and opening a link restores that view. The
// tab is always written, even on the landing view (which can move, e.g. to
// Playoffs while they're live); other settings only when they differ from
// the default, so a link without a week follows the current week and one
// with a week stays on it. Tab changes add a history entry; selection
// changes replace it; Back restores the previous entry.
//
// Each page supplies, per tab, query(add) to write its settings and
// apply(params) to restore them (returning a promise), plus the promise for
// when each tab's data is in. Pages load this before their own script.
(function () {
  function findPill(containerId, key, value) {
    return Array.prototype.filter.call(document.querySelectorAll("#" + containerId + " .pill"), function (b) {
      return b.dataset[key] === value;
    })[0] || null;
  }

  function setPills(containerId, value) {
    document.querySelectorAll("#" + containerId + " .pill").forEach(function (b) {
      b.classList.toggle("active", b.dataset.value === value);
    });
  }

  function hasOption(sel, value) {
    return Array.prototype.some.call(sel.options, function (o) { return o.value === value; });
  }

  function pick(value, allowed, dflt) {
    return allowed.indexOf(value) !== -1 ? value : dflt;
  }

  // ◀ ▶ arrows around a dropdown that steps through an ordered list (season,
  // week, date, day): ◀ moves one option earlier, ▶ one later, whichever way
  // the options run, and each greys out at its end. A step fires the
  // dropdown's own change event, so the page's handler renders and writes the
  // URL as if the option were picked by hand. The arrows follow the
  // dropdown's hidden state and refresh when its options or value change.
  var STEP_LABELS = { Season: 1, Week: 1, Date: 1, Day: 1 };
  function stepper(sel) {
    if (!sel || sel.dataset.stepper) return;
    sel.dataset.stepper = "1";
    var wrap = document.createElement("span");
    wrap.className = "step-nav";
    var noun = (sel.getAttribute("aria-label") || "option").toLowerCase();
    function btn(html, label) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "pill";
      b.innerHTML = html;
      b.setAttribute("aria-label", label + " " + noun);
      return b;
    }
    var prev = btn("&#9664;", "Previous"), next = btn("&#9654;", "Next");
    sel.parentNode.insertBefore(wrap, sel);
    wrap.appendChild(prev);
    wrap.appendChild(sel);
    wrap.appendChild(next);
    // +1 when the list runs newest first (the fleet's usual order).
    function towardOlder() {
      var o = sel.options, n = o.length;
      if (n < 2) return 1;
      var a = o[0].value, z = o[n - 1].value, na = Number(a), nz = Number(z);
      var newestFirst = a !== "" && z !== "" && !isNaN(na) && !isNaN(nz) ? na > nz : a > z;
      return newestFirst ? 1 : -1;
    }
    function target(dir) { return sel.selectedIndex + (dir < 0 ? towardOlder() : -towardOlder()); }
    function refresh() {
      wrap.hidden = sel.hidden;
      var n = sel.options.length;
      prev.disabled = !(target(-1) >= 0 && target(-1) < n);
      next.disabled = !(target(1) >= 0 && target(1) < n);
    }
    function step(dir) {
      var i = target(dir);
      if (i < 0 || i >= sel.options.length) return;
      sel.selectedIndex = i;
      refresh();
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    }
    prev.addEventListener("click", function () { step(-1); });
    next.addEventListener("click", function () { step(1); });
    sel.addEventListener("change", refresh);
    new MutationObserver(refresh).observe(sel, { childList: true, attributes: true, attributeFilter: ["hidden"] });
    // Pages also set the value in code (links, defaults): catch those too.
    ["value", "selectedIndex"].forEach(function (prop) {
      var d = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, prop);
      Object.defineProperty(sel, prop, {
        configurable: true,
        get: function () { return d.get.call(this); },
        set: function (v) { d.set.call(this, v); refresh(); },
      });
    });
    refresh();
  }
  // Every Season / Week / Date / Day dropdown on the page.
  function steppers(root) {
    (root || document).querySelectorAll("select.sport-select").forEach(function (sel) {
      if (STEP_LABELS[sel.getAttribute("aria-label")]) stepper(sel);
    });
  }

  // Seasons in the data are numbers; anything not in the list gets the newest.
  function seasonFrom(value, seasons) {
    var n = Number(value);
    return value != null && seasons.indexOf(n) !== -1 ? n : seasons[0];
  }

  // A season dropdown's values as numbers, in its order (newest first).
  function optionNumbers(sel) {
    return Array.prototype.map.call(sel.options, function (o) { return Number(o.value); });
  }

  function tabButton(tab) {
    return Array.prototype.filter.call(document.querySelectorAll(".sport-tab"), function (b) {
      return b.dataset.tab === tab;
    })[0] || null;
  }

  // cfg: { tabs: { name: { query: fn(add), apply: fn(params) -> promise } },
  //        activateTab: fn(name), fallbackTab: "standings",
  //        onLink: fn() - called when a link or Back takes over (e.g. to stop
  //        an automatic tab switch) }
  function create(cfg) {
    var tabs = cfg.tabs;
    var fallback = cfg.fallbackTab || "standings";
    var ready = null;
    var initial = new URLSearchParams(location.search);

    function currentTab() {
      var b = document.querySelector(".sport-tab.active");
      return b ? b.dataset.tab : fallback;
    }

    function query() {
      var tab = currentTab(), q = [];
      function add(k, v) { q.push(k + "=" + encodeURIComponent(v)); }
      add("tab", tab);
      if (tabs[tab] && tabs[tab].query) tabs[tab].query(add);
      return q.join("&");
    }

    function write(push) {
      if (!ready) return;
      var qs = query();
      var url = location.pathname + (qs ? "?" + qs : "") + location.hash;
      if (url === location.pathname + location.search + location.hash) return;
      history[push ? "pushState" : "replaceState"](null, "", url);
    }

    // Shows the view a URL describes once that tab's data is in. A tab whose
    // button is still hidden then (no data for it) falls back to the default.
    function apply(p) {
      var tab = tabs[p.get("tab")] && tabButton(p.get("tab")) ? p.get("tab") : fallback;
      cfg.activateTab(tab);
      return Promise.resolve(ready[tab]).then(function () {
        if (tabButton(tab).hidden) {
          cfg.activateTab(fallback);
          return Promise.resolve(tabs[fallback].apply(new URLSearchParams())).then(function () { write(); });
        }
        return tabs[tab].apply(p);
      });
    }

    var hasParams = !!initial.toString();
    if (hasParams) {
      if (cfg.onLink) cfg.onLink();
      // Show the linked tab right away; its settings follow once data is in.
      if (tabs[initial.get("tab")] && tabButton(initial.get("tab"))) cfg.activateTab(initial.get("tab"));
    }

    window.addEventListener("popstate", function () {
      if (!ready) return;
      if (cfg.onLink) cfg.onLink();
      apply(new URLSearchParams(location.search));
    });

    return {
      write: write,
      // readyByTab: { tab: promise }; landing: promises that settle the
      // landing view, after which a bare URL gets its tab filled in.
      start: function (readyByTab, landing) {
        ready = readyByTab;
        if (hasParams) apply(initial);
        else Promise.all(landing || []).then(function () { write(); });
      },
    };
  }

  window.SportUrl = {
    create: create,
    findPill: findPill,
    setPills: setPills,
    hasOption: hasOption,
    pick: pick,
    seasonFrom: seasonFrom,
    optionNumbers: optionNumbers,
    stepper: stepper,
    steppers: steppers,
  };
})();
