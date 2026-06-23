const fs = require('fs');
const path = require('path');

const srcDir = path.join(__dirname, '..', 'src', 'pages');

function processDir(dir) {
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const fullPath = path.join(dir, file);
    if (fs.statSync(fullPath).isDirectory()) {
      processDir(fullPath);
    } else if (fullPath.endsWith('.jsx') || fullPath.endsWith('.js')) {
      let content = fs.readFileSync(fullPath, 'utf8');
      let changed = false;

      // Replace fetch(url) with fetch(url, { credentials: 'include' })
      // Replace fetch(url, { ... }) with fetch(url, { credentials: 'include', ... })
      
      const regex1 = /fetch\(([^,]+)\)/g;
      if (regex1.test(content)) {
         content = content.replace(regex1, "fetch($1, { credentials: 'include' })");
         changed = true;
      }

      const regex2 = /fetch\(([^,]+),\s*\{/g;
      if (regex2.test(content)) {
         content = content.replace(regex2, "fetch($1, {\n      credentials: 'include',");
         changed = true;
      }

      if (changed) {
        fs.writeFileSync(fullPath, content);
        console.log("Updated", fullPath);
      }
    }
  }
}

processDir(srcDir);
