// Deploys the Serverless stack, runs the initial charger sync, uploads web/ to S3,
// and prints the ready-to-open page URL with the current API address.
import { execSync } from "node:child_process";

const BUCKET = "ev-chargers-web-local";

const run = (command) => {
  console.log(`\n> ${command}`);
  execSync(command, { stdio: "inherit" });
};

run("serverless deploy --stage local");
run("serverless invoke --stage local --function syncChargers");
run("node scripts/upload-web.js");

const info = execSync("serverless info --stage local", { encoding: "utf8" });
const match = info.match(/https:\/\/([a-f0-9]+)\.execute-api\.localhost\.localstack\.cloud:4566/);

if (match) {
  const apiUrl = `http://${match[1]}.execute-api.localhost:4566`;
  console.log("\nAplikacija je spremna! Otvorite u browseru (Chrome ili Firefox):");
  console.log(`http://${BUCKET}.s3-website.localhost:4566/index.html?api=${apiUrl}\n`);
} else {
  console.log("\nAPI URL nije pronađen automatski — pokrenite ./bin/npm run url");
}
