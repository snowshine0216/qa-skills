import { it, expect } from 'vitest'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { generateReleaseReport } from '../../lib/report-generation/generate_release_report.mjs';

it('generateReleaseReport builds aggregate risk ranking and feature packet links from feature summaries', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-release-report-'));
  try {
    await mkdir(join(runDir, 'context'), { recursive: true });
    await writeFile(
      join(runDir, 'context', 'release_summary_inputs.json'),
      JSON.stringify({
        release_version: '26.04',
        features: [
          {
            feature_key: 'BCIN-7289',
            feature_title: 'Embed Library Report Editor',
            risk_level: 'HIGH',
            total_defects: 26,
            open_defects: 13,
            open_high_defects: 5,
            top_risk_areas: ['Save / Save-As Flows', 'Prompt Handling'],
            blocking_defects: ['BCIN-7669'],
            release_packet_dir: 'runs/release_26.04/features/BCIN-7289',
          },
          {
            feature_key: 'BCIN-976',
            feature_title: 'Library report foundation',
            risk_level: 'MEDIUM',
            total_defects: 8,
            open_defects: 3,
            open_high_defects: 0,
            top_risk_areas: ['Formatting'],
            blocking_defects: [],
            release_packet_dir: 'runs/release_26.04/features/BCIN-976',
          },
        ],
      }),
      'utf8',
    );

    const outPath = generateReleaseReport(runDir, 'release_26.04');
    const report = await readFile(outPath, 'utf8');

    expect(report).toMatch(/Release Defect Analysis Report/);
    expect(report).toMatch(/BCIN-7289/);
    expect(report).toMatch(/BCIN-976/);
    expect(report).toMatch(/Blocking Features/);
    expect(report).toMatch(/Save \/ Save-As Flows/);
    expect(report).toMatch(/runs\/release_26.04\/features\/BCIN-7289/);
  } finally {
    await rm(runDir, { recursive: true, force: true });
  }
});

async function setupReleaseRunWithFeatureContent() {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-release-report-content-'));
  await mkdir(join(runDir, 'context', 'feature_summaries'), { recursive: true });
  await writeFile(
    join(runDir, 'context', 'release_summary_inputs.json'),
    JSON.stringify({
      release_version: '26.04',
      features: [
        {
          feature_key: 'BCIN-976',
          feature_title: 'Ability to export reports from edit mode',
          risk_level: 'HIGH',
          total_defects: 5,
          open_defects: 2,
          open_high_defects: 1,
          top_risk_areas: ['Export'],
          blocking_defects: [
            {
              key: 'BCIN-7751',
              summary: 'Export fails for limited privilege users',
              priority: 'High',
              status: 'Open',
            },
          ],
          open_defect_details: [
            {
              key: 'BCIN-7751',
              summary: 'Export fails for limited privilege users',
              priority: 'High',
              status: 'Open',
            },
            {
              key: 'BCIN-7760',
              summary: 'Cancel export spinner keeps loading on workstation',
              priority: 'Medium',
              status: 'In Progress',
            },
          ],
          release_packet_dir: 'runs/release_26.04/features/BCIN-976',
        },
        {
          feature_key: 'BCIN-7289',
          feature_title: 'Embed Library Report Editor',
          risk_level: 'MEDIUM',
          total_defects: 4,
          open_defects: 1,
          open_high_defects: 0,
          top_risk_areas: ['Save / Save-As Flows'],
          blocking_defects: [],
          open_defect_details: [
            {
              key: 'BCIN-7669',
              summary: 'Save fails on translated prompts',
              priority: 'Medium',
              status: 'Open',
            },
          ],
          release_packet_dir: 'runs/release_26.04/features/BCIN-7289',
        },
      ],
    }),
    'utf8',
  );
  await writeFile(
    join(runDir, 'context', 'feature_summaries', 'BCIN-976.json'),
    JSON.stringify({ feature_title: 'Ability to export reports from edit mode' }),
    'utf8',
  );
  await writeFile(
    join(runDir, 'context', 'feature_summaries', 'BCIN-7289.json'),
    JSON.stringify({ feature_title: 'Embed Library Report Editor' }),
    'utf8',
  );
  return runDir;
}

it('section 3 table contains feature_title text when title is available', async () => {
  const runDir = await setupReleaseRunWithFeatureContent();
  try {
    const outPath = generateReleaseReport(runDir, 'release_26.04');
    const report = await readFile(outPath, 'utf8');

    const section3Match = report.match(/## 3\. Defect Breakdown by Status([\s\S]*?)(?=\n---\n\n## 4\.)/);
    expect(section3Match).toBeTruthy();
    expect(section3Match[1]).toMatch(/Ability to export reports from edit mode/);
  } finally {
    await rm(runDir, { recursive: true, force: true });
  }
});

it('blocking defect summary text appears in section 5', async () => {
  const runDir = await setupReleaseRunWithFeatureContent();
  try {
    const outPath = generateReleaseReport(runDir, 'release_26.04');
    const report = await readFile(outPath, 'utf8');

    const section5Match = report.match(/## 5\. Defect Analysis by Priority([\s\S]*?)(?=\n---\n\n## 6\.)/);
    expect(section5Match).toBeTruthy();
    expect(section5Match[1]).toMatch(/Export fails for limited privilege users/);
  } finally {
    await rm(runDir, { recursive: true, force: true });
  }
});

it('section 12 contains actual defect data instead of only packet directory paths', async () => {
  const runDir = await setupReleaseRunWithFeatureContent();
  try {
    const outPath = generateReleaseReport(runDir, 'release_26.04');
    const report = await readFile(outPath, 'utf8');

    const section12Match = report.match(/## 12\. Appendix: Defect Reference List([\s\S]*)$/);
    expect(section12Match).toBeTruthy();
    expect(section12Match[1]).toMatch(/BCIN-7751/);
    expect(section12Match[1]).toMatch(/Export fails for limited privilege users/);
    expect(section12Match[1]).not.toMatch(/^- .*runs\/release_26\.04\/features\//m);
  } finally {
    await rm(runDir, { recursive: true, force: true });
  }
});
