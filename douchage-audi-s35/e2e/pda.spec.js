const { test, expect } = require('@playwright/test');

test('PDA route shows only Douchage and History', async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: process.env.NATIVE_APP_URL || 'http://192.168.1.122:3001',
  });
  await context.addInitScript(() => {
    if (!['http:', 'https:'].includes(location.protocol)) return;
    const token = 'E2E-PDA-NOT-A-REAL-TOKEN';
    localStorage.setItem('fw_token', token);
    localStorage.setItem('fw_user', JSON.stringify({
      token,
      matricule: 'MC330L',
      fullName: 'PDA Zebra',
      role: 'admin',
    }));
  });

  await context.route('**/api/**', async route => {
    const pathname = new URL(route.request().url()).pathname;
    if (!pathname.startsWith('/api/')) {
      await route.continue();
      return;
    }
    let data;
    if (pathname === '/api/douchage/references') {
      data = [{ id: 1, pnGalia: 'P112584523R02', champTravail: '112584523R02', quantite: 22, active: true }];
    } else if (pathname === '/api/douchage/historique') {
      data = {
        scans: [{
          id: 7,
          lotId: 12,
          pnGalia: 'P112584523R02',
          scanBrut: '112584523R0201S040910210726',
          champTravail: '112584523R02',
          resultat: 'OK',
          dateScan: '2026-11-30T08:00:00',
          datePiece: '2026-07-21',
          operateur: 'MC330L',
          numeroContenant: 'S260144248',
        }],
        total: 1,
        page: 1,
        totalPages: 1,
      };
    } else if (pathname === '/api/auth/my-permissions') {
      data = { douchage: 'admin' };
    } else if (pathname === '/api/notifications/unread-count') {
      data = { count: 0 };
    } else {
      data = {};
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data }),
    });
  });

  const page = await context.newPage();
  await page.goto('/controle-douchage/pda');
  await page.waitForTimeout(800);

  await expect(page.getByText('Zebra MC330L', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'DOUCHAGE', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'HISTORIQUE', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reporting', exact: true })).not.toBeVisible();
  await expect(page.getByRole('button', { name: 'Printer management', exact: true })).not.toBeVisible();
  await expect(page.getByRole('button', { name: 'Références / Import', exact: true })).not.toBeVisible();

  await expect(page.locator('#pda-pn')).not.toBeVisible();
  await expect(page.getByText('Repérez ces zones sur votre étiquette.', { exact: false })).not.toBeVisible();
  const prepareLot = page.getByRole('button', { name: 'Préparer un lot', exact: true });
  await expect(prepareLot).toBeVisible();
  await prepareLot.click();
  await expect(page.locator('#pda-pn')).toBeVisible();
  await expect(page.locator('#pda-pn')).toBeFocused();
  const setupClose = page.getByRole('button', { name: 'Fermer la préparation', exact: true });
  await expect(setupClose).toBeVisible();
  await setupClose.click();

  await page.getByRole('button', { name: 'HISTORIQUE', exact: true }).click();
  await expect(page.getByText('1 résultat(s)', { exact: true })).toBeVisible();
  await expect(page.getByText('P112584523R02', { exact: true })).toBeVisible();
  await expect(page.getByText('S260144248', { exact: true })).toBeVisible();

  await context.close();
});
