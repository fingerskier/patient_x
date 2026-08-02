// Lightweight parsers that turn raw health/fitness data files into
// structured metadata summaries. Nothing here sends data anywhere —
// parsing is fully local.

const ISO_DATE_RE = /\d{4}-\d{2}-\d{2}/g;

export function detectType(filename, content) {
  const ext = filename.toLowerCase().split(".").pop();
  switch (ext) {
    case "csv":
    case "tsv":
      return "csv";
    case "json":
      return "json";
    case "gpx":
      return "gpx";
    case "tcx":
      return "tcx";
    case "xml":
      return content && content.includes("<HealthData") ? "apple-health" : "xml";
    case "md":
    case "markdown":
      return "markdown";
    case "txt":
    case "text":
      return "text";
    case "fit":
      return "fit";
    case "pdf":
      return "pdf";
    default:
      return "unknown";
  }
}

export function splitCsvLine(line, delimiter) {
  const out = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

export function parseCsv(content) {
  const lines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { headers: [], rows: [] };
  const delimiter = lines[0].includes("\t") ? "\t" : ",";
  const headers = splitCsvLine(lines[0], delimiter).map((h) => h.trim());
  const rows = lines.slice(1).map((l) => splitCsvLine(l, delimiter));
  return { headers, rows };
}

function numericStats(values) {
  const nums = values
    .map((v) => Number(String(v).replace(/[^0-9.eE+-]/g, "")))
    .filter((n) => Number.isFinite(n) && String(n).length > 0);
  if (nums.length === 0) return null;
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
  return { count: nums.length, min, max, mean: Number(mean.toFixed(3)) };
}

function dateRange(text) {
  const dates = text.match(ISO_DATE_RE);
  if (!dates || dates.length === 0) return null;
  const sorted = [...new Set(dates)].sort();
  return { first: sorted[0], last: sorted[sorted.length - 1] };
}

export function summarizeCsv(content) {
  const { headers, rows } = parseCsv(content);
  const columns = headers.map((name, i) => {
    const values = rows.map((r) => r[i]).filter((v) => v != null && v !== "");
    const stats = numericStats(values.slice(0, 5000));
    return stats ? { name, type: "numeric", ...stats } : { name, type: "text", count: values.length };
  });
  return {
    kind: "tabular",
    rowCount: rows.length,
    columns,
    dateRange: dateRange(content.slice(0, 500_000)),
  };
}

export function summarizeJson(content) {
  let data;
  try {
    data = JSON.parse(content);
  } catch {
    return { kind: "json", error: "invalid JSON" };
  }
  if (Array.isArray(data)) {
    const keys = data.length && typeof data[0] === "object" && data[0] !== null ? Object.keys(data[0]) : [];
    return { kind: "json-array", recordCount: data.length, recordKeys: keys, dateRange: dateRange(content.slice(0, 500_000)) };
  }
  if (typeof data === "object" && data !== null) {
    return { kind: "json-object", topLevelKeys: Object.keys(data), dateRange: dateRange(content.slice(0, 500_000)) };
  }
  return { kind: "json-scalar" };
}

export function summarizeGpx(content) {
  const trackPoints = (content.match(/<trkpt\b/g) || []).length;
  const tracks = (content.match(/<trk>/g) || []).length;
  const times = content.match(/<time>([^<]+)<\/time>/g) || [];
  const eles = (content.match(/<ele>([^<]+)<\/ele>/g) || [])
    .map((m) => Number(m.replace(/<\/?ele>/g, "")))
    .filter(Number.isFinite);
  return {
    kind: "gps-track",
    tracks,
    trackPoints,
    dateRange: dateRange(times.join(" ")),
    elevation: eles.length ? { min: Math.min(...eles), max: Math.max(...eles) } : null,
    note: "GPS coordinates are excluded from summaries for privacy",
  };
}

export function summarizeTcx(content) {
  const laps = (content.match(/<Lap\b/g) || []).length;
  const points = (content.match(/<Trackpoint>/g) || []).length;
  const hrs = (content.match(/<HeartRateBpm>\s*<Value>(\d+)<\/Value>/g) || [])
    .map((m) => Number(m.replace(/\D/g, "")))
    .filter(Number.isFinite);
  return {
    kind: "workout",
    laps,
    trackPoints: points,
    heartRate: hrs.length ? { min: Math.min(...hrs), max: Math.max(...hrs), samples: hrs.length } : null,
    dateRange: dateRange(content.slice(0, 500_000)),
  };
}

export function summarizeAppleHealth(content) {
  const typeCounts = {};
  const re = /<Record[^>]*\btype="([^"]+)"/g;
  let m;
  let total = 0;
  while ((m = re.exec(content)) !== null) {
    typeCounts[m[1]] = (typeCounts[m[1]] || 0) + 1;
    total++;
  }
  const workouts = (content.match(/<Workout\b/g) || []).length;
  return {
    kind: "apple-health-export",
    recordCount: total,
    workoutCount: workouts,
    recordTypes: typeCounts,
    dateRange: dateRange(content.slice(0, 2_000_000)),
  };
}

export function summarizeText(content) {
  const words = content.split(/\s+/).filter(Boolean).length;
  const lines = content.split(/\r?\n/).length;
  return { kind: "text", words, lines, dateRange: dateRange(content.slice(0, 500_000)) };
}

export function summarize(type, content) {
  switch (type) {
    case "csv":
      return summarizeCsv(content);
    case "json":
      return summarizeJson(content);
    case "gpx":
      return summarizeGpx(content);
    case "tcx":
      return summarizeTcx(content);
    case "apple-health":
    case "xml":
      return content.includes("<HealthData")
        ? summarizeAppleHealth(content)
        : { kind: "xml", bytes: content.length, dateRange: dateRange(content.slice(0, 500_000)) };
    case "markdown":
    case "text":
      return summarizeText(content);
    case "fit":
      return { kind: "binary-fitness", note: "FIT binary; parsed metadata only" };
    case "pdf":
      return { kind: "pdf", note: "PDF; content not extracted" };
    default:
      return { kind: "unknown" };
  }
}
