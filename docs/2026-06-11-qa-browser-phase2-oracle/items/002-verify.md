Verdict: PASS

Subagent: sonnet
Source: /verify (node -e exercise of pure exports + mkdtemp I/O)
Entry point exercised:
  - node --input-type=module -e "import { mintInvId, buildInvariantsJson, emitInvariantsJson } from '.../xfInvariants.mjs'; ..."
  - node --input-type=module -e "import { deriveOperationClass, bindInvariants, evaluateRuntimeGate } from '.../invariantOracle.mjs'; ..."
  - node --input-type=module -e "import { renderInvariantAssertionsBlock } from '.../executorProbes.mjs'; ..."
  - node --input-type=module -e "import { validateProductDefect } from '.../productDefect.mjs'; ..."

Observed behavior:
  - AC1 inv_id stability + APPLIED-only — mintInvId('xf_x',0) = '383c3b98c8865a3d616cf780f285cdbdcb9e5a4e' (40 chars), stable (id1===id2): true. buildInvariantsJson with APPLIED xf_a + SKIPPED xf_b → invariants.length=2, both pattern_id='xf_a' with operation_class:['copy'], each inv_id 40-char sha1.
  - AC2 emitInvariantsJson — mkdtemp dir; await emitInvariantsJson writes invariants.json; readFileSync+JSON.parse succeeds; schema_version=1, invariants.length=1, operation_class[0]='copy'.
  - AC3 deriveOperationClass/bindInvariants/evaluateRuntimeGate — deriveOperationClass('Copy To')==='copy' ✓, 'Duplicate'==='duplicate' ✓. bindInvariants returns 1 record with runtime_predicate='co_copied'. evaluateRuntimeGate('co_copied',{co_copied:false,group_vs_lone:'lone'})===false ✓, evaluateRuntimeGate('co_copied',{co_copied:true})===true ✓, unknown predicate===false ✓.
  - AC4 renderInvariantAssertionsBlock — non-empty block contains inv_id '06d1af84...', 'co_copied', 'product-defect'; empty list → ''.
  - AC5 validateProductDefect — valid defect (inv_id+generation:2+confidence:0.9) passes and round-trips; generation:'two' throws "generation must be an integer"; confidence:2 throws "confidence must be a number in [0,1]".

Failures: none
