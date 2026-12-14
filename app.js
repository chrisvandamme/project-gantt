"use strict";
(() => {
  const $ = id => document.getElementById(id);
  const DAY = 86400000;
  const STORAGE = "waypoint-plan-v1";
  const clone = value => JSON.parse(JSON.stringify(value));
  const escape = value => String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  const icon = name => `<i data-lucide="${name}"></i>`;
  const number = value => Number(value.toFixed(1));
  const phasePalette = ["#0072bd", "#d95319", "#edb120", "#7e2f8e", "#77ac30", "#4dbeee", "#a2142f"];
  const defaultPhases = () => [
    { id: "discovery", name: "Discovery", color: phasePalette[0] },
    { id: "build", name: "Design & build", color: phasePalette[1] },
    { id: "launch", name: "Launch", color: phasePalette[2] }
  ];
  const phaseOf = task => project?.phases?.find(phase => phase.id === task.phase) || project?.phases?.[0] || defaultPhases()[0];
  const history = [];
  let project, result, editingId = null, activeView = "timeline", scale = 26, query = "", toastTimer;
  let filtered = [], dragging = false;

  function sample() {
    const make = (id, name, owner, phase, min, mode, max, deps, progress = 0, lag = 0, budget = 0, spent = 0, burnRate = 0) => ({ id, name, owner, phase, min, mode, max, deps, progress, offset: 0, lag, budget, spent, burnRate });
    return { version: 1, name: "Website relaunch", start: "2026-12-14", includeWeekends: false, note: "A clear path from the first idea to launch day.", currency: "USD", phases: defaultPhases(), sample: true, tasks: [
      make("kickoff", "Project kickoff", "Alex", "discovery", 1, 2, 3, [], 100, 0, 12000, 12000, 0),
      make("research", "Research & discovery", "Alex", "discovery", 3, 4, 7, ["kickoff"], 75, 0, 18000, 14500, 3500),
      make("strategy", "Content strategy", "Sam", "discovery", 2, 3, 5, ["research"], 0, 0, 14000, 0, 4000),
      make("wireframes", "Wireframes", "Jamie", "build", 3, 4, 6, ["strategy"], 0, 0, 16000, 0, 4000),
      make("design", "Visual design", "Jamie", "build", 4, 5, 8, ["wireframes"], 0, 0, 22000, 0, 5000),
      make("development", "Development", "Morgan", "build", 5, 7, 11, ["design"], 0, 0, 38000, 0, 7000),
      make("content", "Content production", "Sam", "build", 3, 4, 7, ["strategy"], 0, 0, 14000, 0, 3500),
      make("qa", "Testing & quality assurance", "Morgan", "launch", 2, 3, 6, ["development", "content"], 0, 0, 16000, 0, 4500),
      make("launch", "Launch day", "Team", "launch", 0, 0, 0, ["qa"], 0, 1, 5000, 0, 5000)
    ] };
  }

  function normalize(value) {
    Schedule.validate(value);
    const numeric = (item, key) => Number.isFinite(Number(item[key])) && Number(item[key]) >= 0 ? Number(item[key]) : 0;
    const phases = Array.isArray(value.phases) && value.phases.length
      ? value.phases.filter(phase => phase && typeof phase.name === "string" && phase.name.trim()).slice(0, 20).map((phase, index) => ({ id: typeof phase.id === "string" && phase.id ? phase.id : `phase-${index + 1}`, name: phase.name.trim().slice(0, 40), color: /^#[0-9a-f]{6}$/i.test(phase.color) ? phase.color : phasePalette[index % phasePalette.length] }))
      : defaultPhases();
    const validPhaseIds = new Set(phases.map(phase => phase.id));
    return { version: 1, name: value.name, start: value.start, includeWeekends: value.includeWeekends === true, note: typeof value.note === "string" ? value.note.slice(0, 180) : "", currency: typeof value.currency === "string" && /^[A-Z]{3}$/.test(value.currency) ? value.currency : "USD", phases, sample: value.sample === true, tasks: value.tasks.map(task => ({ id: task.id, name: task.name, owner: task.owner, phase: validPhaseIds.has(task.phase) ? task.phase : phases[0].id, min: task.min, mode: task.mode, max: task.max, deps: [...task.deps], progress: task.progress, offset: task.offset, lag: task.lag, budget: numeric(task, "budget"), spent: numeric(task, "spent"), burnRate: numeric(task, "burnRate") })) };
  }

  function dateAt(days) {
    return Schedule.scheduleDayToDate(project.start, Math.ceil(days - 1e-9), project.includeWeekends);
  }
  function offsetDate(days) {
    return new Date(Date.parse(project.start + "T00:00:00Z") + Math.ceil(days - 1e-9) * DAY);
  }
  function dateLabel(days, year = false) {
    return dateAt(days).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
  }
  function toast(message) {
    clearTimeout(toastTimer);
    $("toast").textContent = message;
    $("toast").hidden = false;
    toastTimer = setTimeout(() => { $("toast").hidden = true; }, 4500);
  }
  function save() {
    try {
      localStorage.setItem(STORAGE, JSON.stringify(project));
      $("save-status").innerHTML = "<span></span>Saved on this device";
    } catch {
      $("save-status").textContent = "Not saved";
      toast("Local saving is unavailable. Export your plan to keep a copy.");
    }
  }
  function commit(candidate, message) {
    const clean = normalize(candidate);
    const calculated = Schedule.calculate(clean);
    history.push(clone(project));
    if (history.length > 30) history.shift();
    project = clean;
    result = calculated;
    save();
    render();
    if (message) toast(message);
  }
  function refreshIcons() { lucide.createIcons(); }
  function money(value) {
    try { return new Intl.NumberFormat("en-US", { style: "currency", currency: project.currency, maximumFractionDigits: 0 }).format(value); }
    catch { return `${project.currency} ${number(value).toLocaleString("en-US")}`; }
  }
  function render() {
    document.title = `${project.name} | Waypoint`;
    $("project-name").textContent = project.name;
    $("breadcrumb").textContent = project.name;
    $("project-subtitle").textContent = project.note || "Project schedule";
    $("sample-tag").hidden = !project.sample;
    $("metric-finish").textContent = project.tasks.length ? dateLabel(result.finish) : "Not scheduled";
    const dayType = project.includeWeekends ? "calendar days" : "working days";
    $("metric-duration").textContent = `${number(result.finish)} ${dayType} from ${dateLabel(0)}`;
    $("calendar-note").textContent = project.includeWeekends ? "Calendar days" : "Working days";
    $("metric-p80").textContent = project.tasks.length ? dateLabel(result.p80) : "-";
    $("metric-buffer").textContent = `${Math.max(0, number(result.p80 - result.finish))} days`;
    const total = project.tasks.reduce((sum, task) => sum + task.mode, 0);
    const progress = total ? Math.round(project.tasks.reduce((sum, task) => sum + task.mode * task.progress, 0) / total) : 0;
    $("metric-progress").textContent = `${progress}%`;
    $("metric-count").textContent = `${project.tasks.filter(task => task.progress === 100).length} of ${project.tasks.length} complete`;
    $("project-progress").style.width = `${progress}%`;
    $("date-range").textContent = `${dateLabel(0)} - ${dateLabel(result.p90, true)}`;
    const links = project.tasks.reduce((sum, task) => sum + task.deps.length, 0);
    const critical = project.tasks.filter(task => result.rows[task.id].critical).length;
    $("dependency-summary").textContent = `${links} dependencies. One connected plan.`;
    $("critical-summary").textContent = `${critical} tasks on the critical path · ${result.iterations.toLocaleString()} simulated schedules`;
    $("undo-button").disabled = !history.length;
    $("phase-legend").innerHTML = project.phases.map(phase => `<span><b class="legend-line" style="background:${escape(phase.color)}"></b>${escape(phase.name)}</span>`).join("") + '<span><b class="legend-range"></b>P10 start to P90 finish</span><span><b class="legend-diamond"></b>Milestone</span>';
    filtered = project.tasks.filter(task => `${task.name} ${task.owner}`.toLowerCase().includes(query));
    renderView();
  }
  function renderView() {
    for (const name of ["timeline", "tasks", "forecast", "budget"]) {
      $("view-" + name).hidden = activeView !== name;
      $("tab-" + name).classList.toggle("active", activeView === name);
      $("tab-" + name).setAttribute("aria-selected", activeView === name);
    }
    $("search").disabled = activeView === "forecast" || activeView === "budget";
    for (const id of ["show-risk", "show-critical", "zoom-out", "zoom-in", "fit-chart"]) $(id).disabled = activeView !== "timeline";
    if (activeView === "timeline") renderTimeline();
    if (activeView === "tasks") renderTable();
    if (activeView === "forecast") {
      renderForecast();
      const assumptions = $("view-forecast").querySelector(".assumptions");
      assumptions.textContent = assumptions.textContent.replace("calendar days", project.includeWeekends ? "calendar days" : "working days");
    }
    if (activeView === "budget") renderBudget();
    refreshIcons();
  }
  function emptyMarkup() {
    return `<div class="empty-state">${icon("calendar-plus")}${project.tasks.length ? "No tasks match your search." : "Your next project starts here."}${!project.tasks.length ? '<br><button class="button primary" data-add-task>Add task</button>' : ""}</div>`;
  }
  function timelineDays() {
    return Math.max(21, Math.ceil(Math.max(result.finish, ...Object.values(result.rows).map(row => row.p90End)) + 4));
  }
  function renderTimeline() {
    if (!filtered.length) { $("gantt").innerHTML = emptyMarkup(); return; }
    const days = timelineDays();
    const rowHeight = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--row-height"));
    const showRisk = $("show-risk").checked;
    const showCritical = $("show-critical").checked;
    const months = [];
    let dayHeader = "", weekends = "";
    for (let day = 0; day < days; day++) {
      const date = dateAt(day);
      const key = `${date.getUTCFullYear()}-${date.getUTCMonth()}`;
      if (!months.length || months[months.length - 1].key !== key) months.push({ key, count: 0, label: date.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }) });
      months[months.length - 1].count++;
      const weekend = date.getUTCDay() === 0 || date.getUTCDay() === 6;
      dayHeader += `<span class="day-label${weekend ? " weekend" : ""}" title="${escape(dateLabel(day, true))}">${scale >= 16 || day % 2 === 0 ? date.getUTCDate() : ""}</span>`;
      if (weekend && project.includeWeekends) weekends += `<span class="weekend-band" style="left:${day * scale}px;width:${scale}px"></span>`;
    }
    const lookup = new Map(filtered.map((task, index) => [task.id, index]));
    let edges = "";
    filtered.forEach((task, index) => {
      for (const dep of task.deps) {
        if (!lookup.has(dep)) continue;
        const from = result.rows[dep];
        const to = result.rows[task.id];
        const fromX = from.end * scale + (project.tasks.find(item => item.id === dep).mode === 0 ? 7 : 1);
        const toX = to.start * scale - (task.mode === 0 ? 8 : 3);
        const fromY = lookup.get(dep) * rowHeight + rowHeight / 2;
        const toY = index * rowHeight + rowHeight / 2;
        const elbow = Math.max(fromX + 8, toX - 10);
        const critical = showCritical && from.critical && to.critical && Math.abs(from.end + task.lag - to.start) < 0.00001;
        const path = toX >= fromX + 10
          ? `M ${fromX} ${fromY} H ${elbow} V ${toY} H ${toX}`
          : `M ${fromX} ${fromY} H ${fromX + 9} V ${fromY + rowHeight / 2 - 4} H ${toX - 9} V ${toY} H ${toX}`;
        edges += `<path class="dependency-path${critical ? " critical" : ""}" d="${path}" marker-end="url(#arrow${critical ? "-critical" : ""})"/>`;
      }
    });
    let html = `<div class="chart-content" style="--day-width:${scale}px;--chart-width:calc(var(--label-width) + ${days * scale}px)"><div class="chart-header"><div class="chart-corner"><span class="task-heading">${icon("list-filter")}<span>TASK NAME</span><b class="task-count">${filtered.length}</b></span><span>DAYS</span></div><div class="date-header"><div class="month-strip">${months.map(month => `<span class="month-label" style="width:${month.count * scale}px">${month.label}</span>`).join("")}</div><div class="day-strip">${dayHeader}</div></div></div>`;
    filtered.forEach((task, index) => {
      const row = result.rows[task.id];
      const phase = phaseOf(task);
      const phaseColor = escape(phase.color);
      const title = `${task.name}\nPlanned: ${dateLabel(row.start)} - ${dateLabel(row.end)}\nP90 finish: ${dateLabel(row.p90End)}\nSlack: ${number(row.slack)} days`;
      html += `<div class="gantt-row phase-custom"><button class="row-label" data-edit="${task.id}" title="Edit ${escape(task.name)}"><span class="row-number">${String(index + 1).padStart(2, "0")}</span><b class="phase-dot" style="background:${phaseColor}"></b><span class="task-label-content"><span class="task-label-name">${escape(task.name)}</span><span class="task-label-meta"><b class="owner-dot">${escape((task.owner || "?").slice(0, 1).toUpperCase())}</b>${escape(task.owner || "Unassigned")}${task.progress ? ` · ${task.progress}%` : ""}</span></span><span class="row-duration">${task.mode}d</span></button><div class="row-track">${weekends}${showRisk ? `<span class="uncertainty-band" style="left:${row.p10Start * scale}px;width:${Math.max(2, (row.p90End - row.p10Start) * scale)}px" title="P10 start to P90 finish"></span>` : ""}<button class="task-bar phase-custom${showCritical && row.critical ? " is-critical" : ""}${task.mode === 0 ? " milestone" : ""}" data-edit="${task.id}" style="left:${row.start * scale}px;width:${Math.max(7, task.mode * scale)}px;background:${phaseColor};border-color:${phaseColor}" title="${escape(title)}" aria-label="Edit ${escape(task.name)}"><span class="bar-progress" style="width:${task.progress}%"></span><span class="bar-title">${escape(task.name)}</span>${task.mode > 0 ? `<span class="resize-handle" data-resize="${task.id}" title="Resize duration"></span>` : ""}</button>${task.mode === 0 ? `<span class="milestone-label" style="left:${row.start * scale + 15}px">${escape(task.name)}</span>` : ""}</div></div>`;
    });
    html += `<svg class="dependency-layer" aria-hidden="true" width="${days * scale}" height="${filtered.length * rowHeight}"><defs><marker id="arrow" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M 0 0 L 6 3 L 0 6 z" fill="#9bada0"/></marker><marker id="arrow-critical" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M 0 0 L 6 3 L 0 6 z" fill="#bd7668"/></marker></defs>${edges}</svg></div>`;
    $("gantt").innerHTML = html;
    $("zoom-label").textContent = `${Math.round(scale / 26 * 100)}%`;
  }
  function renderTable() {
    if (!filtered.length) { $("view-tasks").innerHTML = emptyMarkup(); return; }
    const names = Object.fromEntries(project.tasks.map(task => [task.id, task.name]));
    $("view-tasks").innerHTML = `<div class="table-wrap"><table class="task-table"><thead><tr><th>Task name</th><th>Owner</th><th>Start</th><th>Most likely</th><th>Range</th><th>Predecessors</th><th>Progress</th><th>Budget</th><th></th></tr></thead><tbody>${filtered.map(task => { const forecast = task.spent + task.burnRate * task.mode * (1 - task.progress / 100); return `<tr class="phase-custom"><td><button class="table-task" data-edit="${task.id}"><b class="phase-dot" style="background:${escape(phaseOf(task).color)}"></b>${escape(task.name)}</button></td><td>${escape(task.owner || "Unassigned")}</td><td>${dateLabel(result.rows[task.id].start)}</td><td>${task.mode} days</td><td class="table-range">${task.min} - ${task.max}d</td><td class="table-deps">${escape(task.deps.map(id => names[id]).join(", ") || "None")}</td><td>${task.progress}%<div class="table-progress"><span style="width:${task.progress}%"></span></div></td><td>${money(task.budget)}<span class="table-budget-forecast">Forecast ${money(forecast)}</span></td><td><button class="icon-button" data-edit="${task.id}" title="Edit task" aria-label="Edit ${escape(task.name)}">${icon("pencil")}</button></td></tr>`; }).join("")}</tbody></table></div>`;
  }
  function renderBudget() {
    if (!project.tasks.length) { $("view-budget").innerHTML = emptyMarkup(); return; }
    const rows = project.tasks.map(task => {
      const remainingDuration = task.mode * (1 - task.progress / 100);
      const forecast = task.spent + task.burnRate * remainingDuration;
      return { task, remainingDuration, forecast, variance: forecast - task.budget };
    });
    const totalBudget = rows.reduce((sum, row) => sum + row.task.budget, 0);
    const totalSpent = rows.reduce((sum, row) => sum + row.task.spent, 0);
    const totalForecast = rows.reduce((sum, row) => sum + row.forecast, 0);
    const variance = totalForecast - totalBudget;
    const remainingBudget = totalBudget - totalSpent;
    const spentPercent = totalBudget ? Math.min(100, Math.max(0, totalSpent / totalBudget * 100)) : 0;
    const forecastPercent = totalBudget ? Math.max(0, totalForecast / totalBudget * 100) : 0;
    const status = variance > 0 ? "Over budget" : "Within budget";
    $("view-budget").innerHTML = `<div class="budget-layout"><section><div class="budget-heading"><div><h2 class="section-title">Task budgets</h2><p class="section-subtitle">Total and burn-rate forecast across ${project.tasks.length} tasks</p></div></div><div class="budget-metrics"><div class="budget-metric"><span>Total budget</span><strong>${money(totalBudget)}</strong></div><div class="budget-metric"><span>Current spend</span><strong>${money(totalSpent)}</strong></div><div class="budget-metric"><span>Forecast at completion</span><strong>${money(totalForecast)}</strong></div><div class="budget-metric ${variance > 0 ? "over" : "under"}"><span>${status}</span><strong>${money(Math.abs(variance))}</strong></div></div><div class="budget-bar-section"><div class="budget-bar-label"><span>Spent ${number(spentPercent)}%</span><span>${money(remainingBudget)} budget remaining</span></div><div class="budget-bar"><span style="width:${spentPercent}%"></span></div><div class="forecast-marker" style="left:${Math.min(100, forecastPercent)}%"><span>Forecast ${money(totalForecast)}</span></div></div><div class="task-budget-table"><table><thead><tr><th>Task</th><th>Budget</th><th>Current</th><th>Burn rate</th><th>Forecast</th><th>Variance</th></tr></thead><tbody>${rows.map(row => `<tr><td><button class="text-button" data-edit="${row.task.id}">${escape(row.task.name)}</button></td><td>${money(row.task.budget)}</td><td>${money(row.task.spent)}</td><td>${money(row.task.burnRate)} / day</td><td>${money(row.forecast)}</td><td class="${row.variance > 0 ? "over" : "under"}">${row.variance > 0 ? "+" : ""}${money(row.variance)}</td></tr>`).join("")}</tbody></table></div></section><aside class="budget-sidebar"><h3>Forecast assumptions</h3><div class="budget-detail"><span>Tasks tracked</span><strong>${rows.length}</strong></div><div class="budget-detail"><span>Combined burn rate</span><strong>${money(rows.reduce((sum, row) => sum + row.task.burnRate, 0))} / day</strong></div><p class="assumptions">Each task forecast = current spend + task burn rate × remaining task duration. Remaining duration is based on task completion and duration estimates.</p></aside></div>`;
  }
  function renderForecast() {
    if (!project.tasks.length) { $("view-forecast").innerHTML = emptyMarkup(); return; }
    const low = result.finishes[0], high = result.finishes[result.finishes.length - 1];
    const bins = Array.from({ length: 28 }, () => 0);
    const span = Math.max(1, high - low);
    result.finishes.forEach(finish => bins[Math.min(27, Math.floor((finish - low) / span * 28))]++);
    const maxCount = Math.max(...bins);
    const drivers = project.tasks.map(task => ({ task, spread: result.rows[task.id].p90End - result.rows[task.id].p50End })).sort((left, right) => right.spread - left.spread).slice(0, 5);
    $("view-forecast").innerHTML = `<div class="forecast-layout"><div><h2 class="section-title">Where could your finish land?</h2><p class="section-subtitle">${result.iterations.toLocaleString()} scenarios · Project finish-date distribution</p><div class="forecast-chart" role="img" aria-label="Histogram of simulated project finish dates, ranging from ${dateLabel(low)} to ${dateLabel(high)}">${bins.map((count, index) => `<div class="histogram-bin${low + span * (index + 0.5) / 28 >= result.p80 ? " p80-bin" : ""}" style="height:${Math.max(1, count / maxCount * 100)}%" title="${dateLabel(low + span * index / 28)}: ${count} scenarios (${number(count / result.iterations * 100)}%)"></div>`).join("")}</div><div class="histogram-axis"><span>${dateLabel(low)}</span><span>${dateLabel(low + span / 2)}</span><span>${dateLabel(high)}</span></div><div class="forecast-legend"><b></b>Finishes beyond the P80 date</div></div><aside class="forecast-sidebar"><h2 class="section-title">Finish confidence</h2>${[["P10 · optimistic", result.p10], ["P50 · median", result.p50], ["P80 · confident", result.p80], ["P90 · cautious", result.p90]].map(([label, finish], index) => `<div class="confidence-row${index === 2 ? " highlight" : ""}"><span>${label}</span><strong>${dateLabel(finish)}</strong></div>`).join("")}<p class="assumptions">Model: independent triangular task durations; finish-to-start links and calendar days. No resource limits, holidays, or shared-risk correlation. Completion percentages do not reduce durations.</p></aside></div><div class="risk-drivers"><h3>Downstream uncertainty exposure <span class="section-subtitle">· P90 minus P50 finish</span></h3>${drivers.map(({ task, spread }) => `<div class="driver-row"><b class="phase-dot"></b><button class="text-button driver-name" data-edit="${task.id}">${escape(task.name)}</button><div class="driver-bar"><span style="width:${drivers[0].spread ? spread / drivers[0].spread * 100 : 0}%"></span></div><span class="driver-days">${number(spread)} days</span></div>`).join("")}</div>`;
  }

  function openTask(id = null) {
    editingId = id;
    const task = project.tasks.find(item => item.id === id) || { name: "", owner: "", phase: "build", min: 2, mode: 3, max: 5, offset: 0, lag: 0, progress: 0, budget: 0, spent: 0, burnRate: 0, deps: [] };
    $("editor-title").textContent = id ? "Edit task" : "Add a task";
    $("task-phase").innerHTML = project.phases.map(phase => `<option value="${escape(phase.id)}">${escape(phase.name)}</option>`).join("");
    for (const key of ["name", "owner", "phase", "min", "mode", "max", "lag", "progress", "budget", "spent", "burn-rate"]) {
      const fieldKey = key === "burn-rate" ? "burnRate" : key;
      $("task-" + key).value = task[fieldKey] ?? 0;
    }
    $("task-offset").value = offsetDate(task.offset).toISOString().slice(0, 10);
    $("duration-units").textContent = project.includeWeekends ? "calendar days" : "working days";
    $("lag-units").textContent = project.includeWeekends ? "calendar days" : "working days";
    $("task-progress").value = task.progress;
    $("progress-value").textContent = task.progress + "%";
    $("task-error").textContent = "";
    $("delete-task").hidden = !id;
    const downstream = new Set(id ? [id] : []);
    let changed = true;
    while (changed) {
      changed = false;
      project.tasks.forEach(item => { if (!downstream.has(item.id) && item.deps.some(dep => downstream.has(dep))) { downstream.add(item.id); changed = true; } });
    }
    $("dependency-options").innerHTML = project.tasks.filter(item => item.id !== id).map(item => `<label class="dependency-option${downstream.has(item.id) ? " disabled" : ""}" ${downstream.has(item.id) ? 'title="This task is downstream and would create a circular dependency"' : ""}><input type="checkbox" value="${item.id}" ${task.deps.includes(item.id) ? "checked" : ""} ${downstream.has(item.id) ? "disabled" : ""}>${escape(item.name)}</label>`).join("") || '<p class="dependency-empty">No other tasks yet.</p>';
    $("dependency-count").textContent = `${task.deps.length} selected`;
    $("task-dialog").showModal();
    $("task-name").focus();
  }
  function addPhaseRow(phase, index) {
    const colors = phasePalette.includes(phase.color.toLowerCase()) ? phasePalette : [phase.color, ...phasePalette];
    const names = ["Blue", "Orange", "Yellow", "Purple", "Green", "Cyan", "Red"];
    const row = document.createElement("div");
    row.className = "phase-setting";
    row.dataset.phaseId = phase.id;
    row.innerHTML = `<div class="phase-setting-header"><label>Phase name<input class="phase-name" maxlength="40" required value="${escape(phase.name)}"></label><button type="button" class="icon-button phase-remove" title="Remove phase" aria-label="Remove phase">${icon("trash-2")}</button></div><fieldset class="phase-colors"><legend>Color</legend>${colors.map(color => { const paletteIndex = phasePalette.indexOf(color.toLowerCase()); const label = paletteIndex < 0 ? "Existing color" : names[paletteIndex]; return `<label class="phase-swatch" title="${label}"><input type="radio" name="phase-color-${index}" value="${escape(color)}" aria-label="${label}" ${color.toLowerCase() === phase.color.toLowerCase() ? "checked" : ""}><span style="background:${escape(color)}"></span></label>`; }).join("")}</fieldset>`;
    $("settings-phases").appendChild(row);
  }
  function openSettings() {
    $("settings-name").value = project.name;
    $("settings-start").value = project.start;
    $("settings-weekends").checked = project.includeWeekends;
    $("settings-note").value = project.note;
    $("settings-phases").replaceChildren();
    project.phases.forEach(addPhaseRow);
    $("settings-currency").value = project.currency;
    $("project-error").textContent = "";
    $("project-dialog").showModal();
    refreshIcons();
  }
  $("add-phase").onclick = () => {
    const rows = [...$("settings-phases").children];
    if (rows.length >= 20) { $("project-error").textContent = "A project can contain up to 20 phases."; return; }
    let index = 1;
    const ids = new Set([...project.phases.map(phase => phase.id), ...rows.map(row => row.dataset.phaseId)]);
    while (ids.has(`phase-${index}`)) index++;
    addPhaseRow({ id: `phase-${index}`, name: "", color: phasePalette[rows.length % phasePalette.length] }, index + 20);
    refreshIcons();
    $("settings-phases").lastElementChild.querySelector(".phase-name").focus();
  };
  $("settings-phases").addEventListener("click", event => {
    const button = event.target.closest(".phase-remove");
    if (!button) return;
    const row = button.closest(".phase-setting");
    if ($("settings-phases").children.length === 1) { $("project-error").textContent = "A project needs at least one phase."; return; }
    if (project.tasks.some(task => task.phase === row.dataset.phaseId)) { $("project-error").textContent = "Reassign tasks before removing their phase."; return; }
    row.remove();
    $("project-error").textContent = "";
  });
  function confirmAction(title, message, action) {
    $("confirm-title").textContent = title;
    $("confirm-message").textContent = message;
    $("confirm-ok").onclick = () => { $("confirm-dialog").close(); action(); };
    $("confirm-dialog").showModal();
  }
  function fit() {
    const labelWidth = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--label-width"));
    scale = Math.max(12, Math.min(60, Math.floor(($("chart-scroller").clientWidth - labelWidth) / timelineDays())));
    renderView();
  }

  document.addEventListener("click", event => {
    const edit = event.target.closest("[data-edit]");
    if (edit && !dragging) openTask(edit.dataset.edit);
    if (event.target.closest("[data-add-task]")) openTask();
    const close = event.target.closest("[data-close]");
    if (close) $(close.dataset.close).close();
  });
  document.querySelectorAll("[data-view]").forEach(button => button.addEventListener("click", () => { activeView = button.dataset.view; renderView(); }));
  $("forecast-link").onclick = () => { activeView = "forecast"; renderView(); $("tab-forecast").focus(); };
  $("add-task").onclick = () => openTask();
  $("settings-button").onclick = openSettings;
  $("project-title").onclick = openSettings;
  $("search").oninput = event => { query = event.target.value.toLowerCase(); filtered = project.tasks.filter(task => `${task.name} ${task.owner}`.toLowerCase().includes(query)); renderView(); };
  $("show-risk").onchange = renderView;
  $("show-critical").onchange = renderView;
  $("zoom-in").onclick = () => { scale = Math.min(80, scale + 4); renderView(); };
  $("zoom-out").onclick = () => { scale = Math.max(8, scale - 4); renderView(); };
  $("fit-chart").onclick = fit;
  $("task-progress").oninput = event => { $("progress-value").textContent = event.target.value + "%"; };
  $("dependency-options").onchange = () => { $("dependency-count").textContent = `${$("dependency-options").querySelectorAll("input:checked").length} selected`; };
  $("task-form").onsubmit = event => {
    event.preventDefault();
    try {
      const offset = (Date.parse($("task-offset").value + "T00:00:00Z") - Date.parse(project.start + "T00:00:00Z")) / DAY;
      if (offset < 0) throw new Error("Earliest start cannot precede the project start date.");
      const budget = Number($("task-budget").value);
      const spent = Number($("task-spent").value);
      const burnRate = Number($("task-burn-rate").value);
      if (![budget, spent, burnRate].every(value => Number.isFinite(value) && value >= 0)) throw new Error("Task budget values must be valid non-negative numbers.");
      const task = { id: editingId || "task-" + (globalThis.crypto?.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 8)), name: $("task-name").value.trim(), owner: $("task-owner").value.trim(), phase: $("task-phase").value, min: Number($("task-min").value), mode: Number($("task-mode").value), max: Number($("task-max").value), offset, lag: Number($("task-lag").value), progress: Number($("task-progress").value), budget, spent, burnRate, deps: [...$("dependency-options").querySelectorAll("input:checked")].map(input => input.value) };
      const next = clone(project);
      if (editingId) next.tasks[next.tasks.findIndex(item => item.id === editingId)] = task;
      else next.tasks.push(task);
      commit(next, editingId ? "Task updated. Dependent dates recalculated." : "Task added to your plan.");
      $("task-dialog").close();
    } catch (error) { $("task-error").textContent = error.message; }
  };
  $("delete-task").onclick = () => {
    const id = editingId;
    const dependents = project.tasks.filter(task => task.deps.includes(id)).length;
    confirmAction("Delete this task?", `This removes the task${dependents ? ` and its links to ${dependents} dependent task(s)` : ""}. The remaining schedule will be recalculated. You can undo this change.`, () => {
      const next = clone(project);
      next.tasks = next.tasks.filter(task => task.id !== id).map(task => ({ ...task, deps: task.deps.filter(dep => dep !== id) }));
      commit(next, "Task deleted.");
      $("task-dialog").close();
    });
  };
  $("project-form").onsubmit = event => {
    event.preventDefault();
    try {
      const phases = [...$("settings-phases").children].map(row => ({ id: row.dataset.phaseId, name: row.querySelector(".phase-name").value.trim(), color: row.querySelector('input[type="radio"]:checked').value }));
      if (phases.some(phase => !phase.name)) throw new Error("Each phase needs a name.");
      if (new Set(phases.map(phase => phase.name.toLowerCase())).size !== phases.length) throw new Error("Phase names must be unique.");
      const validIds = new Set(phases.map(phase => phase.id));
      const next = clone(project);
      next.name = $("settings-name").value.trim();
      next.start = $("settings-start").value;
      next.includeWeekends = $("settings-weekends").checked;
      next.note = $("settings-note").value.trim();
      next.currency = $("settings-currency").value;
      next.phases = phases;
      next.tasks = next.tasks.map(task => ({ ...task, phase: validIds.has(task.phase) ? task.phase : phases[0].id }));
      commit(next, "Project settings updated.");
      $("project-dialog").close();
    } catch (error) { $("project-error").textContent = error.message; }
  };
  $("undo-button").onclick = () => {
    if (!history.length) return;
    project = history.pop();
    result = Schedule.calculate(project);
    save(); render(); toast("Last change undone.");
  };
  $("confirm-cancel").onclick = () => $("confirm-dialog").close();
  $("new-button").onclick = () => confirmAction("Start a new project?", "Your current plan will be replaced. Export a copy first to keep it. You can also undo this change.", () => { query = ""; $("search").value = ""; commit({ version: 1, name: "Untitled project", start: new Date().toISOString().slice(0, 10), note: "", sample: false, tasks: [] }); openSettings(); });
  $("reset-button").onclick = () => confirmAction("Reset the sample?", "Replace the current plan with the original sample project? You can undo this change.", () => { query = ""; $("search").value = ""; commit(sample(), "Sample restored."); });
  $("export-button").onclick = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(project, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = (project.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase() || "project") + ".json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("Project exported.");
  };
  $("import-button").onclick = () => { $("import-file").value = ""; $("import-file").click(); };
  $("import-file").onchange = async event => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      if (file.size > 2000000) throw new Error("Choose a project JSON file smaller than 2 MB.");
      const next = normalize(JSON.parse(await file.text()));
      confirmAction("Import project?", `Replace the current plan with “${next.name}” (${next.tasks.length} tasks)? You can undo this change.`, () => { query = ""; $("search").value = ""; commit(next, "Project imported."); });
    } catch (error) { toast("Import failed: " + error.message); }
  };
  $("gantt").addEventListener("pointerdown", event => {
    const handle = event.target.closest("[data-resize]");
    if (!handle || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const id = handle.dataset.resize;
    const task = project.tasks.find(item => item.id === id);
    const bar = handle.closest(".task-bar");
    const startX = event.clientX;
    let duration = task.mode;
    handle.setPointerCapture(event.pointerId);
    dragging = true;
    bar.classList.add("dragging");
    const move = nextEvent => {
      duration = Math.max(0.5, Math.min(3650 - (task.max - task.mode), task.mode + Math.round((nextEvent.clientX - startX) / scale * 2) / 2));
      bar.style.width = `${Math.max(7, duration * scale)}px`;
      bar.querySelector(".bar-title").textContent = `${duration} days`;
    };
    const finish = nextEvent => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", finish);
      handle.removeEventListener("pointercancel", cancel);
      if (handle.hasPointerCapture(nextEvent.pointerId)) handle.releasePointerCapture(nextEvent.pointerId);
      if (duration !== task.mode) {
        const next = clone(project);
        const changed = next.tasks.find(item => item.id === id);
        const delta = duration - task.mode;
        changed.min = Math.max(0, task.min + delta);
        changed.mode = duration;
        changed.max = task.max + delta;
        commit(next, `${task.name}: ${duration} days. Dependent dates updated.`);
      } else renderView();
      setTimeout(() => { dragging = false; }, 0);
    };
    const cancel = nextEvent => { duration = task.mode; finish(nextEvent); };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", finish);
    handle.addEventListener("pointercancel", cancel);
  });
  document.querySelectorAll("dialog").forEach(dialog => dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  }));

  try {
    const stored = localStorage.getItem(STORAGE);
    project = stored ? normalize(JSON.parse(stored)) : sample();
  } catch { project = sample(); toast("The saved plan could not be loaded. The sample is shown; import an exported copy to restore your work."); }
  result = Schedule.calculate(project);
  render();
  if (innerWidth > 760) fit();
})();