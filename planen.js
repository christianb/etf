(() => {
  const LS_KEY = "etfplaner.v1";
  const DEFAULT_RATES = Object.fromEntries(ETFS.map(e => [e.id, e.defaultRate]));

  const PROJ_VIEWS = ["value", "region", "table"];
  const PROJ_YEARS = Array.from({ length: 16 }, (_, i) => i);
  const TABLE_YEARS = [0, 1, 3, 5, 10, 15];
  const WD_RATE = 4;

  const state = load() || {
    depots: [{ id: "d1", name: "Depot 1", rows: [] }],
    purchases: [],
    rates: Object.assign({}, DEFAULT_RATES),
    rateMode: "perEtf",
    rateSingle: 8,
    ui: { mode: null, lang: "de", projView: "value", projNet: true }
  };
  if (!Array.isArray(state.depots) || !state.depots.length) state.depots = [{ id: "d1", name: "Depot 1", rows: [] }];
  if (!state.ui) state.ui = { mode: null, lang: "de", projView: "value", projNet: true };
  if (!state.ui.lang) state.ui.lang = "de";
  if (PROJ_VIEWS.indexOf(state.ui.projView) === -1) state.ui.projView = "value";
  if (state.rateMode !== "single") state.rateMode = "perEtf";
  if (!Number.isFinite(state.rateSingle) || state.rateSingle < 0) state.rateSingle = 8;
  setLang(state.ui.lang);

  function normalizeRows(r) {
    if (Array.isArray(r)) return r.filter(x => x && typeof x === "object").map(x => ({ q: String(x.q || ""), v: Math.max(0, Number(x.v) || 0) }));
    const out = [];
    if (r && typeof r === "object") for (const [k, v] of Object.entries(r)) {
      const e = ETFS.find(x => x.id === k);
      if (e && Number(v) > 0) out.push({ q: e.wkn, v: Number(v) });
    }
    return out;
  }
  function toRowArray(rows) {
    return rows.filter(r => r && String(r.q || "").trim()).map(r => ({ q: String(r.q), v: Number(r.v) || 0 }));
  }
  function normalizeDepots(s) {
    let raw = null;
    if (Array.isArray(s.depots)) raw = s.depots;
    else if (s.holdings != null) raw = [{ id: "d1", name: "Depot 1", rows: s.holdings }];
    if (!raw || !raw.length) raw = [{ id: "d1", name: "Depot 1", rows: [] }];
    const out = [];
    const used = {};
    raw.forEach((d, i) => {
      if (!d || typeof d !== "object") return;
      let id = typeof d.id === "string" ? d.id.trim() : "";
      if (!id || used[id]) {
        let n = i + 1;
        while (used["d" + n]) n++;
        id = "d" + n;
      }
      used[id] = true;
      const fallback = "Depot " + (out.length + 1);
      const name = typeof d.name === "string" ? d.name : fallback;
      out.push({ id, name, rows: normalizeRows(d.rows) });
    });
    if (!out.length) return [{ id: "d1", name: "Depot 1", rows: [] }];
    return out;
  }
  function load() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw);
      const ui = s.ui && typeof s.ui === "object" ? s.ui : {};
      return {
        depots: normalizeDepots(s),
        purchases: normalizeRows(s.purchases),
        rates: Object.assign({}, DEFAULT_RATES, s.rates),
        rateMode: s.rateMode === "single" ? "single" : "perEtf",
        rateSingle: Number.isFinite(Number(s.rateSingle)) ? Math.max(0, Number(s.rateSingle)) : 8,
        ui: {
          mode: ui.mode === "dark" || ui.mode === "light" ? ui.mode : null,
          lang: ui.lang === "en" ? "en" : "de",
          projView: PROJ_VIEWS.indexOf(ui.projView) === -1 ? "value" : ui.projView,
          projNet: ui.projNet !== false
        }
      };
    } catch (e) { return null; }
  }
  function save() { try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) {} }

  function resolveEtf(q) {
    const s = String(q || "").trim().toUpperCase();
    if (!s) return null;
    return ETFS.find(e => e.wkn.toUpperCase() === s || e.isin.toUpperCase() === s) || null;
  }
  function sumById(rows) {
    const out = {};
    for (const r of rows) {
      const e = resolveEtf(r.q);
      if (e) out[e.id] = (out[e.id] || 0) + (Number(r.v) || 0);
    }
    return out;
  }
  function unknownRows(rows) {
    return rows.filter(r => String(r.q || "").trim() && !resolveEtf(r.q)).length;
  }
  function allHoldingRows() {
    const out = [];
    for (const d of state.depots) for (const r of d.rows) out.push(r);
    return out;
  }
  function nextDepotId() {
    let n = 1;
    while (state.depots.some(d => d.id === "d" + n)) n++;
    return "d" + n;
  }
  function nextDepotName() {
    let n = state.depots.length + 1;
    const names = state.depots.map(d => d.name);
    while (names.indexOf(t("depot.name", { n })) !== -1 || names.indexOf("Depot " + n) !== -1) n++;
    return t("depot.name", { n });
  }

  function renderEtfDatalist() {
    const el = document.getElementById("etf-list");
    if (!el) return;
    const out = [];
    for (const e of ETFS) {
      out.push(`<option value="${esc(e.wkn)}">${esc(e.name)}</option>`);
    }
    el.innerHTML = out.join("");
  }

  function regionBarHTML(agg) {
    const entries = ETFCalc.FINE
      .map(f => ({ label: t("fine." + f), value: agg.fine[f] || 0, color: BAR_COLORS[f] }))
      .filter(x => x.value > 0.04);
    const sum = entries.reduce((s, x) => s + x.value, 0) || 1;
    const bar = entries.map(x => `<div class="region-seg" style="width:${(x.value / sum * 100).toFixed(3)}%;background:${x.color}" title="${esc(x.label)}: ${fmtPct1(x.value)}"></div>`).join("");
    const legend = entries.map(x => `<div class="legend-item"><span class="dot" style="background:${x.color}"></span>${esc(x.label)} · ${fmtPct1(x.value)}</div>`).join("");
    return `<div class="region-bar">${bar}</div><div class="legend region-legend">${legend}</div>`;
  }

  // --- generischer Zeilen-Editor (Bestand + Kauf-Rechner) ---
  const ICON_PLUS = `<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M7 1v12M1 7h12" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>`;
  const ICON_TRASH = `<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4h12M6.5 2h3M4 4l.8 10h6.4L12 4M6.5 7v4M9.5 7v4" stroke="currentColor" stroke-width="1.4" fill="none" stroke-linecap="round"/></svg>`;
  const ICON_LINK = `<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3h7v7M13 3 7 9M11 9.5V13H3V5h3.5" stroke="currentColor" stroke-width="1.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const GROUP_COLOR = { world: BAR_COLORS.nordamerika, allworld: "#8b5cf6", europa: BAR_COLORS.europa, em: BAR_COLORS.asien };

  function groupBadgeStyle(g) {
    return "--grp:" + (GROUP_COLOR[g] || GROUP_COLOR.world);
  }
  function groupBadgeAttr(g) {
    return ` style="${groupBadgeStyle(g)}"`;
  }

  function rowHTML(r, i, isLast) {
    const known = !String(r.q || "").trim() || !!resolveEtf(r.q);
    const e = resolveEtf(r.q);
    return `<div class="hold-row">
      ${isLast
        ? `<button class="icon-btn" data-act="add" data-idx="${i}" title="${esc(t("row.add"))}">${ICON_PLUS}</button>`
        : `<button class="icon-btn icon-del" data-act="del" data-idx="${i}" title="${esc(t("row.del"))}">${ICON_TRASH}</button>`}
      <input class="hold-q${known ? "" : " input-err"}" data-idx="${i}" data-field="q" value="${esc(r.q)}" placeholder="${esc(t("row.wkn"))}" autocomplete="off" list="etf-list">
      <span class="hold-name-wrap" data-idx="${i}">
        <span class="hold-name" data-idx="${i}" title="${e ? esc(t("row.terTip", { name: e.name, pct: fmtPct2(e.ter) })) : ""}">${e ? esc(e.name) : ""}</span>
        <span class="hold-group${e ? "" : " is-hidden"}"${e ? groupBadgeAttr(ETFCalc.groupOf(e)) : ""} data-idx="${i}">${e ? esc(t("grp." + ETFCalc.groupOf(e))) : ""}</span>
      </span>
      <a class="icon-btn hold-link${e ? "" : " is-hidden"}" data-idx="${i}"${e ? ` href="${esc(e.link)}"` : ""} target="_blank" rel="noopener noreferrer" title="${esc(t("row.finanzfluss"))}" aria-label="${esc(t("row.finanzfluss"))}">${ICON_LINK}</a>
      <span class="hold-v-wrap${e ? "" : " is-hidden"}" data-idx="${i}">
        <span class="hold-v-euro">€</span>
        <input class="hold-v" type="number" data-idx="${i}" data-field="v" min="0" step="100" value="${r.v}" placeholder="${esc(t("row.amt"))}">
      </span>
    </div>`;
  }

  function createRowEditor(el, rows, onLive) {
    if (!el) return { render: () => {} };
    function render() {
      if (!rows.length) rows.push({ q: "", v: "" });
      el.innerHTML = rows.map((r, i) => rowHTML(r, i, i === rows.length - 1)).join("");
    }
    el.addEventListener("input", ev => {
      const d = ev.target.dataset;
      const row = rows[+d.idx];
      if (!row) return;
      if (d.field === "q") {
        row.q = ev.target.value;
        const e = resolveEtf(row.q);
        const known = !String(row.q).trim() || !!e;
        if (ev.target.classList) ev.target.classList.toggle("input-err", !known);
        const nameEl = el.querySelector ? el.querySelector('.hold-name[data-idx="' + d.idx + '"]') : null;
        if (nameEl) {
          nameEl.textContent = e ? e.name : "";
          if (e) nameEl.setAttribute("title", t("row.terTip", { name: e.name, pct: fmtPct2(e.ter) })); else nameEl.removeAttribute("title");
        }
        const grpEl = el.querySelector ? el.querySelector('.hold-group[data-idx="' + d.idx + '"]') : null;
        if (grpEl) {
          if (e) {
            const g = ETFCalc.groupOf(e);
            grpEl.textContent = t("grp." + g);
            if (grpEl.setAttribute) grpEl.setAttribute("style", groupBadgeStyle(g));
            if (grpEl.classList) grpEl.classList.remove("is-hidden");
          } else {
            grpEl.textContent = "";
            if (grpEl.removeAttribute) grpEl.removeAttribute("style");
            if (grpEl.classList) grpEl.classList.add("is-hidden");
          }
        }
        const vWrap = el.querySelector ? el.querySelector('.hold-v-wrap[data-idx="' + d.idx + '"]') : null;
        if (vWrap && vWrap.classList) vWrap.classList.toggle("is-hidden", !e);
        const linkEl = el.querySelector ? el.querySelector('.hold-link[data-idx="' + d.idx + '"]') : null;
        if (linkEl) {
          if (e && e.link) linkEl.setAttribute("href", e.link);
          else if (linkEl.removeAttribute) linkEl.removeAttribute("href");
          if (linkEl.classList) linkEl.classList.toggle("is-hidden", !e);
        }
      } else if (d.field === "v") {
        row.v = Math.max(0, parseFloat(ev.target.value) || 0);
      } else return;
      save(); onLive();
    });
    el.addEventListener("click", ev => {
      const btn = ev.target.closest ? ev.target.closest("[data-act]") : null;
      if (!btn || !btn.dataset.act) return;
      const idx = +btn.dataset.idx;
      if (btn.dataset.act === "add") {
        const e = resolveEtf(rows[idx] && rows[idx].q);
        if (e) {
          const dupIdx = rows.findIndex((r, j) => j !== idx && resolveEtf(r.q) && resolveEtf(r.q).id === e.id);
          if (dupIdx !== -1) {
            rows[dupIdx].v = (Number(rows[dupIdx].v) || 0) + (Number(rows[idx].v) || 0);
            rows.splice(idx, 1);
            const last = rows[rows.length - 1];
            if (!last || String(last.q).trim()) rows.push({ q: "", v: "" });
            save(); render(); onLive();
            return;
          }
        }
        rows.splice(idx + 1, 0, { q: "", v: "" });
        save(); render();
        const inputs = el.querySelectorAll(".hold-q");
        if (inputs[idx + 1]) inputs[idx + 1].focus();
      } else if (btn.dataset.act === "del") {
        rows.splice(idx, 1);
        save(); render(); onLive();
      }
    });
    render();
    return { render };
  }

  function sumLineHTML(label, byId, rows) {
    const total = Object.values(byId).reduce((s, v) => s + v, 0);
    const positions = Object.values(byId).filter(v => v > 0).length;
    const unknown = unknownRows(rows);
    const items = ETFS.map(e => ({ etf: e, value: byId[e.id] || 0 })).filter(i => i.value > 0);
    const ter = ETFCalc.aggregate(items).ter;
    const terHtml = total > 0 ? ` · <span class="sum-ter">${esc(t("sum.ter", { pct: fmtPct2(ter) }))}</span>` : "";
    return `<span class="sum-label">${label} · ${positions} ${tpl("sum.pos", positions)}${terHtml}</span><span class="sum-value">${fmtEuro(total)}</span>`
      + (unknown ? `<span class="muted sum-hint">(${unknown} ${tpl("sum.unk", unknown)})</span>` : "");
  }
  function sumLine(elId, label, byId, rows) {
    const el = document.getElementById(elId);
    if (!el) return;
    el.innerHTML = sumLineHTML(label, byId, rows);
  }
  function fineBarHTML(byId) {
    const items = ETFS.map(e => ({ etf: e, value: byId[e.id] || 0 })).filter(i => i.value > 0);
    if (!items.length) return "";
    return regionBarHTML(ETFCalc.aggregate(items));
  }

  // --- Bestand ---
  function depotCardHTML(d, multi) {
    const delBtn = multi
      ? `<button class="icon-btn icon-del depot-del" type="button" data-depot-del="${esc(d.id)}" title="${esc(t("depot.del"))}" aria-label="${esc(t("depot.del"))}">${ICON_TRASH}</button>`
      : "";
    return `<div class="card depot-card" data-depot-card="${esc(d.id)}">
      <div class="depot-head">
        <input class="depot-name" data-depot-name="${esc(d.id)}" value="${esc(d.name)}" aria-label="${esc(t("depot.nameAria"))}" placeholder="${esc(t("depot.nameAria"))}" autocomplete="off">
        ${delBtn}
      </div>
      <div id="depot-rows-${esc(d.id)}"></div>
      <div id="depot-sum-${esc(d.id)}" class="holdings-sum depot-sum"></div>
      <div id="depot-fine-${esc(d.id)}" class="holdings-fine"></div>
    </div>`;
  }
  function renderDepots() {
    const wrap = document.getElementById("depots");
    if (!wrap) return;
    const multi = state.depots.length > 1;
    wrap.innerHTML = state.depots.map(d => depotCardHTML(d, multi)).join("");
    for (const d of state.depots) {
      createRowEditor(document.getElementById("depot-rows-" + d.id), d.rows, holdingsLive);
    }
  }
  function updateDepotSums() {
    for (const d of state.depots) {
      const byId = sumById(d.rows);
      const sumEl = document.getElementById("depot-sum-" + d.id);
      if (sumEl) sumEl.innerHTML = sumLineHTML(t("sum.holdings"), byId, d.rows);
      const fineEl = document.getElementById("depot-fine-" + d.id);
      if (fineEl) fineEl.innerHTML = fineBarHTML(byId);
    }
  }
  function updateHoldingsFine() {
    const el = document.getElementById("holdings-fine");
    if (!el) return;
    el.innerHTML = fineBarHTML(sumById(allHoldingRows()));
  }
  function updateHoldingsSum() {
    updateDepotSums();
    const rows = allHoldingRows();
    sumLine("holdings-sum", t("sum.total"), sumById(rows), rows);
    updateHoldingsFine();
  }
  function holdingsLive() { updateHoldingsSum(); renderProjRates(); updateProjection(); }

  function updateKpis(projLast) {
    const hTotal = Object.values(sumById(allHoldingRows())).reduce((s, v) => s + v, 0);
    const mTotal = Object.values(sumById(state.purchases)).reduce((s, v) => s + v, 0);
    const set = (id, txt) => { const n = document.getElementById(id); if (n) n.textContent = txt; };
    set("kpi-holdings", fmtEuro(hTotal));
    set("kpi-buy", fmtEuro(mTotal));
    set("kpi-withdraw", fmtEuro(hTotal * WD_RATE / 100 / 12));
    const lbl = document.getElementById("kpi-proj-label");
    if (lbl) lbl.textContent = t("kpi.proj", { year: new Date().getFullYear() + 15 });
    set("kpi-proj", projLast ? fmtEuro(projLast.total) : "–");
  }

  // --- Kauf-Rechner ---
  function updateBuy() {
    const byId = sumById(state.purchases);
    const items = ETFS.map(e => ({ etf: e, value: byId[e.id] || 0 })).filter(i => i.value > 0);
    const agg = ETFCalc.aggregate(items);
    document.getElementById("buy-fine-bar").innerHTML = items.length ? regionBarHTML(agg) : "";
    document.getElementById("buy-fine").innerHTML = items.length
      ? `<tr><th>${esc(t("buy.colRegion"))}</th>${items.map(i => `<th class="num">${esc(i.etf.wkn)}</th>`).join("")}<th class="num">${esc(t("buy.colTotal"))}</th></tr>` +
        ETFCalc.FINE.map(f => `<tr><td><span class="dot-region" style="background:${BAR_COLORS[f]}"></span>${t("fine." + f)}</td>${items.map(i => `<td class="num">${fmtPct1(i.etf.regions[f])}</td>`).join("")}<td class="num"><strong>${fmtPct1(agg.fine[f])}</strong></td></tr>`).join("")
      : `<tr><td class="muted">${esc(t("buy.empty"))}</td></tr>`;
    sumLine("buy-sum", t("sum.buy"), byId, state.purchases);
  }
  function buyLive() { updateBuy(); renderProjRates(); updateProjection(); }

  // --- Prognose ---
  function renderRateMode() {
    const el = document.getElementById("rate-mode");
    if (!el || !el.querySelectorAll) return;
    el.querySelectorAll("[data-rate-mode]").forEach(b => {
      const active = b.getAttribute("data-rate-mode") === state.rateMode;
      if (b.classList) b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", String(active));
    });
  }

  function renderProjRates() {
    renderRateMode();
    const hById = sumById(allHoldingRows());
    const pById = sumById(state.purchases);
    const GROUP_ORDER = { world: 0, allworld: 1, europa: 2, em: 3 };
    const list = ETFS.filter(e => (hById[e.id] || 0) > 0 || (pById[e.id] || 0) > 0)
      .sort((a, b) => GROUP_ORDER[ETFCalc.groupOf(a)] - GROUP_ORDER[ETFCalc.groupOf(b)]);
    const el = document.getElementById("proj-rates");
    if (!list.length) {
      el.innerHTML = `<span class="muted">${esc(t("proj.emptyRates"))}</span>`;
      return;
    }
    if (state.rateMode === "single") {
      el.innerHTML = `
      <label class="rate-chip">
        <span class="rate-name">${esc(t("rate.singleName"))}</span>
        <input class="rate-v" type="number" id="rate-single" min="0" max="20" step="0.1" value="${state.rateSingle}">
        <span class="rate-unit">%</span>
      </label>`;
      const inp = document.getElementById("rate-single");
      if (inp) inp.addEventListener("input", ev => {
        state.rateSingle = Math.max(0, parseFloat(ev.target.value) || 0);
        save(); updateProjection();
      });
      return;
    }
    el.innerHTML = list.map(e => `
      <label class="rate-chip" data-tip="${esc(t("proj.rateTip", { year: e.inception.slice(0, 4), pct: fmtPct1(e.perf.sinceInceptionPa) }))} · ${esc(t("rate.net", { pct: fmtPct1((state.rates[e.id] || 0) - (e.ter || 0)) }))}">
        <span class="rate-name">${esc(e.wkn)}</span>
        <span class="rate-group hold-group"${groupBadgeAttr(ETFCalc.groupOf(e))}>${esc(t("grp." + ETFCalc.groupOf(e)))}</span>
        <input class="rate-v" type="number" id="rate-${e.id}" min="0" max="20" step="0.1" value="${state.rates[e.id]}">
        <span class="rate-unit">%</span>
      </label>`).join("");
    list.forEach(e => {
      document.getElementById("rate-" + e.id).addEventListener("input", ev => {
        state.rates[e.id] = Math.max(0, parseFloat(ev.target.value) || 0);
        save(); updateProjection();
      });
    });
  }

  function ratesArray() {
    return state.rateMode === "single"
      ? ETFS.map(() => state.rateSingle)
      : ETFS.map(e => state.rates[e.id] || 0);
  }

  let wdTip = null;

  function wdTipEl() {
    if (wdTip || !document.createElement) return wdTip;
    const el = document.createElement("div");
    el.className = "wd-tip";
    el.hidden = true;
    if (document.body && document.body.appendChild) document.body.appendChild(el);
    wdTip = el;
    return el;
  }

  function hideWdTip() {
    const el = wdTipEl();
    if (el) el.hidden = true;
  }

  function showWdTip(target) {
    const el = wdTipEl();
    if (!el) return;
    const text = target.getAttribute("data-tip");
    if (!text) return;
    el.textContent = text;
    el.hidden = false;
    const r = target.getBoundingClientRect ? target.getBoundingClientRect() : null;
    const winW = window.innerWidth || 1024;
    const w = el.offsetWidth || 320;
    const h = el.offsetHeight || 60;
    const left = Math.max(8, Math.min(winW - w - 8, (r ? r.left : 8)));
    const below = r ? r.bottom + 8 : 8;
    const above = r ? r.top - h - 8 : 8;
    el.style.left = left + "px";
    el.style.top = (below + h < window.innerHeight ? below : Math.max(8, above)) + "px";
  }

  function bindWdTip(table) {
    if (!table || !table.addEventListener || table._wdTipBound) return;
    table._wdTipBound = true;
    const findCell = ev => {
      const el = ev && ev.target;
      if (!el || !el.closest) return null;
      const cell = el.closest("td.hint-cell");
      if (cell) return cell;
      const row = el.closest("tr");
      return row ? row.querySelector("td.hint-cell") : null;
    };
    const move = ev => {
      const cell = findCell(ev);
      if (cell) showWdTip(cell); else hideWdTip();
    };
    table.addEventListener("mousemove", move);
    table.addEventListener("mouseleave", hideWdTip);
    table.addEventListener("focusin", ev => {
      const cell = findCell(ev);
      if (cell) showWdTip(cell); else hideWdTip();
    });
    table.addEventListener("focusout", hideWdTip);
    if (window && window.addEventListener) {
      window.addEventListener("scroll", hideWdTip, true);
      window.addEventListener("resize", hideWdTip);
    }
  }

  function hintCell(labelKey, tipKey) {
    const label = t(labelKey), tip = t(tipKey);
    return `<td class="hint-cell" tabindex="0" data-tip="${esc(tip)}" aria-label="${esc(label + ": " + tip)}">${esc(label)}`;
  }

  function renderYearTable(proj) {
    const table = document.getElementById("proj-table");
    const startYear = new Date().getFullYear();
    const pick = TABLE_YEARS.map(y => proj[y]);
    const colLabel = y => y === 0 ? `${startYear} ${t("proj.today")}` : String(startYear + y);
    const head = `<tr><th>${esc(t("proj.colMetric"))}</th>${TABLE_YEARS.map(y => `<th class="num">${colLabel(y)}</th>`).join("")}</tr>`;
    const rows = `<tr><td><strong>${esc(t("proj.depot"))}</strong></td>${pick.map(p => `<td class="num"><strong>${fmtEuro(p.total)}</strong></td>`).join("")}</tr>`
      + `<tr>${hintCell("proj.withdraw", "proj.withdrawNote")}</td>${pick.map(p => `<td class="num">${fmtEuro(p.total * WD_RATE / 100 / 12)}</td>`).join("")}</tr>`
      + ETFCalc.FINE.map(f => `<tr><td><span class="dot-region" style="background:${BAR_COLORS[f]}"></span>${t("fine." + f)}</td>${pick.map(p => `<td class="num">${fmtPct1(p.fine[f])}</td>`).join("")}</tr>`).join("");
    table.innerHTML = head + rows;
    bindWdTip(table);
  }

  let currentChart = null;

  function chartLegendHTML(entries, idx) {
    const year = currentChart ? currentChart.labels[idx] : "";
    const items = entries.map(e => {
      const val = e.pct ? `${fmtPct1(e.pct[idx])} · ${fmtEuro(e.values[idx])}` : fmtEuro(e.values[idx]);
      return `<div class="legend-item"><span class="dot" style="background:${e.color}"></span>${esc(e.label)} · ${val}</div>`;
    });
    if (entries.length && entries[0].pct) {
      const rest = 100 - entries.reduce((s, e) => s + e.pct[idx], 0);
      if (rest > 0.04) items.push(`<div class="legend-item legend-note" title="${esc(t("proj.chartOtherTip"))}"><span class="dot"></span>${esc(t("proj.chartOther"))} · ${fmtPct1(rest)}</div>`);
    }
    return `<span class="chart-legend-year">${esc(t("proj.chartYear", { year }))}</span>` + items.join("");
  }

  function valueSeries(proj) {
    const series = [
      { key: "paid", label: t("proj.chartPaid"), color: "var(--accent)", values: proj.map(p => p.paidIn) },
      { key: "gain", label: t("proj.chartGain"), color: "var(--green)", values: proj.map(p => p.gain) }
    ];
    const entries = series.concat([{ key: "total", label: t("proj.depot"), color: "var(--text)", values: proj.map(p => p.total) }]);
    if (isNet()) entries.push({ key: "tax", label: t("proj.tax"), color: "var(--muted)", values: proj.map(p => p.tax) });
    return { series, entries };
  }

  function regionSeries(proj) {
    const series = ETFCalc.FINE.map(f => ({
      key: f, label: t("fine." + f), color: BAR_COLORS[f],
      values: proj.map(p => (p.fine[f] || 0) / 100 * p.total),
      pct: proj.map(p => p.fine[f] || 0)
    })).filter(s => s.values.some(v => v > 0.5));
    return { series, entries: series };
  }

  function setChartYear(idx) {
    if (!currentChart) return;
    const i = Math.max(0, Math.min(currentChart.labels.length - 1, Number(idx) || 0));
    if (currentChart.idx === i) return;
    currentChart.idx = i;
    const chartEl = document.getElementById("proj-chart");
    if (chartEl && chartEl.querySelectorAll) chartEl.querySelectorAll(".chart-marker").forEach(m => {
      const active = Number(m.getAttribute("data-year")) === i;
      if (m.classList) m.classList.toggle("active", active);
    });
    const legendEl = document.getElementById("proj-legend");
    if (legendEl) legendEl.innerHTML = chartLegendHTML(currentChart.entries, i);
  }

  function renderChart(proj) {
    const el = document.getElementById("proj-chart");
    if (!el) return;
    const startYear = new Date().getFullYear();
    const labels = proj.map(p => String(startYear + p.years));
    const isRegion = state.ui.projView === "region";
    const built = isRegion ? regionSeries(proj) : valueSeries(proj);
    currentChart = { labels, entries: built.entries };
    el.innerHTML = stackedAreaSVG(labels, built.series, {
      aria: isRegion ? t("proj.chartAriaRegion") : t("proj.chartAria"),
      yFormat: fmtAxisEuro
    });
    setChartYear(labels.length - 1);
  }

  function renderProjView() {
    const view = state.ui.projView;
    const box = document.getElementById("proj-view");
    if (box && box.querySelectorAll) box.querySelectorAll("[data-proj-view]").forEach(b => {
      const active = b.getAttribute("data-proj-view") === view;
      if (b.classList) b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", String(active));
    });
    const chart = document.getElementById("proj-chart");
    const legend = document.getElementById("proj-legend");
    const wrap = document.getElementById("proj-table-wrap");
    if (chart) chart.hidden = view === "table";
    if (legend) legend.hidden = view === "table" || !currentChart;
    if (wrap) wrap.hidden = view !== "table";
  }

  function isNet() { return state.ui.projNet !== false; }

  function renderProjNet() {
    const box = document.getElementById("proj-net");
    if (box && box.querySelectorAll) box.querySelectorAll("[data-proj-net]").forEach(b => {
      const val = b.getAttribute("data-proj-net");
      const active = (val === "net") === isNet();
      if (b.classList) b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", String(active));
    });
    const note = document.getElementById("rate-note");
    if (note) note.hidden = !isNet();
  }

  function updateProjection() {
    renderProjNet();
    const hById = sumById(allHoldingRows());
    const pById = sumById(state.purchases);
    const holdings = ETFS.map(e => hById[e.id] || 0);
    const monthly = ETFS.map(e => pById[e.id] || 0);
    const rates = ratesArray();
    const hasInput = holdings.some(v => v > 0) || monthly.some(v => v > 0);
    const table = document.getElementById("proj-table");
    const chart = document.getElementById("proj-chart");
    if (!hasInput) {
      currentChart = null;
      table.innerHTML = `<tr><td class="muted">${esc(t("proj.empty"))}</td></tr>`;
      if (chart) chart.innerHTML = `<div class="muted proj-chart-empty">${esc(t("proj.empty"))}</div>`;
      const legend = document.getElementById("proj-legend");
      if (legend) legend.innerHTML = "";
      updateKpis(null);
      renderProjView();
      return;
    }
    const proj = ETFCalc.project(ETFS, holdings, monthly, rates, PROJ_YEARS, isNet() ? { ter: true, tax: true } : {});
    renderYearTable(proj);
    renderChart(proj);
    updateKpis(proj[proj.length - 1]);
    renderProjView();
  }

  // --- Init ---
  function exportPayload() {
    return {
      app: "etfplaner", version: 2, exportedAt: new Date().toISOString(),
      depots: state.depots.map(d => ({ name: d.name, rows: toRowArray(d.rows) })),
      purchases: toRowArray(state.purchases),
      rateMode: state.rateMode, rateSingle: state.rateSingle,
      ui: { mode: preferredMode(), lang: I18N.current }
    };
  }
  function exportData() {
    const blob = new Blob([JSON.stringify(exportPayload(), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `etf-planer-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
  function importData(obj) {
    if (!obj || typeof obj !== "object" || (!Array.isArray(obj.depots) && !Array.isArray(obj.holdings) && !Array.isArray(obj.purchases))) {
      alert(t("imp.failFormat"));
      return;
    }
    const depots = normalizeDepots(obj);
    const p = normalizeRows(obj.purchases || []);
    const h = [];
    for (const d of depots) for (const r of d.rows) h.push(r);
    const unknown = h.concat(p).filter(r => r.q && !resolveEtf(r.q)).length;
    const msg = t("imp.confirm", { h: toRowArray(h).length, p: toRowArray(p).length })
      + (unknown ? " " + tpl("imp.warn", unknown) : "");
    if (!confirm(msg)) return;
    state.depots.length = 0; state.depots.push(...depots);
    state.purchases.length = 0; state.purchases.push(...p);
    if (obj.rateMode === "single" || obj.rateMode === "perEtf") state.rateMode = obj.rateMode;
    if (obj.rateSingle != null && Number.isFinite(Number(obj.rateSingle))) {
      state.rateSingle = Math.max(0, Number(obj.rateSingle));
    }
    if (obj.ui && typeof obj.ui === "object" && (obj.ui.mode === "dark" || obj.ui.mode === "light")) {
      state.ui.mode = obj.ui.mode;
    }
    if (obj.ui && typeof obj.ui === "object" && (obj.ui.lang === "en" || obj.ui.lang === "de")) {
      state.ui.lang = obj.ui.lang;
      setLang(obj.ui.lang);
    }
    save();
    renderAll();
    applyUI();
    applyLang();
  }
  document.getElementById("btn-export").addEventListener("click", exportData);
  const importInput = document.getElementById("import-file");
  document.getElementById("btn-import").addEventListener("click", () => importInput.click());
  importInput.addEventListener("change", () => {
    const f = importInput.files && importInput.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => { try { importData(JSON.parse(String(reader.result))); } catch (e) { alert(t("imp.badRead")); } importInput.value = ""; };
    reader.onerror = () => { alert(t("imp.badRead")); importInput.value = ""; };
    reader.readAsText(f);
  });

  document.getElementById("data-source").textContent = t("data.source", { date: ETF_DATA.asOf });
  document.getElementById("disclaimer").textContent = t("footer.disclaimer");
  document.getElementById("btn-reset").addEventListener("click", () => {
    if (!confirm(t("reset.confirm"))) return;
    localStorage.removeItem(LS_KEY);
    location.reload();
  });

  const moreBtn = document.getElementById("btn-more");
  const headerMenu = document.getElementById("header-menu");
  function closeMenu() {
    if (headerMenu) headerMenu.hidden = true;
    if (moreBtn) moreBtn.setAttribute("aria-expanded", "false");
  }
  if (moreBtn && headerMenu) {
    headerMenu.hidden = true;
    moreBtn.addEventListener("click", ev => {
      if (ev.stopPropagation) ev.stopPropagation();
      const open = headerMenu.hidden;
      headerMenu.hidden = !open;
      moreBtn.setAttribute("aria-expanded", String(open));
    });
    document.addEventListener("click", ev => {
      if (headerMenu.hidden) return;
      const tgt = ev.target;
      if (tgt && tgt.closest && tgt.closest("#header-menu, #btn-more")) return;
      closeMenu();
    });
    document.addEventListener("keydown", ev => { if (ev.key === "Escape") closeMenu(); });
  }

  // --- Design: Hell/Dunkel ---
  function preferredMode() {
    if (state.ui.mode) return state.ui.mode;
    try {
      if (typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
    } catch (e) {}
    return "light";
  }
  function applyUI() {
    const mode = preferredMode();
    const root = document.documentElement;
    if (root && root.setAttribute) root.setAttribute("data-mode", mode);
    const sun = document.getElementById("ico-sun"), moon = document.getElementById("ico-moon");
    if (sun) sun.hidden = mode !== "light";
    if (moon) moon.hidden = mode !== "dark";
  }
  document.getElementById("btn-mode").addEventListener("click", () => {
    state.ui.mode = preferredMode() === "dark" ? "light" : "dark";
    save(); applyUI();
  });
  applyUI();
  applyLang();
  renderEtfDatalist();

  const langBtn = document.getElementById("btn-lang");
  if (langBtn) langBtn.addEventListener("click", () => {
    setLang(I18N.current === "de" ? "en" : "de");
    state.ui.lang = I18N.current;
    save(); applyLang(); renderAll();
  });

  const rateModeEl = document.getElementById("rate-mode");
  if (rateModeEl) rateModeEl.addEventListener("click", ev => {
    const seg = ev.target && ev.target.closest ? ev.target.closest("[data-rate-mode]") : null;
    if (!seg || !seg.dataset || !seg.dataset.rateMode) return;
    const mode = seg.dataset.rateMode === "single" ? "single" : "perEtf";
    if (mode === state.rateMode) return;
    state.rateMode = mode;
    save(); renderProjRates(); updateProjection();
  });

  const netEl = document.getElementById("proj-net");
  if (netEl) netEl.addEventListener("click", ev => {
    const seg = ev.target && ev.target.closest ? ev.target.closest("[data-proj-net]") : null;
    if (!seg) return;
    const next = seg.getAttribute("data-proj-net") === "net";
    if (next === isNet()) return;
    state.ui.projNet = next;
    save(); updateProjection();
  });

  const projViewEl = document.getElementById("proj-view");
  if (projViewEl) projViewEl.addEventListener("click", ev => {
    const seg = ev.target && ev.target.closest ? ev.target.closest("[data-proj-view]") : null;
    if (!seg) return;
    const view = seg.getAttribute ? seg.getAttribute("data-proj-view") : null;
    if (PROJ_VIEWS.indexOf(view) === -1 || view === state.ui.projView) return;
    state.ui.projView = view;
    save(); updateProjection();
  });

  function chartHitFrom(target) {
    return target && target.closest ? target.closest("[data-year]") : null;
  }
  const chartHoverEl = document.getElementById("proj-chart");
  if (chartHoverEl) {
    chartHoverEl.addEventListener("mousemove", ev => {
      const hit = chartHitFrom(ev.target);
      if (hit && hit.getAttribute) setChartYear(hit.getAttribute("data-year"));
    });
    chartHoverEl.addEventListener("touchmove", ev => {
      const touch = ev.touches && ev.touches[0];
      if (!touch || typeof document.elementFromPoint !== "function") return;
      const hit = chartHitFrom(document.elementFromPoint(touch.clientX, touch.clientY));
      if (hit && hit.getAttribute) setChartYear(hit.getAttribute("data-year"));
    }, { passive: true });
  }

  document.addEventListener("wheel", ev => {
    const t = ev.target;
    if (t && t.type === "number") t.blur();
  }, { passive: true });

  const depotsWrap = document.getElementById("depots");
  if (depotsWrap) {
    depotsWrap.addEventListener("input", ev => {
      const ds = ev.target && ev.target.dataset;
      if (!ds || !ds.depotName) return;
      const d = state.depots.find(x => x.id === ds.depotName);
      if (!d) return;
      d.name = ev.target.value;
      save();
    });
    depotsWrap.addEventListener("click", ev => {
      const btn = ev.target && ev.target.closest ? ev.target.closest("[data-depot-del]") : null;
      if (!btn) return;
      const id = btn.dataset && btn.dataset.depotDel ? btn.dataset.depotDel : btn.getAttribute("data-depot-del");
      if (state.depots.length <= 1) return;
      const idx = state.depots.findIndex(x => x.id === id);
      if (idx === -1) return;
      const d = state.depots[idx];
      if (!confirm(t("depot.delConfirm", { name: d.name }))) return;
      state.depots.splice(idx, 1);
      save();
      renderAll();
    });
  }
  const depotAdd = document.getElementById("depot-add");
  if (depotAdd) depotAdd.addEventListener("click", () => {
    state.depots.push({ id: nextDepotId(), name: nextDepotName(), rows: [] });
    save();
    renderAll();
  });

  const buyEditor = createRowEditor(document.getElementById("buy-rows"), state.purchases, buyLive);

  function renderAll() {
    renderDepots();
    buyEditor.render();
    document.getElementById("data-source").textContent = t("data.source", { date: ETF_DATA.asOf });
    document.getElementById("disclaimer").textContent = t("footer.disclaimer");
    updateHoldingsSum(); updateBuy(); renderProjRates(); updateProjection();
  }

  renderDepots();
  updateBuy();
  updateHoldingsSum();
  renderProjRates();
  updateProjection();
})();
