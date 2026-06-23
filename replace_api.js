import fs from 'fs';

const files = [
  "e:/LastP/src/components/layout/Sidebar.jsx",
  "e:/LastP/src/components/modals/PcapAnalysisModal.jsx",
  "e:/LastP/src/contexts/AuthContext.jsx",
  "e:/LastP/src/contexts/SocketContext.jsx",
  "e:/LastP/src/pages/AlertsPage.jsx",
  "e:/LastP/src/pages/DashboardPage.jsx",
  "e:/LastP/src/pages/IncidentLogPage.jsx",
  "e:/LastP/src/pages/LiveMonitorPage.jsx",
  "e:/LastP/src/pages/ReportsPage.jsx",
  "e:/LastP/src/pages/SettingsPage.jsx",
  "e:/LastP/src/pages/ThreatMapPage.jsx"
];

files.forEach(file => {
  let content = fs.readFileSync(file, 'utf8');
  if (content.includes('http://localhost:3001')) {
    
    let relPath = '../config/api';
    if (file.includes('components/layout') || file.includes('components/modals')) {
      relPath = '../../config/api';
    }

    // Add import if not exists
    if (!content.includes('API_BASE')) {
      content = `import { API_BASE } from '${relPath}';\n` + content;
    }

    content = content.replace(/'http:\/\/localhost:3001([^']*)'/g, '`${API_BASE}$1`');
    content = content.replace(/"http:\/\/localhost:3001([^"]*)"/g, '`${API_BASE}$1`');

    fs.writeFileSync(file, content, 'utf8');
    console.log('Updated', file);
  }
});
