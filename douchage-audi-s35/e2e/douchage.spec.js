const { test, expect } = require('@playwright/test');
const fs = require('node:fs');

test('administration, scanning, duplicate warning, history and filtered export', async ({ page }, testInfo) => {
    const champ = String(Date.now()).slice(-9) + 'R02';
    const pn = 'P' + champ;
    const operator = 'E2E-validation-' + champ;
    fs.writeFileSync(testInfo.outputPath('seed.json'), JSON.stringify({ pn, operator }));
    await page.goto('/references');
    await page.locator('#pn').fill(pn);
    await page.locator('#quantity').fill('2');
    await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await expect(page.locator('tbody')).toContainText(pn);

    await page.goto('/');
    await page.locator('#operator').fill(operator);
    await page.locator('#reference-scan').fill(pn);
    await page.locator('#reference-scan').press('Enter');
    await expect(page.locator('#piece')).toBeEnabled();
    await expect(page.locator('#piece')).toBeFocused();
    await expect(page.locator('#counter')).toHaveText('0 / 2');

    const raw = champ + '01S040910210726';
    await page.locator('#piece').fill(raw);
    await page.locator('#piece').press('Enter');
    await expect(page.locator('#result')).toHaveClass('ok');
    await expect(page.locator('#counter')).toHaveText('1 / 2');
    await expect(page.locator('#piece')).toBeFocused();
    await page.locator('#piece').fill(raw);
    await page.locator('#piece').press('Enter');
    await expect(page.locator('#result')).toHaveClass('duplicate');
    await expect(page.locator('#counter')).toHaveText('1 / 2');
    await page.locator('#piece').fill('WRONG-' + champ);
    await page.locator('#piece').press('Enter');
    await expect(page.locator('#result')).toHaveClass('nok');
    await expect(page.locator('#counter')).toHaveText('1 / 2');

    await page.reload();
    await page.locator('#operator').fill(operator);
    await page.locator('#reference').selectOption({ label: pn });
    await page.locator('#start').click();
    await expect(page.locator('#counter')).toHaveText('1 / 2');
    await page.locator('#piece').fill(champ + '02S040910210726');
    await page.locator('#piece').press('Enter');
    await expect(page.locator('#counter')).toHaveText('2 / 2');
    await expect(page.locator('#piece')).toBeDisabled();
    await page.locator('#start').click();
    await expect(page.locator('#counter')).toHaveText('0 / 2');

    await page.goto('/historique');
    await page.locator('#reference').selectOption({ label: pn });
    await page.locator('#resultat').selectOption('OK');
    await page.getByRole('button', { name: 'Filtrer', exact: true }).click();
    await expect(page.locator('tbody tr')).toHaveCount(2);
    await expect(page.locator('tbody')).toContainText('21/07/2026');
    await expect(page.locator('tbody')).not.toContainText('WRONG-');
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Exporter Excel (filtres actifs)', exact: true }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('historique-douchage.xlsx');
    await download.saveAs(testInfo.outputPath('historique.xlsx'));
    expect(fs.readFileSync(testInfo.outputPath('historique.xlsx')).subarray(0, 2).toString()).toBe('PK');

    await page.goto('/references');
    await page.getByRole('row').filter({ has: page.getByRole('cell', { name: pn, exact: true }) })
        .getByRole('button', { name: 'Supprimer', exact: true }).click();
    await expect(page.locator('tbody')).not.toContainText(pn);
    await page.goto('/historique');
    await page.locator('#reference').selectOption({ label: pn + ' (archivee)' });
    await page.getByRole('button', { name: 'Filtrer', exact: true }).click();
    await expect(page.locator('tbody tr')).toHaveCount(3);
});
