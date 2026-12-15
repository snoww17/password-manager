import { setupDemoLogin } from './credentials.js?v=a1b6f695';

// Этот модуль запускается до первого кадра. Для личного хранилища
// сервер отдаёт свой config.js без учебных данных.
export const demoMode = true;
setupDemoLogin();
document.getElementById('demo-notice').hidden = false;
document.getElementById('demo-credentials').hidden = false;
document.getElementById('auth-description').hidden = true;
document.getElementById('auth-toggle').hidden = true;
