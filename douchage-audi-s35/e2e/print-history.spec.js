const { test, expect } = require('@playwright/test');

test.use({
    baseURL: process.env.PRINT_HISTORY_APP_URL || 'http://127.0.0.1:4179',
    launchOptions: process.env.PLAYWRIGHT_EXECUTABLE_PATH
        ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {},
});

const original = {
    id: 1, lotId: 228, pnGalia: 'P112584333Q01', numeroContenant: 'S260151625',
    quantite: 22, lotOperator: '4944', projet: 'AUDI', ligne: 'S35', version: 'V1',
    validationAt: '2026-12-01T17:30:00', printerId: 2, printerName: 'Zebra atelier',
    ipAddress: '192.0.2.10', port: 9100, requestedBy: '4944',
    requestedAt: '2026-12-01T17:31:00', finishedAt: '2026-12-01T17:31:01',
    status: 'ENVOYE', errorMessage: null,
};

async function setup(page, { role = 'admin', permission = 'write', failPrint = false, failLoad = false, excelLot = false, printEntries = [original], lots, initialView = 'prints' } = {}) {
    page.on('pageerror', error => { throw error; });
    await page.addInitScript(({ role, permission }) => {
        localStorage.setItem('fw_token', 'synthetic-ui-test-token');
        localStorage.setItem('fw_user', JSON.stringify({ matricule: 'admin-test', role, fullName: 'Compte de test' }));
        localStorage.setItem('fw_permissions', JSON.stringify({ douchage: permission }));
    }, { role, permission });
    const state = { entries: printEntries.map(entry => ({ ...entry })), searches: [], sends: 0,
        lots: lots?.map(lot => ({ ...lot })), updates: [], archives: [] };
    await page.route('**/api/**', async route => {
        const request = route.request();
        const url = new URL(request.url());
        const path = url.pathname;
        const reply = data => route.fulfill({ json: { success: true, data } });
        if (path === '/api/douchage/references') return reply([
            { id: 1, pnGalia: original.pnGalia, champTravail: '112584333Q01', quantite: 22, active: true },
        ]);
        if (path === '/api/douchage/historique/lots/projects') return reply(['AUDI', 'SK316_7']);
        if (path === '/api/douchage/historique') return reply({ scans: [], total: 0, page: 1, totalPages: 1 });
        if (path === '/api/auth/my-permissions') return reply({ douchage: permission });
        if (path.startsWith('/api/notifications')) return reply({ count: 0, unreadCount: 0, notifications: [] });
        if (path === '/api/douchage/printers') return reply([{
            id: 2, code: 'ZEBRA_ZD421', name: 'Zebra atelier', model: 'ZEBRA_ZD421',
            ipAddress: '192.0.2.10', port: 9100, enabled: true, defaultPrinter: true,
        }]);
        if (path === '/api/douchage/impressions') {
            state.searches.push(Object.fromEntries(url.searchParams));
            if (failLoad) return route.fulfill({ status: 503, json: { success: false, error: 'Historique indisponible' } });
            const search = url.searchParams.get('search');
            const entries = search === 'introuvable' ? [] : state.entries;
            return reply({ entries, total: entries.length, page: 1, totalPages: 1 });
        }
        if (path === '/api/douchage/historique/lots') {
            const filteredLots = (state.lots || [{
                id: 228, pnGalia: original.pnGalia, numeroContenant: original.numeroContenant,
                quantite: 22, avancement: 22, operateur: excelLot ? 'IMPORT_EXCEL_DATE_PIECE' : '4944', projet: excelLot ? null : 'AUDI', ligne: 'S35',
                version: 'V1', createdAt: '2026-11-30T10:00:00', lastScanAt: original.validationAt,
                complete: true, status: 'TERMINE',
            }]).filter(lot => {
                const status = url.searchParams.get('status');
                const result = url.searchParams.get('resultat');
                const project = url.searchParams.get('project');
                const referenceId = url.searchParams.get('referenceId');
                if (project && String(lot.projet || '').toUpperCase() !== project.toUpperCase()) return false;
                if (referenceId && String(lot.referenceId) !== referenceId) return false;
                if (status === 'VIDE') return lot.status !== 'TERMINE' && (lot.okCount || 0) === 0
                    && (lot.nokCount || 0) === 0 && (lot.melangeCount || 0) === 0;
                if (status === 'TERMINE') return lot.status === 'TERMINE' || lot.complete;
                if (status === 'INCOMPLET') return lot.status === 'INCOMPLET';
                if (result === 'OK') return (lot.okCount || 0) > 0;
                return true;
            });
            return reply({ lots: filteredLots, total: filteredLots.length, page: 1, totalPages: 1 });
        }
        if (/^\/api\/douchage\/lots\/\d+\/empty$/.test(path) && request.method() === 'PUT') {
            const id = Number(path.split('/')[4]);
            const body = request.postDataJSON();
            state.updates.push(body);
            Object.assign(state.lots.find(lot => lot.id === id), body, { status: 'INCOMPLET' });
            return reply({});
        }
        if (/^\/api\/douchage\/lots\/\d+\/archive$/.test(path) && request.method() === 'POST') {
            const id = Number(path.split('/')[4]);
            state.archives.push(id);
            state.lots = state.lots.filter(lot => lot.id !== id);
            return reply(null);
        }
        if (path === '/api/douchage/impressions/derniers') {
            const ids = url.searchParams.get('lotIds').split(',').map(Number);
            return reply(ids.flatMap(id => state.entries.find(entry => entry.lotId === id) || []));
        }
        if (path === '/api/douchage/lots/228/validation') return reply({
            lot: { id: 228, pnGalia: original.pnGalia, numeroContenant: original.numeroContenant,
                quantite: 22, avancement: 22, operateur: 'admin-test', projet: 'AUDI', ligne: 'S35', version: 'V1' },
            dateValidation: original.validationAt,
        });
        if (path === '/api/douchage/lots/228/print' && request.method() === 'POST') {
            state.sends++;
            state.entries.unshift({ ...original, id: state.sends + 1, requestedBy: 'admin-test',
                ...(excelLot ? { lotOperator: 'IMPORT_EXCEL_DATE_PIECE', projet: null } : {}),
                status: failPrint ? 'ECHEC' : 'ENVOYE' });
            if (failPrint) return route.fulfill({ status: 400, json: {
                success: false, error: "Imprimante inaccessible. Vérifiez la file avant de relancer.",
            } });
            expect(url.searchParams.get('printerId')).toBe('2');
            return reply({ success: true, message: 'Étiquette envoyée au réseau.', lotId: 228 });
        }
        throw new Error(`Unexpected API request: ${request.method()} ${path}`);
    });
    await page.goto('/controle-douchage');
    if (permission !== 'read') {
        const preparation = page.getByRole('dialog', { name: 'Préparer le lot de douchage', exact: true });
        await preparation.getByRole('button', { name: 'Annuler', exact: true }).click();
    }
    await page.getByRole('button', { name: 'Printer management', exact: true }).click();
    await page.getByRole('button', { name: 'Historique des impressions', exact: true }).click();
    if (initialView === 'prints') {
        await page.locator('.douchage-print-history').getByRole('button', { name: 'Impressions réseau', exact: true }).click();
    }
    return state;
}

const emptyLot = {
    id: 700, referenceId: 1, pnGalia: 'P112584333Q01', numeroContenant: 'S1', quantite: 22,
    okCount: 0, nokCount: 0, melangeCount: 0, avancement: 0, operateur: 'operator',
    projet: 'AUDI', ligne: 'S35', version: 'V1', status: 'EN_COURS', complete: false,
};

test('superadmin edits and archives an empty lot and refreshes the history', async ({ page }) => {
    const state = await setup(page, { lots: [emptyLot], role: 'superadmin', initialView: 'lots' });
    await page.getByRole('button', { name: 'Historique', exact: true }).click();
    await page.getByRole('button', { name: 'Par lot P / Q / S/M', exact: true }).click();
    await page.getByRole('button', { name: 'Modifier', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Modifier le lot vide #700' });
    await dialog.getByLabel('Contenant S/M').fill('S2');
    await dialog.getByLabel('Quantité').fill('30');
    await dialog.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await expect(dialog).not.toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: '#700' })).toContainText('S2');
    await expect(page.getByRole('row').filter({ hasText: '#700' })).toContainText('INCOMPLET');
    expect(state.updates[0]).toMatchObject({ numeroContenant: 'S2', quantite: 30,
        expected: { numeroContenant: 'S1', quantite: 22 } });
    page.once('dialog', confirmation => confirmation.accept());
    await page.getByRole('button', { name: 'Archiver', exact: true }).click();
    await expect(page.getByRole('row').filter({ hasText: '#700' })).toHaveCount(0);
    expect(state.archives).toEqual([700]);
});

test('offers a dedicated zero-scan lot filter for superadmin', async ({ page }) => {
    await setup(page, { role: 'superadmin', lots: [
        emptyLot,
        { ...emptyLot, id: 701, nokCount: 1, status: 'INCOMPLET' },
        { ...emptyLot, id: 702, status: 'TERMINE', okCount: 1, avancement: 1, complete: true },
    ], initialView: 'lots' });
    await page.getByRole('button', { name: 'Historique', exact: true }).click();
    await page.getByRole('button', { name: 'Par lot P / Q / S/M', exact: true }).click();
    await page.getByRole('button', { name: 'Lots à 0 scan', exact: true }).click();
    await expect(page.getByRole('row').filter({ hasText: '#700' })).toContainText('Modifier');
    await expect(page.getByRole('row').filter({ hasText: '#700' })).toContainText('Archiver');
    await expect(page.getByRole('row').filter({ hasText: '#701' })).toHaveCount(0);
    await expect(page.getByRole('row').filter({ hasText: '#702' })).toHaveCount(0);
});

test('makes lot KPI cards immediately filter the history', async ({ page }) => {
    await setup(page, { role: 'superadmin', lots: [
        { ...emptyLot, id: 700, okCount: 0, status: 'EN_COURS' },
        { ...emptyLot, id: 701, okCount: 12, status: 'INCOMPLET', complete: false },
        { ...emptyLot, id: 702, okCount: 25, status: 'TERMINE', complete: true },
    ], initialView: 'lots' });
    await page.getByRole('button', { name: 'Historique', exact: true }).click();
    await page.getByRole('button', { name: 'Par lot P / Q / S/M', exact: true }).click();

    await page.getByRole('button', { name: 'Afficher les lots complets', exact: true }).click();
    await expect(page.getByRole('row').filter({ hasText: '#702' })).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: '#700' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Afficher les lots incomplets', exact: true }).click();
    await expect(page.getByRole('row').filter({ hasText: '#701' })).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: '#702' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Afficher les lots avec pièces OK', exact: true }).click();
    await expect(page.getByRole('row').filter({ hasText: '#701' })).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: '#702' })).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: '#700' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Afficher tous les lots', exact: true }).click();
    await expect(page.getByRole('row').filter({ hasText: '#700' })).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: '#701' })).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: '#702' })).toBeVisible();
});

test('filters lot history immediately by project and reference', async ({ page }) => {
    await setup(page, { role: 'superadmin', lots: [
        { ...emptyLot, id: 700, referenceId: 1, projet: 'AUDI' },
        { ...emptyLot, id: 701, referenceId: 2, projet: 'SK316_7', pnGalia: 'P999999999999' },
    ], initialView: 'lots' });
    await page.getByRole('button', { name: 'Historique', exact: true }).click();
    await page.getByRole('button', { name: 'Par lot P / Q / S/M', exact: true }).click();

    await page.getByRole('combobox', { name: 'Projet', exact: true }).selectOption('AUDI');
    await expect(page.getByRole('row').filter({ hasText: '#700' })).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: '#701' })).toHaveCount(0);

    await page.getByRole('combobox', { name: 'Référence', exact: true }).selectOption('1');
    await expect(page.getByRole('row').filter({ hasText: '#700' })).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: '#701' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Réinitialiser', exact: true }).click();
    await expect(page.getByRole('row').filter({ hasText: '#700' })).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: '#701' })).toBeVisible();
});

test('shows project and reference filters in coiffe history too', async ({ page }) => {
    await setup(page, { role: 'superadmin', lots: [emptyLot], initialView: 'lots' });
    await page.getByRole('button', { name: 'Historique', exact: true }).click();
    await page.getByRole('button', { name: 'Par coiffe / pièce', exact: true }).click();
    await expect(page.getByRole('combobox', { name: 'Projet', exact: true })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Référence', exact: true })).toBeVisible();
});

test('operators and lots with NOK or MELANGE scans have no empty-lot actions', async ({ page }) => {
    await setup(page, { lots: [emptyLot], role: 'operator', initialView: 'lots' });
    await page.getByRole('button', { name: 'Historique', exact: true }).click();
    await page.getByRole('button', { name: 'Par lot P / Q / S/M', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Modifier', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Archiver', exact: true })).toHaveCount(0);
});

test('admin cannot manage lots containing NOK or MELANGE scans', async ({ page }) => {
    await setup(page, { lots: [{ ...emptyLot, nokCount: 1 }, { ...emptyLot, id: 701, melangeCount: 1 }],
        initialView: 'lots' });
    await page.getByRole('button', { name: 'Historique', exact: true }).click();
    await page.getByRole('button', { name: 'Par lot P / Q / S/M', exact: true }).click();
    await expect(page.getByRole('row').filter({ hasText: '#700' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Modifier', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Archiver', exact: true })).toHaveCount(0);
});

test('shows printer IP and the result of each network attempt without opening details', async ({ page }) => {
    await setup(page, { printEntries: [
        original,
        { ...original, id: 2, ipAddress: '192.0.2.11', status: 'ECHEC' },
        { ...original, id: 3, ipAddress: '192.0.2.12', status: 'EN_COURS' },
    ] });
    const panel = page.locator('.douchage-print-history');
    await expect(panel.getByRole('columnheader', { name: 'Imprimante / IP / Résultat' })).toBeVisible();
    const rows = panel.locator('tbody tr');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText('IP : 192.0.2.10:9100');
    await expect(rows.nth(0)).toContainText('Envoyé au réseau');
    await expect(rows.nth(1)).toContainText('IP : 192.0.2.11:9100');
    await expect(rows.nth(1)).toContainText("Échec d'envoi");
    await expect(rows.nth(2)).toContainText('IP : 192.0.2.12:9100');
    await expect(rows.nth(2)).toContainText('Envoi non confirmé');
    await expect(panel).toContainText('« Envoyé » ne confirme pas la sortie papier.');
});

test('finds print date and details, reprints on selected printer and reads the new attempt', async ({ page }, testInfo) => {
    const state = await setup(page);
    const panel = page.locator('.douchage-print-history');
    await expect(panel).toContainText('01/12/2026 17:31:00');
    await expect.poll(() => panel.locator('.table-wrapper').evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    await panel.getByRole('button', { name: 'Réimprimer', exact: true }).scrollIntoViewIfNeeded();
    await expect(panel.getByRole('button', { name: 'Réimprimer', exact: true })).toBeInViewport();
    await panel.getByLabel('Recherche', { exact: true }).fill('S260151625');
    await panel.getByLabel("Date d'envoi (Tunis)", { exact: true }).fill('2026-12-01');
    await panel.getByRole('combobox', { name: 'Résultat', exact: true }).selectOption('ENVOYE');
    await panel.getByRole('button', { name: 'Rechercher', exact: true }).click();
    await expect.poll(() => state.searches.at(-1)).toMatchObject({
        search: 'S260151625', date: '2026-12-01', status: 'ENVOYE', page: '1',
    });
    await panel.getByText('Détails', { exact: true }).click();
    await expect(panel).toContainText('192.0.2.10:9100');
    await expect(panel).toContainText('sortie papier non confirmée');
    await panel.getByLabel('Imprimante pour la réimpression').selectOption('2');
    page.once('dialog', dialog => dialog.accept());
    await panel.getByRole('button', { name: 'Réimprimer', exact: true }).click();
    await expect(panel).toContainText('Étiquette envoyée au réseau.');
    await expect(panel.locator('tbody tr')).toHaveCount(2);
    await expect(panel).toContainText('admin-test');
    expect(state.sends).toBe(1);
    await panel.screenshot({ path: testInfo.outputPath('historique-impressions.png') });
    await page.reload();
    await page.getByRole('dialog').getByRole('button', { name: 'Annuler', exact: true }).click();
    await page.getByRole('button', { name: 'Printer management', exact: true }).click();
    await page.getByRole('button', { name: 'Historique des impressions', exact: true }).click();
    await page.locator('.douchage-print-history').getByRole('button', { name: 'Impressions réseau', exact: true }).click();
    await expect(page.locator('.douchage-print-history tbody tr')).toHaveCount(2);
});

test('keeps failure visible after history refresh and does not retry the print', async ({ page }) => {
    const state = await setup(page, { failPrint: true });
    const panel = page.locator('.douchage-print-history');
    await panel.getByLabel('Imprimante pour la réimpression').selectOption('2');
    page.once('dialog', dialog => dialog.accept());
    await panel.getByRole('button', { name: 'Réimprimer', exact: true }).click();
    await expect(panel.getByRole('alert')).toContainText('Imprimante inaccessible');
    await expect(panel.locator('tbody tr')).toHaveCount(2);
    await expect(panel.getByRole('alert')).toContainText('Imprimante inaccessible');
    expect(state.sends).toBe(1);
});

test('exposes old validated labels without inventing print dates and respects read-only access', async ({ page }) => {
    await setup(page, { role: 'reader', permission: 'read' });
    const panel = page.locator('.douchage-print-history');
    await expect(panel.getByRole('button', { name: 'Réimprimer', exact: true })).toHaveCount(0);
    await panel.getByRole('button', { name: 'Tous les lots', exact: true }).click();
    await expect(panel.getByRole('columnheader', { name: 'Date de préparation', exact: true })).toBeVisible();
    await expect(panel).toContainText('30/11/2026 10:00:00');
    await panel.getByText('Détails', { exact: true }).click();
    await expect(panel).toContainText('01/12/2026 17:30:00');
    await expect(panel.getByRole('button', { name: 'Réimprimer', exact: true })).toHaveCount(0);
    await panel.getByRole('button', { name: 'Impressions réseau', exact: true }).click();
    await expect(panel.getByRole('columnheader', { name: "Date d'envoi", exact: true })).toBeVisible();
});

test('shows an explicit load error rather than an empty success state', async ({ page }) => {
    await setup(page, { failLoad: true });
    const panel = page.locator('.douchage-print-history');
    await expect(panel.getByRole('alert')).toContainText('Historique indisponible');
    await expect(panel.locator('table')).toHaveCount(0);
});

test('allows an admin to reprint a complete Excel lot while distinguishing barcode dates', async ({ page }) => {
    const state = await setup(page, { excelLot: true });
    const panel = page.locator('.douchage-print-history');
    await panel.getByRole('button', { name: 'Tous les lots', exact: true }).click();
    await expect(panel).toContainText('Date pièce Excel ; date du contrôle inconnue');
    await expect(panel).toContainText('Import Excel : date du contrôle et contexte inconnus.');
    await panel.getByText('Détails', { exact: true }).click();
    await expect(panel).toContainText('Dernière date pièce Excel');
    await expect(panel).not.toContainText('Fin du contrôle (Tunis)');
    await panel.getByLabel('Imprimante pour la réimpression').selectOption('2');
    page.once('dialog', dialog => dialog.accept());
    await panel.getByRole('button', { name: 'Réimprimer', exact: true }).click();
    await expect(panel).toContainText('Étiquette envoyée au réseau.');
    expect(state.sends).toBe(1);
    await panel.getByRole('button', { name: 'Impressions réseau', exact: true }).click();
    const imported = panel.locator('tbody tr').filter({ hasText: 'admin-test' });
    await imported.getByText('Détails', { exact: true }).click();
    await expect(imported).toContainText('Dernière date pièce Excel');
    await expect(imported).not.toContainText('Fin du contrôle (Tunis)');
});

test('does not expose Excel lot reprinting to non-admin users', async ({ page }) => {
    await setup(page, { role: 'operator', excelLot: true });
    const panel = page.locator('.douchage-print-history');
    await panel.getByRole('button', { name: 'Tous les lots', exact: true }).click();
    await expect(panel).toContainText('Date pièce Excel ; date du contrôle inconnue');
    await expect(panel.getByRole('button', { name: 'Réimprimer', exact: true })).toHaveCount(0);
});

test('lists all lots with latest network status or unknown history, and blocks incomplete lots', async ({ page }) => {
    const lots = [
        { id: 228, pnGalia: original.pnGalia, numeroContenant: 'S1', quantite: 22, avancement: 22,
            operateur: '4944', projet: 'AUDI', createdAt: '2026-12-01T10:00:00', status: 'TERMINE' },
        { id: 229, pnGalia: original.pnGalia, numeroContenant: 'S2', quantite: 22, avancement: 10,
            operateur: '4944', projet: 'AUDI', createdAt: '2026-12-01T10:00:00', status: 'EN_COURS' },
    ];
    await setup(page, { lots, printEntries: [{ ...original, status: 'ECHEC' }], initialView: 'lots' });
    const panel = page.locator('.douchage-print-history');
    await expect(panel.getByRole('button', { name: 'Tous les lots', exact: true })).toHaveAttribute('aria-pressed', 'true');
    const rows = panel.locator('tbody tr');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText("Échec d'envoi");
    await expect(rows.nth(0)).toContainText('192.0.2.10:9100');
    await expect(rows.nth(0)).toContainText('01/12/2026 17:31:00');
    await expect(rows.nth(1)).toContainText('Aucun envoi enregistré ; impression antérieure inconnue');
    await expect(rows.nth(1).getByRole('button', { name: 'Réimprimer' })).toHaveCount(0);
});

test('validation label omits only the leading scan prefix from the PN', async ({ page }) => {
    await setup(page, { lots: [{
        id: 228, pnGalia: original.pnGalia, numeroContenant: original.numeroContenant,
        quantite: 22, avancement: 22, operateur: 'admin-test', projet: 'AUDI', ligne: 'S35',
        version: 'V1', createdAt: original.validationAt, complete: true, status: 'TERMINE',
    }] });
    await page.getByRole('button', { name: 'Historique', exact: true }).click();
    await page.getByRole('button', { name: 'Par lot P / Q / S/M', exact: true }).click();
    const history = page.locator('.douchage-history-panel');
    await expect(history.locator('tbody')).toContainText(original.pnGalia);
    await history.getByRole('button', { name: 'Étiquette A5', exact: true }).click();
    const label = page.getByRole('dialog', { name: 'Carton complet — Étiquette de validation' });
    await expect(label.locator('.douchage-validation-pn')).toHaveText('112584333Q01');
    await expect(label).toContainText(original.numeroContenant);
});
