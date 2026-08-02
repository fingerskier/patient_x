import test from "node:test";
import assert from "node:assert/strict";
import { detectType, parseCsv, summarize } from "../src/parsers.js";

test("detectType by extension and content", () => {
  assert.equal(detectType("weights.csv", null), "csv");
  assert.equal(detectType("run.gpx", null), "gpx");
  assert.equal(detectType("workout.tcx", null), "tcx");
  assert.equal(detectType("export.xml", "<HealthData locale=\"en_US\">"), "apple-health");
  assert.equal(detectType("labs.xml", "<labs/>"), "xml");
  assert.equal(detectType("notes.md", null), "markdown");
});

test("parseCsv handles quoted fields", () => {
  const { headers, rows } = parseCsv('date,note\n2024-01-01,"rest, easy day"');
  assert.deepEqual(headers, ["date", "note"]);
  assert.deepEqual(rows[0], ["2024-01-01", "rest, easy day"]);
});

test("summarize csv produces column stats and date range", () => {
  const csv = "date,weight_kg\n2024-01-01,82.5\n2024-02-01,81.9\n2024-03-01,80.7";
  const s = summarize("csv", csv);
  assert.equal(s.rowCount, 3);
  const weight = s.columns.find((c) => c.name === "weight_kg");
  assert.equal(weight.type, "numeric");
  assert.equal(weight.min, 80.7);
  assert.equal(weight.max, 82.5);
  assert.deepEqual(s.dateRange, { first: "2024-01-01", last: "2024-03-01" });
});

test("summarize json array reports record keys", () => {
  const s = summarize("json", JSON.stringify([{ date: "2024-01-01", hr: 60 }]));
  assert.equal(s.kind, "json-array");
  assert.equal(s.recordCount, 1);
  assert.deepEqual(s.recordKeys, ["date", "hr"]);
});

test("summarize gpx counts points and omits coordinates", () => {
  const gpx = `<gpx><trk><trkseg>
    <trkpt lat="37.1" lon="-122.2"><ele>10</ele><time>2024-05-01T10:00:00Z</time></trkpt>
    <trkpt lat="37.2" lon="-122.3"><ele>15</ele><time>2024-05-01T10:01:00Z</time></trkpt>
  </trkseg></trk></gpx>`;
  const s = summarize("gpx", gpx);
  assert.equal(s.trackPoints, 2);
  assert.equal(s.elevation.max, 15);
  assert.ok(!JSON.stringify(s).includes("37.1"));
});

test("summarize apple health export counts record types", () => {
  const xml = `<HealthData>
    <Record type="HKQuantityTypeIdentifierHeartRate" value="61"/>
    <Record type="HKQuantityTypeIdentifierHeartRate" value="70"/>
    <Record type="HKQuantityTypeIdentifierBodyMass" value="81"/>
    <Workout workoutActivityType="HKWorkoutActivityTypeRunning"/>
  </HealthData>`;
  const s = summarize("apple-health", xml);
  assert.equal(s.recordCount, 3);
  assert.equal(s.recordTypes.HKQuantityTypeIdentifierHeartRate, 2);
  assert.equal(s.workoutCount, 1);
});
