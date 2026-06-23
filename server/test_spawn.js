import { spawn } from "child_process";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log("Testing spawn...");

const args = [
  "nids_export.py",
  "--help"
];

const pythonProcess = spawn("python", args, {
  cwd: path.resolve(__dirname, ".."), // E:\LastP
  shell: true
});

pythonProcess.stdout.on("data", (data) => {
  console.log(`STDOUT: ${data}`);
});

pythonProcess.stderr.on("data", (data) => {
  console.error(`STDERR: ${data}`);
});

pythonProcess.on("error", (err) => {
  console.error(`SPAWN ERROR:`, err);
});

pythonProcess.on("close", (code) => {
  console.log(`Child process exited with code ${code}`);
});
