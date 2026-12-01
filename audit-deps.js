const { exec } = require('child_process');

/* Entry example:[
  'GHSA-mh99-v99m-4gvg',
  'Only legacy brace-expansion v1/v2 instances used by build tooling remain; v5 is pinned to the patched release.'
] */
const ignoredAdvisories = new Map([
  [
    'GHSA-ghv9-86vm-4v8m',
    'cross-spawn is used only by build tooling and the issue is Windows-specific; patched 7.1.x is still under the 7-day npm age gate.'
  ]
]);

const formatAdvisory = advisory => {
  const details = Object.entries(advisory.children).map(([name, value]) => {
    const formattedValue = Array.isArray(value) ? value.join(', ') : value;

    return `  ${name}: ${formattedValue}`;
  });

  return [advisory.value, ...details].join('\n');
};

exec('yarn npm audit --recursive --severity high --json', (error, stdout, stderr) => {
  const advisories = stdout
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line));

  const vulnerabilities = advisories.filter(advisory => {
    const advisoryId = advisory.children.URL.split('/').pop();
    const ignoreReason = ignoredAdvisories.get(advisoryId);

    if (!ignoreReason) {
      return true;
    }

    console.warn(`Ignoring ${advisoryId}: ${ignoreReason}`);
    return false;
  });

  if (vulnerabilities.length > 0) {
    console.error(vulnerabilities.map(formatAdvisory).join('\n\n'));
    throw new Error(`Audit failed with ${vulnerabilities.length} vulnerabilities`);
  }

  if (error && !stdout.trim()) {
    console.error(stderr);
    throw error;
  }
});
