function label(value) {
  return String(value ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function caseLabel(testCase) {
  return `${testCase.id} [${testCase.priority}] ${label(testCase.title)}`;
}

function caseChildren(testCase) {
  return testCase.steps.flatMap(step => [
    { label: `${step.number}. ${label(step.text)}`, children: step.expected.map(item => ({ label: label(item), children: [] })) },
  ]);
}

function categoryChildren(category) {
  return [
    ...category.subcategories.map(subcategory => ({
      label: label(subcategory.name),
      children: subcategory.cases.map(testCase => ({ label: caseLabel(testCase), children: caseChildren(testCase) })),
    })),
    ...category.cases.map(testCase => ({ label: caseLabel(testCase), children: caseChildren(testCase) })),
  ];
}

function renderNode(node, depth) {
  const prefix = depth <= 1 ? (depth === 0 ? '' : '- ') : `${' '.repeat((depth - 1) * 2)}- `;
  return [
    `${prefix}${node.label}`,
    ...node.children.flatMap(child => renderNode(child, depth + 1)),
  ];
}

export function planToXmindmark(plan) {
  const root = {
    label: 'Plan',
    children: plan.categories.map(category => ({
      label: label(category.name),
      children: categoryChildren(category),
    })),
  };
  return renderNode(root, 0).join('\n');
}
