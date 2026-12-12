const { test, expect } = require('@playwright/test');
const fs = require('node:fs');

async function seedCatalogue(page, headers, pn, testInfo) {
    const response = await page.request.post('/api/projects/AUDI/refs', {
        headers, data: { PDEF: pn.slice(1), FAS_ADIENT_PART_NUMBER: pn.slice(1),
            DESIGNATION: 'E2E-DOUCHAGE', REF_DETAIL: 'E2E-DOUCHAGE', LIGNE: 'E2E', VERSION: 'E2E' },
    });
    expect(response.ok()).toBe(true);
    for (let number = 1; ; number++) {
        const response = await page.request.get('/api/projects/AUDI/refs?page=' + number + '&limit=500', { headers });
        expect(response.ok()).toBe(true);
        const data = (await response.json()).data;
        const row = data.refs.find(row => row.PDEF === pn.slice(1) && row.DESIGNATION === 'E2E-DOUCHAGE');
        if (row) {
            testInfo.annotations.push({ type: 'catalogue-seed', description: row.ROW_ID });
            return;
        }
        if (number >= data.pagination.pages) throw new Error('Generated catalogue row was not found.');
    }
}

test.use({
    baseURL: process.env.NATIVE_APP_URL || 'http://192.168.1.122:3001',
    storageState: process.env.NATIVE_AUTH_STATE || undefined,
});

test.afterEach(async ({ page }, testInfo) => {
    for (const seed of testInfo.annotations.filter(item => item.type === 'catalogue-seed')) {
        const state = JSON.parse(fs.readFileSync(process.env.NATIVE_AUTH_STATE, 'utf8'));
        const user = JSON.parse(state.origins[0].localStorage.find(item => item.name === 'fw_user').value);
        const response = await page.request.delete('/api/projects/AUDI/refs?rowid=' + encodeURIComponent(seed.description),
            { headers: { Authorization: 'Bearer ' + user.token } });
        expect(response.ok()).toBe(true);
    }
});

test('native menu, Oracle scans, progress, history and archived reference', async ({ page }, testInfo) => {
    test.skip(!process.env.NATIVE_AUTH_STATE, 'Provide an authenticated storage state for the parent application.');
    const pn = 'P' + String(Date.now()).slice(-9) + 'R02';
    const contenant = 'S' + Date.now();
    const state = JSON.parse(fs.readFileSync(process.env.NATIVE_AUTH_STATE, 'utf8'));
    const authenticatedUser = JSON.parse(state.origins[0].localStorage.find(item => item.name === 'fw_user').value);
    const headers = { Authorization: 'Bearer ' + authenticatedUser.token };
    await seedCatalogue(page, headers, pn, testInfo);
    await page.goto('/home');
    await page.getByRole('link', { name: 'Controle de douchage', exact: true }).click();
    await expect(page).toHaveURL(/\/controle-douchage$/);
    await expect(page.getByRole('dialog', { name: 'Préparer le lot de douchage', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Valider et commencer le scan', exact: true })).toBeInViewport({ ratio: 1 });
    await expect(page.locator('#douchage-reference-code')).toBeFocused();
    await expect(page.locator('.douchage-lot-setup .douchage-next-action')).toContainText('code P');
    await expect(page.locator('.douchage-lot-setup').getByRole('img', { name: /Schéma GALIA/ })).toBeVisible();
    await page.locator('#douchage-reference-code').fill(pn);
    await page.getByRole('button', { name: 'Voir le guide illustré', exact: true }).click();
    const guide = page.getByRole('dialog', { name: 'Comment faire le douchage ?', exact: true });
    await expect(guide).toBeVisible();
    await expect(guide).toContainText('DOUBLON');
    await guide.getByRole('button', { name: 'Fermer le guide', exact: true }).focus();
    await page.keyboard.press('Shift+Tab');
    expect(await guide.evaluate(dialog => dialog.contains(document.activeElement))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(guide).not.toBeVisible();
    await expect(page.locator('#douchage-reference-code')).toHaveValue(pn);
    await page.locator('#douchage-reference-code').press('Enter');
    await expect(page.locator('#douchage-lot-quantity')).toBeFocused();
    await expect(page.locator('.douchage-lot-setup .douchage-next-action')).toContainText('code Q');
    await expect(page.locator('.douchage-lot-setup .douchage-next-action')).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'Voir le guide illustré', exact: true })).toBeInViewport({ ratio: 1 });
    await page.locator('#douchage-lot-quantity').fill('Q2');
    await expect(page.locator('.douchage-lot-setup .douchage-next-action')).toContainText('S/M');
    await page.getByRole('button', { name: 'Annuler', exact: true }).click();
    await expect(page.locator('#douchage-piece')).toBeDisabled();
    await page.getByRole('button', { name: 'Références / Import', exact: true }).click();
    await page.locator('#douchage-pn').fill(pn);
    await page.locator('#douchage-quantity').fill('2');
    await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await expect(page.locator('tbody')).toContainText(pn);
    const reference = (await page.request.get('/api/douchage/references', { headers })).json();
    const ref = (await reference).data.find(ref => ref.pnGalia === pn);
    expect(ref).toBeTruthy();
    fs.writeFileSync(testInfo.outputPath('seed.json'), JSON.stringify({ pn, referenceId: ref.id }));

    await page.getByRole('button', { name: 'Douchage', exact: true }).click();
    await page.getByRole('button', { name: 'Préparer le lot', exact: true }).click();
    await page.locator('#douchage-reference-code').fill(pn);
    await page.locator('#douchage-reference-code').press('Enter');
    await expect(page.locator('#douchage-lot-quantity')).toHaveValue('');
    await expect(page.locator('#douchage-lot-quantity')).toBeFocused();
    await expect(page.getByRole('button', { name: 'Valider et commencer le scan', exact: true })).toBeDisabled();
    await page.locator('#douchage-lot-quantity').fill('Q2');
    await page.locator('#douchage-lot-quantity').press('Enter');
    await page.locator('#douchage-container-code').fill(contenant);
    await page.locator('#douchage-container-code').press('Enter');
    await expect(page.locator('.douchage-lot-setup .douchage-next-action')).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'Voir le guide illustré', exact: true })).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.douchage-detected-type')).toContainText('AUDI');
    await page.getByRole('button', { name: 'Valider et commencer le scan', exact: true }).click();
    await expect(page.locator('#douchage-piece')).toBeFocused();
    await expect(page.locator('.douchage-module .douchage-steps [aria-current="step"]')).toContainText('Scanner les pièces');
    await page.getByRole('button', { name: 'Guide illustré', exact: true }).click();
    await page.getByRole('button', { name: "J'ai compris, continuer", exact: true }).click();
    await expect(page.locator('#douchage-piece')).toBeFocused();
    const raw = ref.champTravail.toLowerCase() + '01S040910210726';
    await page.locator('#douchage-piece').fill(raw);
    await page.locator('#douchage-piece').press('Enter');
    await expect(page.locator('.douchage-result')).toHaveClass(/ok/);
    await expect(page.locator('.douchage-counter')).toHaveText('1 / 2');
    const incompleteHistory = (await (await page.request.get('/api/douchage/historique?referenceId=' + ref.id, { headers })).json()).data;
    const incompleteLabel = await page.request.get('/api/douchage/lots/' + incompleteHistory.scans[0].lotId + '/validation', { headers });
    expect(incompleteLabel.status()).toBe(400);
    await page.locator('#douchage-piece').fill(raw.toUpperCase());
    await page.locator('#douchage-piece').press('Enter');
    await expect(page.locator('.douchage-result')).toHaveClass(/duplicate/);
    await expect(page.locator('.douchage-counter')).toHaveText('1 / 2');
    await expect(page.getByRole('alertdialog')).not.toBeVisible();
    await page.locator('#douchage-piece').fill('WRONG-' + ref.champTravail);
    await page.locator('#douchage-piece').press('Enter');
    await expect(page.locator('.douchage-result')).toHaveClass(/nok/);
    await expect(page.locator('.douchage-counter')).toHaveText('1 / 2');
    const nokAlert = page.getByRole('alertdialog', { name: 'NOK — Pièce non conforme', exact: true });
    await expect(nokAlert).toBeVisible();
    await expect(nokAlert).toContainText(pn);
    await expect(nokAlert).toContainText('WRONG-' + ref.champTravail);
    await expect(page.locator('#douchage-piece')).toBeDisabled();
    await page.keyboard.type(raw);
    await page.keyboard.press('Enter');
    await expect(nokAlert).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(nokAlert).toBeVisible();
    await nokAlert.getByRole('button', { name: "OK, j'ai lu", exact: true }).click();
    await expect(nokAlert).not.toBeVisible();
    await expect(page.locator('#douchage-piece')).toBeFocused();
    await expect(page.locator('.douchage-result')).toHaveClass(/nok/);
    await expect(page.locator('.douchage-counter')).toHaveText('1 / 2');
    await page.reload();
    await page.locator('#douchage-reference-code').fill(pn);
    await page.locator('#douchage-reference-code').press('Enter');
    await page.locator('#douchage-resume').selectOption(String(incompleteHistory.scans[0].lotId));
    await page.locator('#douchage-container-code').press('Enter');
    await expect(page.locator('#douchage-lot-quantity')).toHaveValue('2');
    await expect(page.locator('#douchage-lot-quantity')).toHaveAttribute('readonly', '');
    await page.getByRole('button', { name: 'Valider et commencer le scan', exact: true }).click();
    await expect(page.locator('.douchage-counter')).toHaveText('1 / 2');
    await page.locator('#douchage-piece').fill(ref.champTravail + '02S040910210726');
    await page.locator('#douchage-piece').press('Enter');
    await expect(page.locator('.douchage-counter')).toHaveText('2 / 2');
    await expect(page.locator('#douchage-piece')).toBeDisabled();
    await expect(page.locator('.douchage-module .douchage-steps [aria-current="step"]')).toContainText('Lot terminé');
    const label = page.getByRole('dialog', { name: 'Carton complet — Étiquette de validation', exact: true });
    await expect(label).toBeVisible();
    await expect(label).toContainText('CONTENU DU CONTENANT CONFORME');
    await expect(label.locator('.douchage-validation-pn')).toHaveText(pn.slice(1));
    await expect(label).toContainText(contenant);
    await expect(label).toContainText('2 / 2');
    await expect(label.getByRole('button', { name: "Imprimer l'étiquette A5", exact: true })).toBeVisible();
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.douchage-validation-label')).toBeVisible();
    await expect(page.locator('.douchage-module')).not.toBeVisible();
    await expect(label.getByRole('button', { name: "Imprimer l'étiquette A5", exact: true })).not.toBeVisible();
    await page.emulateMedia({ media: 'screen' });
    await label.getByRole('button', { name: 'Préparer le lot suivant', exact: true }).click();
    await expect(page.locator('#douchage-lot-quantity')).toHaveValue('');
    await expect(page.locator('#douchage-lot-quantity')).toBeFocused();
    await expect(page.getByRole('button', { name: 'Valider et commencer le scan', exact: true })).toBeDisabled();
    await page.locator('#douchage-lot-quantity').fill('Q133');
    await page.locator('#douchage-lot-quantity').press('Enter');
    await page.locator('#douchage-container-code').fill(contenant + 'N');
    await page.locator('#douchage-container-code').press('Enter');
    await page.getByRole('button', { name: 'Valider et commencer le scan', exact: true }).click();
    await expect(page.locator('.douchage-counter')).toHaveText('0 / 133');

    await page.getByRole('button', { name: 'Historique', exact: true }).click();
    await page.getByRole('combobox', { name: 'Référence', exact: true }).selectOption(String(ref.id));
    await page.getByRole('combobox', { name: 'Résultat', exact: true }).selectOption('OK');
    await page.getByRole('button', { name: 'Filtrer', exact: true }).click();
    await expect(page.locator('tbody tr')).toHaveCount(2);
    await expect(page.locator('tbody')).toContainText('21/07/2026');
    await page.getByRole('button', { name: /^Étiquette lot #/ }).first().click();
    await expect(label).toBeVisible();
    await expect(label).toContainText('2 / 2');
    await label.getByRole('button', { name: 'Fermer', exact: true }).click();
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Exporter Excel (filtres actifs)', exact: true }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('historique-douchage.xlsx');
    await download.saveAs(testInfo.outputPath('historique-native.xlsx'));

    const persisted = await page.request.get('/api/douchage/historique?referenceId=' + ref.id, { headers });
    const history = (await persisted.json()).data;
    expect(history.total).toBe(3);
    expect(history.scans.every(scan => scan.operateur === authenticatedUser.matricule)).toBe(true);
    expect(history.scans.every(scan => scan.numeroContenant === contenant)).toBe(true);
    expect(history.scans.some(scan => scan.scanBrut === raw)).toBe(true);
    await page.getByRole('button', { name: 'Références / Import', exact: true }).click();
    page.on('dialog', dialog => dialog.accept());
    await page.getByRole('row').filter({ has: page.getByRole('cell', { name: pn, exact: true }) })
        .getByRole('button', { name: 'Supprimer', exact: true }).click();
    await expect(page.locator('tbody')).not.toContainText(pn);
    const archived = await page.request.get('/api/douchage/references?archived=true', { headers });
    expect((await archived.json()).data.find(ref => ref.pnGalia === pn).active).toBe(false);
    await page.screenshot({ path: testInfo.outputPath('native-module.png'), fullPage: true });
});

test('native module requires authentication', async ({ browser }) => {
    const context = await browser.newContext({ baseURL: process.env.NATIVE_APP_URL || 'http://192.168.1.122:3001' });
    try {
        const page = await context.newPage();
        await page.goto('/controle-douchage');
        await expect(page).toHaveURL(/\/login$/);
        const response = await context.request.get('/api/douchage/references');
        expect([401, 403]).toContain(response.status());
    } finally {
        await context.close();
    }
});

test('validation label prints on one A5 page', async ({ browser }) => {
    const context = await browser.newContext();
    try {
        const page = await context.newPage();
        await page.goto((process.env.NATIVE_APP_URL || 'http://192.168.1.122:3001') + '/login');
        const stylesheet = await page.locator('link[rel="stylesheet"]').first().getAttribute('href');
        expect(stylesheet).toBeTruthy();
        const response = await context.request.get(new URL(stylesheet, page.url()).href);
        expect(response.ok()).toBe(true);
        const css = await response.text();
        await page.setContent(`<html><head><style>${css}</style></head><body>
            <main id="portal">Navigation hors etiquette</main>
            <dialog open class="douchage-validation">
                <section class="douchage-validation-label">
                    <h2>CONTENU DU CONTENANT CONFORME</h2>
                    <p class="douchage-validation-pn">P112584753L01</p>
                    <dl>
                        <dt>Lot de douchage</dt><dd>#1</dd>
                        <dt>N° contenant (S/M)</dt><dd>S260144248</dd>
                        <dt>Projet / Ligne / Version</dt><dd>AUDI / S41 / L01</dd>
                        <dt>Pièces OK uniques contrôlées</dt><dd>133 / 133</dd>
                        <dt>Opérateur</dt><dd>TEST</dd>
                        <dt>Fin du contrôle (Africa/Tunis)</dt><dd>28/11/2026 09:30:00</dd>
                    </dl>
                    <p>Contrôle de douchage : référence des pièces conforme à la GALIA du contenant.</p>
                </section>
                <footer class="douchage-no-print">Actions hors etiquette</footer>
            </dialog>
        </body></html>`);
        await page.emulateMedia({ media: 'print' });
        await expect(page.locator('.douchage-validation-label')).toBeVisible();
        await expect(page.locator('#portal')).not.toBeVisible();
        await expect(page.locator('.douchage-no-print')).not.toBeVisible();
        const pdf = await page.pdf({ preferCSSPageSize: true });
        const content = pdf.toString('latin1');
        expect((content.match(/\/Type\s*\/Page\b/g) || []).length).toBe(1);
        const mediaBox = content.match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/);
        expect(mediaBox).not.toBeNull();
        expect(Math.abs(Number(mediaBox[1]) - 148 * 72 / 25.4)).toBeLessThan(1);
        expect(Math.abs(Number(mediaBox[2]) - 210 * 72 / 25.4)).toBeLessThan(1);
    } finally {
        await context.close();
    }
});

test('P Q S container identity with automatic piece scanning, NOK acknowledgement and manual fallback', async ({ browser }) => {
    const context = await browser.newContext({ baseURL: process.env.NATIVE_APP_URL || 'http://192.168.1.122:3001' });
    const pn = 'P999999999R02';
    let count = 0;
    let scanRequests = 0;
    const lotRequests = [];
    const scans = [];
    const containingCode = 'S260144248';
    const completedCode = 'S260144249';
    const nextCode = 'S260144250';
    const containers = new Map([[completedCode, { id: 91000, referenceId: 91001, pnGalia: pn,
        quantite: 1, avancement: 1, operateur: 'TEST', projet: 'AUDI', ligne: 'TEST', version: 'TEST',
        numeroContenant: completedCode }]]);
    let activeLot;
    const runtimeErrors = [];
    const unexpectedRequests = [];
    try {
        await context.addInitScript(() => {
            if (!['http:', 'https:'].includes(location.protocol)) return;
            const token = 'E2E-NOT-A-REAL-TOKEN';
            localStorage.setItem('fw_token', token);
            localStorage.setItem('fw_user', JSON.stringify({ token, matricule: 'TEST', fullName: 'TEST', role: 'admin' }));
        });
        await context.route('**/api/**', async route => {
            const pathname = new URL(route.request().url()).pathname;
            let data;
            if (pathname === '/api/douchage/references') {
                data = [{ id: 91001, pnGalia: pn, champTravail: pn.slice(1), quantite: 2, active: true }];
            } else if (pathname === '/api/douchage/printers') {
                data = [
                    { id: 1, code: 'KYOCERA_1060_1', name: 'Kyocera 1060 - 1', model: 'KYOCERA_1060', ipAddress: '192.168.1.101', port: 9100, enabled: true, defaultPrinter: true },
                    { id: 2, code: 'KYOCERA_1060_2', name: 'Kyocera 1060 - 2', model: 'KYOCERA_1060', ipAddress: '192.168.1.102', port: 9100, enabled: true, defaultPrinter: false },
                    { id: 3, code: 'ZEBRA_ZD421', name: 'Zebra ZD 421', model: 'ZEBRA_ZD421', ipAddress: '192.168.1.103', port: 9100, enabled: true, defaultPrinter: false }
                ];
            } else if (pathname === '/api/douchage/references/resolve') {
                data = { pnGalia: pn, types: [{ projet: 'AUDI', ligne: 'TEST', version: 'TEST' }],
                    lotsAReprendre: [...containers.values()].filter(lot => lot.avancement < lot.quantite) };
            } else if (pathname === '/api/douchage/lots/resolve') {
                const code = new URL(route.request().url()).searchParams.get('numeroContenant').trim().toUpperCase();
                const previous = containers.get(code);
                if (previous && previous.avancement >= previous.quantite) {
                    await route.fulfill({ status: 400, contentType: 'application/json',
                        body: JSON.stringify({ success: false, error: 'Ce contenant est deja termine. Son numero ne peut pas etre reutilise.' }) });
                    return;
                }
                data = { numeroContenant: code, lotAReprendre: previous || null };
            } else if (pathname === '/api/douchage/lots') {
                const request = route.request().postDataJSON();
                lotRequests.push(request);
                const previous = containers.get(request.numeroContenant);
                if (previous) {
                    expect(request.repriseLotId).toBe(previous.id);
                    data = previous;
                } else {
                    expect(request.repriseLotId).toBeNull();
                    data = { id: 91000 + containers.size, referenceId: 91001, pnGalia: pn, quantite: request.quantite,
                        avancement: 0, operateur: 'TEST', projet: 'AUDI', ligne: 'TEST', version: 'TEST',
                        numeroContenant: request.numeroContenant, revision: 9 };
                    containers.set(request.numeroContenant, data);
                }
                activeLot = data;
                count = activeLot.avancement;
            } else if (/^\/api\/douchage\/lots\/\d+\/resume$/.test(pathname)) {
                const lotId = Number(pathname.split('/')[4]);
                data = [...containers.values()].find(lot => lot.id === lotId) || activeLot;
                activeLot = data;
                count = activeLot.avancement;
            } else if (/^\/api\/douchage\/lots\/\d+\/incomplete$/.test(pathname)) {
                data = activeLot;
            } else if (pathname === '/api/douchage/scans') {
                scanRequests++;
                const scanRequest = route.request().postDataJSON();
                expect(scanRequest.revision).toBe(9);
                expect(scanRequest.expected).toMatchObject({
                    referenceId: activeLot.referenceId, pnGalia: activeLot.pnGalia,
                    quantite: activeLot.quantite, numeroContenant: activeLot.numeroContenant,
                });
                const raw = scanRequest.scanBrut;
                if (raw === 'ERROR-TEST') {
                    await route.fulfill({ status: 500, contentType: 'application/json',
                        body: JSON.stringify({ success: false, error: 'Erreur de test temporaire.' }) });
                    return;
                }
                const previous = scans.find(scan => scan.scanBrut === raw);
                if (previous) {
                    data = { resultat: previous.resultat, doublon: true, avancement: count, quantite: activeLot.quantite,
                        datePiece: null, message: 'DOUBLON : piece deja scannee pour cette reference, non comptee.' };
                    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data }) });
                    return;
                }
                const melange = raw.startsWith('MELANGE');
                const nok = raw.startsWith('WRONG');
                if (!nok && !melange) count++;
                activeLot.avancement = count;
                scans.push({ id: scanRequests, lotId: activeLot.id, pnGalia: pn, scanBrut: raw,
                    champTravail: raw.slice(0, 12), resultat: melange ? 'MELANGE' : nok ? 'NOK' : 'OK', dateScan: '2026-11-28T12:00:00',
                    datePiece: null, operateur: 'TEST', numeroContenant: activeLot.numeroContenant });
                data = { resultat: melange ? 'MELANGE' : nok ? 'NOK' : 'OK', doublon: false, avancement: count, quantite: activeLot.quantite,
                    datePiece: null, message: melange ? "MÉLANGE : cette pièce appartient à une autre référence PN GALIA. Prière d’inserer le TAMPON." : nok ? 'NOK : reference de la piece incorrecte.' : 'Piece conforme.' };
            } else if (pathname === '/api/douchage/historique') {
                data = { scans, total: scans.length, page: 1, totalPages: 1 };
            } else if (pathname === '/api/douchage/historique/lots') {
                data = { lots: [{
                    id: activeLot.id, referenceId: activeLot.referenceId, pnGalia: pn,
                    quantite: activeLot.quantite, okCount: count, nokCount: 3, avancement: count,
                    operateur: 'TEST', projet: 'AUDI', ligne: 'TEST', version: 'TEST',
                    numeroContenant: activeLot.numeroContenant, createdAt: '2026-11-28T12:00:00',
                    lastScanAt: '2026-11-28T12:01:00', complete: count >= activeLot.quantite,
                    status: count >= activeLot.quantite ? 'TERMINE' : 'EN_COURS'
                }], total: 1, page: 1, totalPages: 1 };
            } else if (pathname === '/api/douchage/reporting') {
                data = { lots: 1, completeLots: 0, incompleteLots: 1, currentLots: 0,
                    scans: scans.length, okCount: scans.filter(scan => scan.resultat === 'OK').length,
                    nokCount: scans.filter(scan => scan.resultat === 'NOK').length,
                    melangeCount: scans.filter(scan => scan.resultat === 'MELANGE').length,
                    topPn: [{ pnGalia: pn, lots: 1,
                        okCount: scans.filter(scan => scan.resultat === 'OK').length,
                        nokCount: scans.filter(scan => scan.resultat === 'NOK').length,
                        melangeCount: scans.filter(scan => scan.resultat === 'MELANGE').length }] };
            } else if (/^\/api\/douchage\/lots\/\d+\/validation$/.test(pathname)) {
                const lotId = Number(pathname.split('/')[4]);
                const lot = [...containers.values()].find(lot => lot.id === lotId);
                expect(lot.avancement).toBe(lot.quantite);
                data = { lot, dateValidation: '2026-11-28T12:00:00' };
            } else if (/^\/api\/douchage\/printers\/\d+\/test$/.test(pathname)) {
                data = { success: true, message: 'Test envoyé à Kyocera 1060 - 1 (192.168.1.101).', ipAddress: '192.168.1.101', port: 9100 };
            } else if (/^\/api\/douchage\/lots\/\d+\/print$/.test(pathname)) {
                const lotId = Number(pathname.split('/')[4]);
                data = { success: true, message: `Étiquette du lot #${lotId} envoyée à Kyocera 1060 - 1.`, printerName: 'Kyocera 1060 - 1', lotId };
            } else if (pathname === '/api/notifications/unread-count') {
                data = { count: 0 };
            } else if (pathname === '/api/auth/my-permissions') {
                data = { douchage: 'admin' };
            } else {
                unexpectedRequests.push(pathname);
                await route.abort();
                return;
            }
            await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data }) });
        });
        const page = await context.newPage();
        page.on('pageerror', error => runtimeErrors.push(error.message));
        await page.goto('/controle-douchage');
        await page.getByRole('button', { name: 'Voir le guide illustré', exact: true }).click();
        const illustratedGuide = page.getByRole('dialog', { name: 'Comment faire le douchage ?', exact: true });
        await expect(illustratedGuide.getByRole('img', { name: /flèche 3 vers SERIAL NUMBER/ })).toBeVisible();
        await expect(illustratedGuide).toContainText(containingCode);
        await illustratedGuide.getByRole('button', { name: "J'ai compris, continuer", exact: true }).click();
        await page.locator('#douchage-reference-code').fill(pn);
        await page.locator('#douchage-reference-code').press('Enter');
        await page.locator('#douchage-lot-quantity').pressSequentially('Q002', { delay: 10 });
        await expect(page.locator('#douchage-lot-quantity')).toBeFocused();
        await page.locator('#douchage-lot-quantity').press('Enter');
        const containerInput = page.locator('#douchage-container-code');
        const begin = page.getByRole('button', { name: 'Valider et commencer le scan', exact: true });
        await expect(containerInput).toBeFocused();
        await expect(begin).toBeDisabled();
        expect(lotRequests).toHaveLength(0);
        await containerInput.fill(containingCode);
        await containerInput.press('Enter');
        await expect(begin).toBeEnabled();
        await begin.press('Enter');
        expect(lotRequests[0].numeroContenant).toBe(containingCode);
        const scanner = page.locator('#douchage-piece');
        const automatic = page.getByRole('checkbox', { name: 'Validation automatique (douchette)', exact: true });
        await expect(automatic).toBeChecked();
        await expect(scanner).toBeFocused();
        await page.clock.install({ time: new Date('2026-11-28T11:59:00Z') });
        await page.clock.pauseAt(new Date('2026-11-28T12:00:00Z'));
        await scanner.fill('WRONG-');
        await page.clock.runFor(299);
        expect(scanRequests).toBe(0);
        await scanner.fill('WRONG-TEST-1');
        await page.clock.runFor(299);
        expect(scanRequests).toBe(0);
        await page.clock.runFor(1);
        const alert = page.getByRole('alertdialog', { name: 'NOK — Pièce non conforme', exact: true });
        await expect(alert).toBeVisible();
        await expect(alert).toContainText(pn);
        await expect(alert).toContainText('WRONG-TEST-1');
        await expect(scanner).toBeDisabled();
        await page.clock.resume();
        await page.keyboard.type(pn.slice(1) + '01S040910210726');
        await page.keyboard.press('Enter');
        await page.keyboard.press('Escape');
        await expect(alert).toBeVisible();
        expect(scanRequests).toBe(1);
        await alert.getByRole('button', { name: "OK, j'ai lu", exact: true }).click();
        await expect(alert).not.toBeVisible();
        await expect(scanner).toBeFocused();
        await expect(page.locator('.douchage-counter')).toHaveText('0 / 2');
        await expect(page.locator('.douchage-result')).toHaveClass(/nok/);
        await scanner.fill('WRONG-TEST-1');
        await page.waitForTimeout(350);
        const duplicateAlert = page.getByRole('alertdialog', { name: 'DOUBLON — Pièce déjà lue', exact: true });
        await expect(duplicateAlert).toBeVisible();
        await expect(duplicateAlert).toContainText('WRONG-TEST-1');
        await expect(scanner).toBeDisabled();
        await duplicateAlert.getByRole('button', { name: "OK, j'ai lu", exact: true }).click();
        await expect(duplicateAlert).not.toBeVisible();
        await expect(scanner).toBeFocused();
        await expect(scanner).toHaveValue('');
        await scanner.fill('MELANGE-OTHER-PN');
        await page.waitForTimeout(350);
        const melangeAlert = page.getByRole('alertdialog', { name: "MÉLANGE — Pièce d'une autre référence", exact: true });
        await expect(melangeAlert).toBeVisible();
        await expect(melangeAlert).toContainText('Prière d’inserer le TAMPON');
        await expect(scanner).toBeDisabled();
        await melangeAlert.getByRole('button', { name: "OK, j'ai lu", exact: true }).click();
        await expect(melangeAlert).not.toBeVisible();
        await expect(scanner).toBeFocused();
        await expect(page.locator('.douchage-counter')).toHaveText('0 / 2');
        expect(scanRequests).toBe(3);
        await scanner.pressSequentially(pn.slice(1) + '01S040910210726', { delay: 10 });
        await expect(page.locator('.douchage-result')).toHaveClass(/ok/);
        await expect(page.locator('.douchage-counter')).toHaveText('1 / 2');
        await expect(alert).not.toBeVisible();
        await scanner.press('Enter');
        await scanner.fill('WRONG-TEST-2');
        await scanner.press('Enter');
        await expect(alert).toBeVisible();
        await alert.getByRole('button', { name: "OK, j'ai lu", exact: true }).focus();
        await page.keyboard.press('Enter');
        await expect(alert).not.toBeVisible();
        await expect(scanner).toBeFocused();
        await expect(page.locator('.douchage-counter')).toHaveText('1 / 2');
        await page.waitForTimeout(650);
        expect(scanRequests).toBe(5);
        await automatic.uncheck();
        await expect(page.getByRole('list', { name: 'Étapes du douchage', exact: true })).toContainText('Une pièce, puis Entrée');
        await expect(scanner).toBeFocused();
        await scanner.fill('WRONG-MANUAL');
        await page.waitForTimeout(650);
        expect(scanRequests).toBe(5);
        await page.getByRole('button', { name: 'Valider', exact: true }).click();
        await expect(alert).toBeVisible();
        expect(scanRequests).toBe(6);
        await alert.getByRole('button', { name: "OK, j'ai lu", exact: true }).click();
        await automatic.check();
        await scanner.fill('ERROR-TEST');
        await expect(page.getByRole('alert')).toContainText('Erreur de test temporaire.');
        await expect(scanner).toHaveValue('ERROR-TEST');
        await page.waitForTimeout(650);
        expect(scanRequests).toBe(7);
        await expect(page.locator('.douchage-counter')).toHaveText('1 / 2');
        await page.getByRole('button', { name: 'Historique', exact: true }).click();
        await page.getByRole('button', { name: 'Par lot P / Q / S/M', exact: true }).click();
        await expect(page.getByRole('heading', { name: 'Historique de douchage', exact: true })).toBeVisible();
        await expect(page.locator('.douchage-history-kpis')).toContainText('Pièces OK');
        await expect(page.getByRole('textbox', { name: 'Recherche', exact: true })).toBeVisible();
        await page.getByRole('textbox', { name: 'Recherche', exact: true }).fill(containingCode);
        await page.getByRole('button', { name: 'Rechercher', exact: true }).click();
        await expect(page.locator('.douchage-history-results')).toContainText('lot');
        await expect(page.getByRole('columnheader', { name: 'Quantité Q', exact: true })).toBeVisible();
        await expect(page.getByRole('columnheader', { name: 'OK / NOK', exact: true })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Voir les coiffes', exact: true })).toBeVisible();
        await page.getByRole('button', { name: 'Voir les coiffes', exact: true }).click();
        await expect(page.locator('.douchage-lot-filter')).toContainText('Filtre actif : Lot');
        await expect(page.getByRole('columnheader', { name: 'Contenant S/M', exact: true })).toBeVisible();
        await expect(page.locator('tbody tr')).toHaveCount(5);
        await expect(page.getByRole('cell', { name: containingCode, exact: true })).toHaveCount(5);
        await page.getByRole('button', { name: 'Reporting', exact: true }).click();
        await expect(page.getByRole('heading', { name: 'Reporting de douchage', exact: true })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Télécharger le rapport PPT', exact: true })).toBeVisible();
        await expect(page.locator('.douchage-reporting-results')).toContainText('MÉLANGE');
        await page.getByRole('button', { name: 'Printer management', exact: true }).click();
        await expect(page.getByRole('heading', { name: 'Printer management', exact: true })).toBeVisible();
        await expect(page.locator('.douchage-printer-card')).toHaveCount(3);
        await expect(page.getByRole('cell', { name: 'Kyocera 1060 - 1', exact: true })).toHaveCount(0);
        await expect(page.getByText('Kyocera 1060 - 1', { exact: true })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Zebra ZD 421', exact: true })).toBeVisible();
        await page.getByRole('button', { name: "Tester l'imprimante", exact: true }).first().click();
        await page.getByRole('button', { name: 'Douchage', exact: true }).click();
        await page.getByRole('button', { name: 'Mettre ce lot incomplet', exact: true }).click();
        const incompleteAlert = page.getByRole('alertdialog', { name: 'Mettre le lot incomplet', exact: true });
        await expect(incompleteAlert).toBeVisible();
        await expect(incompleteAlert).toContainText('1 pièces OK sur 2 attendues');
        await incompleteAlert.getByRole('button', { name: "OK, j'ai lu — mettre incomplet", exact: true }).click();
        await expect(incompleteAlert).not.toBeVisible();
        await expect(page.locator('.douchage-notice')).toContainText('mis en incomplet');
        await expect(page.getByRole('button', { name: 'Douchage', exact: true })).toHaveAttribute('aria-pressed', 'true');
        await expect(page.getByRole('checkbox', { name: 'Validation automatique (douchette)', exact: true })).toBeChecked();
        await page.getByRole('button', { name: 'Préparer le lot', exact: true }).click();
        await page.locator('#douchage-reference-code').fill(pn);
        await page.locator('#douchage-reference-code').press('Enter');
        const resumeChoice = page.getByRole('alertdialog', { name: 'Lot incomplet détecté', exact: true });
        await expect(resumeChoice).toBeVisible();
        await expect(resumeChoice).toContainText('1 / 2');
        await resumeChoice.getByRole('button', { name: 'Continuer le lot sélectionné', exact: true }).click();
        await expect(page.locator('#douchage-lot-quantity')).toHaveValue('2');
        await expect(page.locator('#douchage-container-code')).toHaveValue(containingCode);
        await page.locator('#douchage-container-code').press('Enter');
        await expect(page.getByRole('button', { name: 'Valider et commencer le scan', exact: true })).toBeEnabled();
        await page.getByRole('button', { name: 'Valider et commencer le scan', exact: true }).click();
        await expect(page.locator('.douchage-counter')).toHaveText('1 / 2');
        await page.getByRole('button', { name: 'Changer / reprendre le lot', exact: true }).click();
        await expect(containerInput).toBeFocused();
        await expect(page.locator('#douchage-lot-quantity')).toHaveValue('2');
        await expect(page.locator('#douchage-lot-quantity')).toHaveAttribute('readonly', '');
        await expect(containerInput).toHaveValue(containingCode);
        await page.getByRole('button', { name: 'Changer le contenant', exact: true }).click();
        await page.locator('#douchage-lot-quantity').fill('Q99');
        await page.locator('#douchage-lot-quantity').press('Enter');
        await containerInput.fill(containingCode);
        await containerInput.press('Enter');
        await expect(page.locator('#douchage-resume')).toHaveValue('91001');
        await expect(page.locator('#douchage-lot-quantity')).toHaveValue('2');
        await begin.click();
        await expect(page.locator('.douchage-counter')).toHaveText('1 / 2');
        expect(lotRequests[1].repriseLotId).toBe(91001);
        await page.getByRole('button', { name: 'Changer / reprendre le lot', exact: true }).click();
        await page.getByRole('button', { name: 'Changer le contenant', exact: true }).click();
        await page.locator('#douchage-lot-quantity').fill('Q1');
        await page.locator('#douchage-lot-quantity').press('Enter');
        await containerInput.fill(completedCode);
        await containerInput.press('Enter');
        await expect(page.getByRole('alert')).toContainText('deja termine');
        await expect(begin).toBeDisabled();
        expect(lotRequests).toHaveLength(3);
        await containerInput.fill(nextCode);
        await containerInput.press('Enter');
        await begin.click();
        await expect(page.locator('.douchage-counter')).toHaveText('0 / 1');
        expect(lotRequests[3].repriseLotId).toBeNull();
        expect(lotRequests[3].numeroContenant).toBe(nextCode);
        await scanner.fill(pn.slice(1) + '02S040910210726');
        const label = page.getByRole('dialog', { name: 'Carton complet — Étiquette de validation', exact: true });
        await expect(label).toBeVisible();
        await expect(label).toContainText(nextCode);
        await expect(label).toContainText('1 / 1');
        await expect(scanner).toBeDisabled();
        await label.getByRole('button', { name: 'Impression directe réseau', exact: true }).click();
        await label.getByRole('button', { name: 'Fermer', exact: true }).click();
        await expect(label).not.toBeVisible();
        await expect(page.getByRole('button', { name: 'Douchage', exact: true })).toHaveAttribute('aria-pressed', 'true');
        await expect(page.getByRole('checkbox', { name: 'Validation automatique (douchette)', exact: true })).toBeChecked();
        await expect(page.locator('.douchage-counter')).toHaveText('0 / -');
        expect(unexpectedRequests).toEqual([]);
        expect(runtimeErrors).toEqual([]);
    } finally {
        await context.close();
    }
});
