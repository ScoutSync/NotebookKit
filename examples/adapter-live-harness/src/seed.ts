import { buildHarnessScenarioMatrix } from "@notebook/examples-shared";

function main() {
  const scenarios = buildHarnessScenarioMatrix();
  scenarios.forEach((scenario) => {
    console.log(`${scenario.id}: ${scenario.prompt}`);
  });
}

main();
