import { spawn } from "child_process";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const pythonPath = "D:/PROJECT KULIAH/IDS_Pemkab_Meranti/.venv/Scripts/python.exe";

const args = [
  "nids_export.py",
  "--help"
];

console.log("Spawning", pythonPath, args);

try {
  const pythonProcess = spawn(pythonPath, args, {
    cwd: path.resolve(__dirname, ".."), 
    env: { ...process.env, PYTHONIOENCODING: "utf8" }
  });

  pythonProcess.stdout.on("data", (data) => {
    console.log(`STDOUT: ${data.toString()}`);
  });

  pythonProcess.stderr.on("data", (data) => {
    console.error(`STDERR: ${data.toString()}`);
  });

  pythonProcess.on("error", (err) => {
    console.error(`SPAWN ERROR EVENT:`, err);
  });

  pythonProcess.on("close", (code) => {
    console.log(`Child process exited with code ${code}`);
  });
} catch (e) {
  console.error("SYNC THROW:", e);
}
