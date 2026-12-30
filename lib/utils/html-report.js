export const htmlReportStart = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Dependents report</title>
  <style>
    :root {
      color-scheme: light dark;
      --canvas: #f5f4fa;
      --paper: #fff;
      --ink: #202530;
      --muted: #586371;
      --border: #dedbe9;
      --accent: #5a42b4;
      --accent-surface: #f0ecff;
      --code: #00695d;
      --code-surface: #e8f5f2;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --canvas: #11141a;
        --paper: #191c24;
        --ink: #e4e9ef;
        --muted: #a5afbe;
        --border: #363748;
        --accent: #bcb0ff;
        --accent-surface: #2a2440;
        --code: #74e9cf;
        --code-surface: #172f2d;
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--canvas);
      color: var(--ink);
      font: 1rem/1.6 system-ui, sans-serif;
    }
    main {
      width: min(58rem, calc(100% - 2rem));
      margin: clamp(1rem, 5vw, 4rem) auto;
      padding: clamp(1rem, 4vw, 3rem);
      border: 1px solid var(--border);
      border-top: 4px solid var(--accent);
      border-radius: 0.75rem;
      background: var(--paper);
    }
    h1, h2 { line-height: 1.2; letter-spacing: -0.025em; }
    h1 { margin: 0 0 1.25rem; font-size: clamp(1.75rem, 5vw, 2.5rem); }
    h2 { margin: 0 0 0.8rem; font-size: 1.25rem; }
    .version-summaries {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr));
      gap: 1rem;
      margin-bottom: 2rem;
    }
    .version-summary {
      --card-accent: var(--accent);
      --card-surface: var(--accent-surface);
      min-width: 0;
      padding: 1.15rem 1.25rem;
      border: 1px solid var(--border);
      border-top: 3px solid var(--card-accent);
      border-radius: 0.5rem;
      background: var(--card-surface);
    }
    .version-summary:nth-child(2) {
      --card-accent: var(--code);
      --card-surface: var(--code-surface);
    }
    .version-summary h2 { color: var(--card-accent); font-size: 1.1rem; }
    .version-summary p:last-child { margin-bottom: 0; }
    p { margin: 0.4rem 0; overflow-wrap: anywhere; }
    em { color: var(--muted); }
    a { color: var(--accent); text-underline-offset: 0.15em; }
    a:focus-visible, .report-table:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }
    .report-table {
      overflow-x: auto;
      border: 1px solid var(--border);
      border-radius: 0.5rem;
    }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 0.65rem 0.9rem; text-align: left; }
    th { background: var(--accent-surface); color: var(--accent); font-size: 0.9rem; }
    td { border-top: 1px solid var(--border); }
    th:nth-child(2), th:nth-child(3), td:nth-child(2), td:nth-child(3) {
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
    td:first-child { overflow-wrap: anywhere; }
    code {
      padding: 0.12em 0.38em;
      border-radius: 0.25rem;
      background: var(--code-surface);
      color: var(--code);
      font: 0.88em ui-monospace, monospace;
    }
  </style>
</head>
<body>
<main>
`;

export const htmlReportEnd = '</main>\n</body>\n</html>\n';
