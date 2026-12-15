// The two browser demos share a public sample account.
export const DEMO_PASSWORD = 'demo12345';

export function setupDemoLogin() {
  document.getElementById('demo-login-password').textContent = DEMO_PASSWORD;
  for (const id of ['auth-password', 'confirm-password']) {
    document.getElementById(id).minLength = DEMO_PASSWORD.length;
  }
}
