# Project File Descriptions

## Top-Level Files

- `README.md` - Project documentation covering how to open and use Waypoint, scheduling assumptions, data storage and export behavior, development commands, and bundled dependencies.
- `index.html` - Editable web entry page for the app. It defines the page structure, controls, dialogs, Gantt timeline containers, task, forecast, and budget views, and loads the local CSS, scripts, and icon and graph libraries.
- `app.js` - Main browser application code. It manages projects and tasks, local-storage saving, undo history, import/export, dialogs, timeline and table rendering, search and zoom controls, drag resizing, event handlers, and the timeline, task, risk forecast, and budget views.
- `schedule.js` - Dependency-aware scheduling engine. It validates project data and task graphs, rejects missing or circular dependencies, calculates working or calendar schedules, computes critical paths and slack, runs reproducible Monte Carlo simulations, and returns quantile estimates.
- `style.css` - Complete visual layout and responsive styling for the interface, including the top bar, summary metrics, timeline, task table, forecast chart, dialogs, controls, mobile styles, configurable project phase colors, and budget tables.
- `build.cjs` - Node.js build script that reads the editable source files and creates `waypoint.html`. It inlines the stylesheet, JavaScript, vendor libraries, and third-party license text into one standalone HTML file.
- `schedule.test.cjs` - Node.js assertion test suite for `schedule.js`. It checks chains and parallel merges, lag and slack, cycle and dependency validation, date calculations, weekends, milestones, empty plans, offsets, uncertainty propagation, and reproducibility.
- `waypoint.html` - Generated self-contained release version of the app. It includes the HTML, CSS, JavaScript, bundled libraries, and license text, so it can be opened directly in a browser without a server or internet connection.

## `vendor/`

- `vendor/graphlib.min.js` - Minified Graphlib 2.2.4 library used to represent task dependencies as a directed graph and to perform topological sorting and cycle detection.
- `vendor/lucide.min.js` - Minified Lucide 0.468.0 icon library used to replace `data-lucide` elements with interface icons.
- `vendor/graphlib-LICENSE` - MIT license text for the bundled Graphlib library.
- `vendor/lucide-LICENSE` - ISC license text for the bundled Lucide library and attribution for its Feather-derived portions.
