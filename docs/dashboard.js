const signals = [
  ["delivery", "Delivery"],
  ["breadth", "Breadth"],
  ["multiplier", "Multiplier"],
  ["health", "Code health"],
];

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
  url.searchParams.set("q", `is:pr is:merged ${qualifier}:${login} merged:${report.start}..${report.end}`);
  return url.href;
}

function evidenceGroup(heading, examples, sample) {
  const group = element("div", undefined, "evidence-group");
  group.append(element("h3", heading));
  if (!examples.length) {
    group.append(element("p", "No representative examples available.", "example-note"));
    return group;
  }
  const list = element("ul", undefined, "examples");
  for (const { title, url, area, note, botAuthor } of examples) {
    const item = element("li");
    const label = element("div", undefined, "example-title");
    label.append(sample ? element("span", title) : githubLink(title, url));
    label.append(element("span", ` · ${area}`, "area"));
    item.append(label, element("p", botAuthor ? `${note} Authored by ${botAuthor}.` : note, "example-note"));
    list.append(item);
  }
  group.append(list);
  return group;
}

function renderEvidence(report, engineer, score) {
  const title = element("h2", engineer.name);
  title.id = "evidence-title";
  const reverts = `${engineer.revertedPrs} reverted ${engineer.revertedPrs === 1 ? "PR" : "PRs"}`;
  const tags = element("div", undefined, "tags");
  for (const area of engineer.areas) tags.append(element("span", area, "tag"));
  const inputs = element("div", undefined, "evidence-group");
  const list = element("ul", undefined, "inputs");
  for (const [key, label] of signals) {
    const item = element("li", undefined, key);
    item.append(element("strong", label), document.createTextNode(engineer.signals[key].inputs));
    list.append(item);
  }
  inputs.append(element("h3", "What went into the score"), list);
  const who = element("div");
  who.append(title, element("p", `@${engineer.login} · ${engineer.weeksActive} weeks active · ${reverts}`, "context"));
  const head = element("div", undefined, "evidence-head");
  head.append(avatar(engineer.name, true), who, scoreNode(score));
  const children = [
    head,
    tags,
    evidenceGroup("Merged work", engineer.mergedExamples, report.sample),
    evidenceGroup("Review impact", engineer.reviewExamples, report.sample),
  ];
  if (!report.sample) {
    const links = element("div", undefined, "links");
    links.append(
      githubLink("Search merged PRs ↗", searchUrl(report, "author", engineer.login)),
      githubLink("Search reviewed PRs ↗", searchUrl(report, "reviewed-by", engineer.login)),
    );
    children.push(links);
  }
  byId("evidence").replaceChildren(...children, inputs);
}

function render(report) {
  byId("sample").hidden = !report.sample;
  byId("scope").textContent = `${report.repository} · ${formatDate(report.start)} – ${formatDate(report.end)} (UTC) · Snapshot ${formatDate(report.generatedAt)}`;
  byId("coverage").textContent = report.coverage;
  byId("cohort").textContent = `Comparison cohort: ${report.cohortSize} eligible human contributors. Eligibility: at least 10 credited merged PRs in the window, or a GitHub MEMBER/COLLABORATOR association.`;
  for (const [key, label] of signals) {
    byId("method").append(element("li", `${label}: ${report.method[key]}`));
  }

  const entries = report.engineers.map((engineer) => {
    const total = signals.reduce((sum, [key]) => {
      const { percentile } = engineer.signals[key];
      if (!Number.isFinite(percentile) || percentile < 0 || percentile > 100) {
        throw new Error(`Invalid ${key} percentile for ${engineer.login}`);
      }
      return sum + percentile;
    }, 0);
    return { engineer, score: total / signals.length };
  }).sort((a, b) => b.score - a.score || a.engineer.login.localeCompare(b.engineer.login)).slice(0, 5);
  if (!entries.length) throw new Error("The snapshot contains no ranked engineers");

  const buttons = [];
  function select(index) {
    renderEvidence(report, entries[index].engineer, entries[index].score);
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
      metric.title = `${label} percentile: ${percentile}. ${inputs}`;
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

try {
  const response = await fetch(new URL("./data.json", import.meta.url));
  if (!response.ok) throw new Error(`Snapshot request returned HTTP ${response.status}`);
  render(await response.json());
} catch (error) {
  console.error("Could not load the dashboard snapshot:", error);
  byId("coverage").textContent = "The dashboard snapshot could not be loaded. Reload to try again.";
}
