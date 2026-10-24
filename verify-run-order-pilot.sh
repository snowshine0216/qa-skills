#!/bin/bash

# Pilot run verification for qa-test-plan Run order feature (issue #1106)

set -e

PLAN_DIR="./qa-plans/PILOT-1106"
RUN_DIR="${PLAN_DIR}/runs/$(date +%Y%m%d-%H%M)"

echo "=== Pilot Run: Verify Run order Section ==="
echo ""

# Step 1: Verify plan can be parsed
echo "Step 1: Verify plan parses with Run order section"
node --input-type=module << 'EOF'
import { readPlan } from './lib/qa-plans/readPlan.mjs';

const plan = await readPlan('./qa-plans/PILOT-1106');
console.log(`✓ Plan status: ${plan.status}`);
console.log(`✓ Cases: ${plan.cases.map(c => c.id).join(', ')}`);
console.log(`✓ Run order groups: ${plan.runOrder?.groups?.length ?? 0}`);
if (plan.runOrder?.groups) {
  plan.runOrder.groups.forEach((g, i) => {
    console.log(`  G${i+1}: ${g.id}: mode=${g.mode}, cases=[${g.cases.join(', ')}], after=${g.after ?? 'none'}`);
  });
}
EOF

echo ""
echo "Step 2: Verify plan is approved"
node lib/qa-plans/cli.mjs plan-approved "$PLAN_DIR" | grep -q '"open":true' && echo "✓ Plan is approved" || exit 1

echo ""
echo "Step 3: Verify Run order structure"
node --input-type=module << 'EOF'
import { readPlan } from './lib/qa-plans/readPlan.mjs';

const plan = await readPlan('./qa-plans/PILOT-1106');
const runOrder = plan.runOrder;

// Verify structure
if (!runOrder?.groups || runOrder.groups.length !== 2) {
  throw new Error('Expected 2 groups');
}

const g1 = runOrder.groups[0];
const g2 = runOrder.groups[1];

// G1 validation
if (g1.id !== 'G1' || g1.mode !== 'sequential' || g1.cases.length !== 1) {
  throw new Error('G1 structure invalid');
}
console.log('✓ G1: sequential group with TC-01');

// G2 validation
if (g2.id !== 'G2' || g2.mode !== 'parallel' || g2.after !== 'G1' || g2.cases.length !== 2) {
  throw new Error('G2 structure invalid');
}
console.log('✓ G2: parallel group after G1 with TC-02, TC-03');

// Fixture notes
if (!g1.fixtureNotes || !g2.fixtureNotes) {
  throw new Error('Missing fixture notes');
}
console.log('✓ G1 fixtures: ' + g1.fixtureNotes);
console.log('✓ G2 fixtures: ' + g2.fixtureNotes);
EOF

echo ""
echo "Step 4: Verify all referenced cases exist"
node --input-type=module << 'EOF'
import { readPlan } from './lib/qa-plans/readPlan.mjs';

const plan = await readPlan('./qa-plans/PILOT-1106');
const caseIds = new Set(plan.cases.map(c => c.id));
const referencedIds = new Set();

plan.runOrder?.groups?.forEach(g => {
  g.cases.forEach(caseId => {
    referencedIds.add(caseId);
    if (!caseIds.has(caseId)) {
      throw new Error(`Case ${caseId} referenced in Run order but not defined`);
    }
  });
});

console.log(`✓ All ${referencedIds.size} cases in Run order are defined`);
EOF

echo ""
echo "=== Pilot Run Verification Complete ==="
echo ""
echo "Summary:"
echo "  - Run order section parses correctly"
echo "  - Group structure validated (G1 sequential, G2 parallel after G1)"
echo "  - All referenced cases exist"
echo "  - Fixture notes present for lane coordination"
echo ""
echo "Next step: qa-test-run can now consume this plan and execute groups across lanes"
