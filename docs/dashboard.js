const signals = [
  ["delivery", "Delivery"],
  ["multiplier", "Multiplier"],
  ["breadth", "Breadth"],
  ["health", "Code health"],
];

const descriptions = {
  delivery: "Features, fixes and performance work that shipped, with larger and wider-reaching PRs counting more and reverted PRs counting against.",
  multiplier: "Helping others ship: approving teammates' PRs and leaving review comments that led to changes.",
  breadth: "Working across many parts of the codebase, including frontend + backend and shared code.",
  health: "Refactors, removing dead code, and CI and build changes.",
};

const ordinal = (n) => `${n}${[11, 12, 13].includes(n % 100) ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
const byId = (id) => document.getElementById(id);
const formatDate = (date) => new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "UTC",
}).format(new Date(date));

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function initials(name) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join("");
}

function avatar(name, large) {
  const node = element("span", initials(name), large ? "avatar large" : "avatar");
  node.setAttribute("aria-hidden", "true");
  return node;
}

function scoreNode(score) {
  const node = element("span", score.toFixed(1), "score");
  node.append(element("small", "/100"));
  return node;
}

function githubUrl(href) {
  const url = new URL(href);
  if (url.origin !== "https://github.com") throw new Error("Expected a GitHub evidence URL");
  return url.href;
}

function githubLink(label, href) {
  const link = element("a", label);
  link.href = githubUrl(href);
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function searchUrl(report, qualifier, login) {
  const url = new URL(`/${report.repository}/pulls`, "https://github.com");
  // reviewed-by also matches comments on one's own PRs, so exclude those.
  const exclude = qualifier === "reviewed-by" ? ` -author:${login}` : "";
  url.searchParams.set("q", `is:pr is:merged ${qualifier}:${login}${exclude} merged:${report.start}..${report.end}`);
  return url.href;
}

function evidenceGroup(heading, examples, sample) {
  const group = element("div", undefined, "evidence-group");
  group.append(element("h3", heading));
  if (!examples.length) {
    group.append(element("p", "No examples found.", "example-note"));
    return group;
  }
  const list = element("ul", undefined, "examples");
  for (const [index, { title, url, area, note, botAuthor }] of examples.entries()) {
    const item = element("li");
    const label = element("div", undefined, "example-title");
    label.append(sample ? element("span", title) : githubLink(title, url));
    label.append(element("span", ` · ${area}`, "area"));
    item.append(label, element("p", botAuthor ? `${note} Authored by ${botAuthor}.` : note, "example-note"));
    if (index === 0) {
      const featured = element("ul", undefined, "examples");
      featured.append(item);
      group.append(featured);
      continue;
    }
    list.append(item);
  }
  if (examples.length > 1) {
    const more = element("details", undefined, "more-evidence");
    more.append(element("summary", `${examples.length - 1} more`), list);
    group.append(more);
  }
  return group;
}

function scoreTable(engineer, score, weights) {
  const table = element("table", undefined, "score-table");
  const head = element("tr");
  for (const text of ["Signal", "Percentile", "Weight", "Points"]) head.append(element("th", text));
  table.append(element("thead"), element("tbody"), element("tfoot"));
  table.tHead.append(head);
  for (const [key, label] of signals) {
    const { percentile, inputs } = engineer.signals[key];
    const row = element("tr", undefined, key);
    const name = element("td");
    name.append(element("strong", label), element("span", inputs, "inputs-detail"));
    row.append(
      name,
      element("td", String(percentile)),
      element("td", `× ${Math.round(weights[key] * 100)}%`),
      element("td", (percentile * weights[key]).toFixed(1)),
    );
    table.tBodies[0].append(row);
  }
  const total = element("tr");
  const label = element("td", "Score");
  label.colSpan = 3;
  total.append(label, element("td", score.toFixed(1)));
  table.tFoot.append(total);
  return table;
}

function renderEvidence(report, engineer, score, weights) {
  const title = element("h2", engineer.name);
  title.id = "evidence-title";
  const reverts = `${engineer.revertedPrs} reverted ${engineer.revertedPrs === 1 ? "PR" : "PRs"}`;
  const tags = element("div", undefined, "tags");
  for (const area of engineer.areas) tags.append(element("span", area, "tag"));
  const inputs = element("div", undefined, "evidence-group");
  inputs.append(element("h3", "Score breakdown"), scoreTable(engineer, score, weights));
  const who = element("div");
  who.append(title, element("p", `@${engineer.login} · ${engineer.weeksActive} weeks active · ${reverts}`, "context"));
  const head = element("div", undefined, "evidence-head");
  head.append(avatar(engineer.name, true), who, scoreNode(score));
  const children = [
    head,
    tags,
    evidenceGroup("Top merged PRs", engineer.mergedExamples, report.sample),
    evidenceGroup("Top reviews", engineer.reviewExamples, report.sample),
  ];
  if (!report.sample) {
    const links = element("div", undefined, "links");
    links.append(
      githubLink("Search merged PRs ↗", searchUrl(report, "author", engineer.login)),
      githubLink("Search PRs they reviewed ↗", searchUrl(report, "reviewed-by", engineer.login)),
    );
    children.push(links);
  }
  byId("evidence").replaceChildren(...children, inputs);
}

function render(report) {
  byId("sample").hidden = !report.sample;
  byId("scope").textContent = `${report.repository} · ${formatDate(report.start)} – ${formatDate(report.end)} (UTC) · Snapshot ${formatDate(report.generatedAt)}`;
  const coverage = byId("coverage");
  coverage.hidden = report.sample;
  const missingDates = report.meta?.missingDays?.length || report.meta?.fetchWindows?.missing?.length;
  const truncated = report.meta?.prs?.stillTruncated;
  if (!report.sample && (missingDates || truncated)) {
    const gaps = [];
    if (missingDates) gaps.push("some dates are missing");
    if (truncated) gaps.push(truncated === 1 ? "1 PR has incomplete records" : `${truncated} PRs have incomplete records`);
    coverage.textContent = `Partial results: ${gaps.join("; ")}. Rankings may change.`;
  } else {
    coverage.textContent = report.sample ? "" : report.coverage;
  }
  byId("cohort").textContent = `Compared against ${report.cohortSize} active PostHog engineers.`;
  const weights = report.scoreWeights ?? Object.fromEntries(signals.map(([key]) => [key, 1 / signals.length]));
  const weightTotal = signals.reduce((sum, [key]) => sum + weights[key], 0);
  const shares = Object.fromEntries(signals.map(([key]) => [key, weights[key] / weightTotal]));
  const pct = (key) => `${Math.round((100 * weights[key]) / weightTotal)}%`;
  for (const [key, label] of signals) {
    const item = element("li");
    item.append(element("strong", `${label} (${pct(key)}): `), document.createTextNode(descriptions[key]));
    byId("method").append(item);
  }
  byId("weighting").textContent = `Percentile = where someone ranks among the ${report.cohortSize} engineers on that signal. 90th percentile = in the top 10%; 100 = ranked #1. Score = each percentile × its weight, added up (e.g. 98 × 45% = 44.1 points).`;

  const entries = report.engineers.map((engineer) => {
    const total = signals.reduce((sum, [key]) => {
      const { percentile } = engineer.signals[key];
      if (!Number.isFinite(percentile) || percentile < 0 || percentile > 100) {
        throw new Error(`Invalid ${key} percentile for ${engineer.login}`);
      }
      return sum + percentile * weights[key];
    }, 0);
    return { engineer, score: total / weightTotal };
  }).sort((a, b) => b.score - a.score || a.engineer.login.localeCompare(b.engineer.login)).slice(0, 5);
  if (!entries.length) throw new Error("The snapshot contains no ranked engineers");

  const buttons = [];
  function select(index) {
    renderEvidence(report, entries[index].engineer, entries[index].score, shares);
    buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(i === index)));
  }
  for (const [index, { engineer, score }] of entries.entries()) {
    if (!report.sample) {
      for (const example of [...engineer.mergedExamples, ...engineer.reviewExamples]) githubUrl(example.url);
    }
    const button = element("button", undefined, "rank-card");
    button.type = "button";
    button.setAttribute("aria-controls", "evidence");
    button.addEventListener("click", () => select(index));
    const identity = element("span", undefined, "identity");
    identity.append(element("span", `#${index + 1}`, "rank"), avatar(engineer.name), element("strong", engineer.name), scoreNode(score));
    const bars = element("span", undefined, "signals");
    for (const [key, label] of signals) {
      const { percentile, inputs } = engineer.signals[key];
      const metric = element("span", undefined, `signal ${key}`);
      metric.title = `${label}: ${ordinal(percentile)} percentile (${percentile >= 100 ? "ranked #1" : `top ${100-percentile}% of engineers`}). ${inputs}`;
      const track = element("span", undefined, "track");
      track.setAttribute("aria-hidden", "true");
      const fill = element("span", undefined, "fill");
      fill.style.width = `${percentile}%`;
      track.append(fill);
      metric.append(element("span", label), element("strong", String(percentile)), track);
      bars.append(metric);
    }
    button.append(identity, element("span", engineer.summary, "summary"), bars);
    buttons.push(button);
    const item = element("li");
    item.append(button);
    byId("ranking").append(item);
  }
  select(0);
  byId("report").hidden = false;
}

// KaTeX is only needed inside "How scoring works", so load it when that section is first opened.
const KATEX = "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/";
document.querySelector("details.methodology")?.addEventListener("toggle", async (event) => {
  if (!event.target.open || event.target.dataset.texReady) return;
  event.target.dataset.texReady = "1";
  const formulas = [...event.target.querySelectorAll(".tex")];
  try {
    const css = Object.assign(document.createElement("link"), { rel: "stylesheet", href: `${KATEX}katex.min.css` });
    document.head.append(css);
    const { default: katex } = await import(`${KATEX}katex.mjs`);
    for (const node of formulas) katex.render(node.dataset.tex, node, { throwOnError: false, displayMode: true, output: "html" });
  } catch {
    for (const node of formulas) node.textContent = node.dataset.tex;
  }
});

try {
  const response = await fetch(new URL("./data.json", import.meta.url), { cache: "no-cache" });
  if (!response.ok) throw new Error(`Snapshot request returned HTTP ${response.status}`);
  render(await response.json());
} catch (error) {
  console.error("Could not load the dashboard snapshot:", error);
  byId("coverage").hidden = false;
  byId("coverage").textContent = "Couldn’t load the rankings. Reload to try again.";
}
