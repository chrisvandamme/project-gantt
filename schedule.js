(function (root) {
  "use strict";
  const graphlib = typeof module === "object" ? require("./vendor/graphlib.min.js") : root.graphlib;

  function validate(project) {
    if (!project || typeof project.name !== "string" || !project.name.trim() || project.name.length > 120) throw new Error("Give the project a name (up to 120 characters).");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(project.start) || !Number.isFinite(Date.parse(project.start + "T00:00:00Z")) || new Date(project.start + "T00:00:00Z").toISOString().slice(0, 10) !== project.start) throw new Error("Choose a valid project start date.");
    if (project.includeWeekends !== undefined && typeof project.includeWeekends !== "boolean") throw new Error("Weekend scheduling must be enabled or disabled.");
    if (!Array.isArray(project.tasks) || project.tasks.length > 200) throw new Error("A plan can contain up to 200 tasks.");
    const graph = new graphlib.Graph({ directed: true });
    const ids = new Set();
    for (const task of project.tasks) {
      if (typeof task.id !== "string" || !/^[a-zA-Z0-9_-]{1,60}$/.test(task.id) || ids.has(task.id)) throw new Error("Task IDs must be unique letters, numbers, underscores, or hyphens.");
      ids.add(task.id);
      graph.setNode(task.id);
      if (typeof task.name !== "string" || !task.name.trim() || task.name.length > 120) throw new Error("Every task needs a name (up to 120 characters).");
      if (typeof task.owner !== "string" || task.owner.length > 80) throw new Error("Task owners must be text (up to 80 characters).");
      for (const key of ["min", "mode", "max", "offset", "lag", "progress"]) {
        if (!Number.isFinite(task[key]) || task[key] < 0 || task[key] > (key === "progress" ? 100 : 3650)) throw new Error("Durations, delays, and progress must be valid non-negative numbers.");
      }
      if (task.min > task.mode || task.mode > task.max) throw new Error("Durations must satisfy optimistic <= most likely <= pessimistic.");
      if (!Array.isArray(task.deps) || task.deps.some(id => typeof id !== "string") || new Set(task.deps).size !== task.deps.length) throw new Error("Dependencies must be a list of unique task IDs.");
    }
    for (const task of project.tasks) {
      for (const predecessor of task.deps) {
        if (!ids.has(predecessor)) throw new Error("A dependency refers to a task that does not exist.");
        graph.setEdge(predecessor, task.id);
      }
    }
    if (!graphlib.alg.isAcyclic(graph)) throw new Error("Circular dependency: a task cannot depend on itself or a downstream task.");
    return { graph, order: graphlib.alg.topsort(graph) };
  }

  function quantile(sorted, probability) {
    if (!sorted.length) return 0;
    const index = (sorted.length - 1) * probability;
    const lower = Math.floor(index);
    return sorted[lower] + (sorted[Math.ceil(index)] - sorted[lower]) * (index - lower);
  }

  function randomGenerator(seed) {
    return function () {
      seed |= 0;
      seed = seed + 0x6D2B79F5 | 0;
      let value = Math.imul(seed ^ seed >>> 15, 1 | seed);
      value = value + Math.imul(value ^ value >>> 7, 61 | value) ^ value;
      return ((value ^ value >>> 14) >>> 0) / 4294967296;
    };
  }

  function triangular(task, random) {
    if (task.min === task.max) return task.min;
    const draw = random();
    const range = task.max - task.min;
    const split = (task.mode - task.min) / range;
    return draw < split
      ? task.min + Math.sqrt(draw * range * (task.mode - task.min))
      : task.max - Math.sqrt((1 - draw) * range * (task.max - task.mode));
  }

  function isWeekend(timestamp) {
    const day = new Date(timestamp).getUTCDay();
    return day === 0 || day === 6;
  }

  function calendarOffsetToWorkday(start, offset) {
    const day = 86400000;
    const startTime = Date.parse(start + "T00:00:00Z");
    const wholeDays = Math.floor(offset);
    let targetTime = startTime + wholeDays * day;
    let fraction = offset - wholeDays;
    while (isWeekend(targetTime)) {
      targetTime += day;
      fraction = 0;
    }
    let workdays = 0;
    for (let time = startTime; time < targetTime; time += day) {
      if (!isWeekend(time)) workdays++;
    }
    return workdays + fraction;
  }

  function scheduleDayToDate(start, scheduleDay, includeWeekends = true) {
    const day = 86400000;
    let timestamp = Date.parse(start + "T00:00:00Z");
    if (includeWeekends) return new Date(timestamp + scheduleDay * day);
    while (isWeekend(timestamp)) timestamp += day;
    const wholeDays = Math.floor(scheduleDay);
    let workdays = 0;
    while (workdays < wholeDays) {
      timestamp += day;
      if (!isWeekend(timestamp)) workdays++;
    }
    return new Date(timestamp + (scheduleDay - wholeDays) * day);
  }

  function calculate(project, iterations = 2000, seed = 1729) {
    if (!Number.isInteger(iterations) || iterations < 1 || iterations > 20000) throw new Error("Simulation count must be between 1 and 20,000.");
    const { graph, order } = validate(project);
    const byId = Object.fromEntries(project.tasks.map(task => [task.id, task]));
    const includeWeekends = project.includeWeekends !== false;
    const offsets = Object.fromEntries(project.tasks.map(task => [task.id, includeWeekends ? task.offset : calendarOffsetToWorkday(project.start, task.offset)]));
    const rows = Object.create(null);
    let finish = 0;
    for (const id of order) {
      const task = byId[id];
      const start = Math.max(offsets[id], ...task.deps.map(dep => rows[dep].end + task.lag));
      rows[id] = { start, end: start + task.mode, starts: [], ends: [] };
      finish = Math.max(finish, rows[id].end);
    }
    for (const id of [...order].reverse()) {
      const successors = graph.successors(id);
      const latestEnd = successors.length ? Math.min(...successors.map(next => rows[next].latestStart - byId[next].lag)) : finish;
      rows[id].latestStart = latestEnd - byId[id].mode;
      rows[id].slack = Math.max(0, rows[id].latestStart - rows[id].start);
      rows[id].critical = rows[id].slack < 0.00001;
    }
    const random = randomGenerator(seed);
    const finishes = [];
    for (let iteration = 0; iteration < iterations; iteration++) {
      const ends = Object.create(null);
      let projectEnd = 0;
      for (const id of order) {
        const task = byId[id];
        const start = Math.max(offsets[id], ...task.deps.map(dep => ends[dep] + task.lag));
        ends[id] = start + triangular(task, random);
        rows[id].starts.push(start);
        rows[id].ends.push(ends[id]);
        projectEnd = Math.max(projectEnd, ends[id]);
      }
      finishes.push(projectEnd);
    }
    finishes.sort((left, right) => left - right);
    for (const id of order) {
      rows[id].starts.sort((left, right) => left - right);
      rows[id].ends.sort((left, right) => left - right);
      rows[id].p10Start = quantile(rows[id].starts, 0.1);
      rows[id].p50End = quantile(rows[id].ends, 0.5);
      rows[id].p90End = quantile(rows[id].ends, 0.9);
    }
    return { rows, finish, finishes, p10: quantile(finishes, 0.1), p50: quantile(finishes, 0.5), p80: quantile(finishes, 0.8), p90: quantile(finishes, 0.9), iterations };
  }

  const api = { validate, calculate, quantile, scheduleDayToDate };
  if (typeof module === "object") module.exports = api;
  else root.Schedule = api;
})(typeof globalThis !== "undefined" ? globalThis : this);