# Waypoint

An offline Gantt planner with dependency-aware scheduling and duration uncertainty.

## Open

Open `waypoint.html` in a modern browser. It is self-contained: no server,
installation, external fonts, or internet connection is needed. The editable
source version is `index.html`, with its adjacent scripts, stylesheet, and vendor folder.

## Plan

- Click a task name or bar to edit its owner, phase, duration estimates,
  earliest start, predecessor tasks, lag, or completion percentage.
- Drag the right edge of a task bar to resize its most-likely duration.
  All three estimates shift by the same amount, with the optimistic estimate
  floored at zero. Dependent dates recalculate after releasing the handle.
- Set all three estimates to zero for a milestone.
- Dependencies are finish-to-start. A task waits for all its predecessors.
  Its lag is applied after each predecessor finish; its earliest-start date
  is an additional lower bound. Cycles are rejected.
- Critical path highlights zero-slack tasks in the most-likely schedule.
- Use task search, zoom, fit-to-width, task list, risk forecast, and budget views.
- Set custom phases in Project settings, using one `Name | #hexcolor` entry per line. Assign each task to a configured phase in the task editor.
- Set each task's total budget, current spend, and burn rate in the task editor. The Budget view totals these values and forecasts completion cost per task and for the project.
- Project settings change the name, start date, and note. Changing the project
  start shifts the whole plan; earliest-start offsets remain relative to it.
- Weekends are excluded by default. Enable "Include weekends in schedule" in
  project settings to count Saturday and Sunday as working days.
- Undo retains the last 30 edits in the current session.

## Uncertainty

For each task, specify optimistic <= most likely <= pessimistic duration.
Each of 2,000 reproducible Monte Carlo runs independently samples a triangular
duration distribution for every task and reschedules the entire dependency
graph. Dependency joins use the latest sampled predecessor finish, so upstream
uncertainty propagates through the plan instead of adding independent buffers.

Solid bars are the schedule using most-likely durations. Striped bands span
each task's P10 start to its P90 finish. These are marginal quantile bounds,
not an 80% interval for task duration or a guarantee about the whole schedule.
The risk view shows project finish quantiles and downstream uncertainty
exposure (task P90 finish minus P50 finish), not a causal risk contribution.

Task durations and dependency lags use working days when weekends are excluded,
and calendar days when they are included. Holiday dates are not excluded. Date
labels round fractional finishes up to the next scheduled day boundary.

Assumptions: independent task durations, no shared-risk correlations, no
resource constraints, no holiday calendar, and no completion-based remaining
duration adjustment. Progress is descriptive only. Overall completion is
weighted by most-likely duration; zero-duration milestones have no weight.
Confidence estimates reflect the supplied assumptions, not a delivery guarantee.

## Your data

Edits save to this browser's local storage. Browser storage can be cleared or
unavailable, especially for local files or private browsing. Use Export to keep
a portable JSON backup. Import validates names, dates, numeric ranges, task
identifiers, dependencies, and cycles before replacing your plan. Plans support
up to 200 tasks. Nothing is uploaded or sent to an external service.

Local storage is scoped to the file/origin, not the physical HTML file's
contents. Exported JSON contains the plan; sharing the HTML does not include
your locally saved edits. Import the JSON in another browser to transfer them.

## Development

Requires Node.js for tests and rebuilding only, not for using the planner:

```sh
node schedule.test.cjs
node --check app.js
node build.cjs
```

`waypoint.html` is generated; edit the source files and rebuild it.

Local bundled libraries:
- @dagrejs/graphlib 2.2.4 (MIT), for graph validation and topological sorting.
- Lucide 0.468.0 (ISC), for interface icons; its license includes additional
  attribution for Feather-derived icons.

Their license texts are in `vendor/` and embedded in the standalone HTML.