export type SeedAccount = { role: string; username: string; password: string; desc: string };

const payload = document.getElementById('seed-accounts')?.textContent;
export const seedAccounts: SeedAccount[] = payload ? JSON.parse(payload) : [];
