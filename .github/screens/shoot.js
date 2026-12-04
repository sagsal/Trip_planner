// Phone screenshots of the public pages (iPhone-sized, 390 x 844). Prints layout warnings too.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const SITE = 'https://tripshare.org';

(async () => {
  fs.mkdirSync('out', { recursive: true });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  // Keep the welcome box out of the regular screenshots (it gets its own shots below)
  await ctx.addInitScript(() => { try { localStorage.setItem('ts_welcome_seen', '1'); } catch {} });
  const page = await ctx.newPage();
  page.on('response', (r) => {
    const u = r.url();
    if (r.status() >= 400 || /\.css(\?|$)/.test(u)) console.log(`  ${r.status()} ${u.replace(SITE, '').slice(0, 120)}`);
  });
  page.on('requestfailed', (r) => console.log(`  FAILED ${r.url().replace(SITE, '').slice(0, 120)} ${r.failure()?.errorText || ''}`));

  // A public trip to look at: one single-city and one multi-city if there are any
  const list = await (await fetch(`${SITE}/api/trips?public=true&limit=24`)).json();
  const trips = list.trips || [];
  const multi = trips.find((t) => (t.cities_data || []).length > 1);
  const single = trips.find((t) => (t.cities_data || []).length === 1);
  const pages = [
    ['home', '/'],
    ['browse', '/trips'],
    ...(single ? [['trip-single', `/trips/${single.id}`]] : []),
    ...(multi ? [['trip-multi', `/trips/${multi.id}`]] : []),
    ['destinations', '/destinations'],
    ['destination-belize', '/destinations/belize'],
    ['creators', '/creators'],
    ['outreach-email', '/outreach/email'],
    ['about', '/about'],
    ['how-to', '/how-to'],
    ['login', '/login'],
    ['register', '/register'],
  ];

  for (const [name, path] of pages) {
    await page.goto(SITE + path, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(1500);
    // Anything wider than the screen (causes sideways scrolling)?
    const wide = await page.evaluate(() => {
      const W = document.documentElement.clientWidth;
      const out = [];
      document.querySelectorAll('body *').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.right > W + 2 && getComputedStyle(el).position !== 'fixed') {
          out.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}.${String(el.className).split(' ').slice(0, 3).join('.')} right=${Math.round(r.right)}`);
        }
      });
      return { W, scrollW: document.documentElement.scrollWidth, items: out.slice(0, 8) };
    });
    console.log(`${name}: screen ${wide.W}px, page ${wide.scrollW}px${wide.items.length ? ' — too wide: ' + wide.items.join(' | ') : ''}`);
    await page.screenshot({ path: `out/${name}.jpg`, type: 'jpeg', quality: 60, fullPage: true });
    if (name === 'home') {
      await page.screenshot({ path: `out/${name}-top.jpg`, type: 'jpeg', quality: 70 });
      // Open the Menu
      const menu = page.locator('[data-tour="menu"]');
      if (await menu.count()) {
        await menu.first().click().catch(() => {});
        await page.waitForTimeout(600);
        await page.screenshot({ path: `out/menu-open.jpg`, type: 'jpeg', quality: 70 });
        await page.keyboard.press('Escape').catch(() => {});
      }
    }
  }
  // Signed-in pages, with a temporary account (removed by scripts/cleanup-test-users.js on the next deploy)
  try {
    const email = `screenshot-bot-${Date.now()}@example.invalid`;
    // Registered through the browser, so it gets the sign-in session cookie
    const reg = await (await ctx.request.post(`${SITE}/api/auth/register`, {
      data: { name: 'Screenshot Bot', email, password: 'Screens-' + Math.random().toString(36).slice(2) + '9!', acceptTerms: true },
    })).json();
    const user = reg.user;
    if (!user?.id) throw new Error('could not make a test account');
    const sb = await (await ctx.request.post(`${SITE}/api/sandbox`, { data: { userId: user.id, title: 'Greece 2027', region: 'Europe' } })).json();
    await ctx.request.post(`${SITE}/api/sandbox/places`, { data: { userId: user.id, sandboxTripId: sb.trip?.id, places: [
      { kind: 'hotel', name: 'Test Hotel Chania', city: 'Chania', country: 'Greece' },
      { kind: 'activity', name: 'Falasarna beach', city: 'Chania', country: 'Greece', sourceReview: 'Go at sunset' },
      { kind: 'restaurant', name: 'Tamam', city: 'Chania', country: 'Greece' },
    ] } });
    await ctx.request.post(`${SITE}/api/sandbox/places`, { data: { userId: user.id, sandboxTripId: null, places: [{ kind: 'activity', name: 'Acropolis Museum', city: 'Athens', country: 'Greece' }] } });
    await page.goto(SITE + '/', { waitUntil: 'domcontentloaded' });
    await page.evaluate((u) => localStorage.setItem('user', JSON.stringify(u)), user);
    for (const [name, path] of [['account', '/account'], ['new-trip', '/trips/new'], ['sandbox', '/sandbox'], ['import', '/trips/import']]) {
      await page.goto(SITE + path, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
      await page.waitForTimeout(2000);
      const W = await page.evaluate(() => [document.documentElement.clientWidth, document.documentElement.scrollWidth]);
      console.log(`${name}: screen ${W[0]}px, page ${W[1]}px`);
      await page.screenshot({ path: `out/${name}.jpg`, type: 'jpeg', quality: 60, fullPage: true });
    }
    // Build a trip from photos: sample photos tagged with Costa Rica places (one HEIC, one without a location)
    try {
      const dir = require('path').join(process.env.GITHUB_WORKSPACE || '.', '.github/screens/photos');
      const files = fs.readdirSync(dir).sort().map((f) => require('path').join(dir, f));
      await page.goto(SITE + '/trips/import', { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
      await page.waitForTimeout(1500);
      await page.locator('input[type=date]').nth(0).fill('2026-12-20').catch(() => {});
      await page.locator('input[type=date]').nth(1).fill('2026-12-24').catch(() => {});
      await page.locator('input[type=file][multiple]').setInputFiles(files);
      await page.getByText('CHECK WHAT WE FOUND').waitFor({ timeout: 120000 }).catch(() => {});
      const box = page.locator('text=CHECK WHAT WE FOUND').locator('xpath=..');
      console.log('PHOTO TRIP:', ((await box.innerText().catch(() => '')) || (await page.locator('.text-red-800').innerText().catch(() => 'no result'))).replace(/\s*\n\s*/g, ' | '));
      await page.screenshot({ path: `out/photo-trip.jpg`, type: 'jpeg', quality: 70, fullPage: true });
      await page.getByRole('button', { name: /Check it and add/ }).click({ timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(4000);
      const names = await page.locator('input').evaluateAll((els) => els.map((e) => e.value).filter((v) => v && v.length > 2 && v.length < 80));
      console.log('PHOTO TRIP FORM values:', names.slice(0, 30).join(' | '));
      await page.screenshot({ path: `out/photo-trip-form.jpg`, type: 'jpeg', quality: 60, fullPage: true });
    } catch (e) {
      console.log('photo trip test failed:', e.message.split('\n')[0]);
    }

    // Inside the planned trip: Plan and Ideas tabs
    await page.goto(SITE + '/sandbox', { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await page.getByText('Greece 2027').first().click().catch(() => {});
    await page.waitForTimeout(800);
    await page.screenshot({ path: `out/sandbox-trip-plan.jpg`, type: 'jpeg', quality: 60, fullPage: true });
    await page.getByRole('tab', { name: /Ideas/ }).click().catch(() => {});
    await page.waitForTimeout(500);
    await page.screenshot({ path: `out/sandbox-trip-ideas.jpg`, type: 'jpeg', quality: 60, fullPage: true });
    await page.getByRole('tab', { name: /Feedback/ }).click().catch(() => {});
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `out/sandbox-trip-feedback.jpg`, type: 'jpeg', quality: 60, fullPage: true });

    // The add-trip form with a country and city filled in, if the controls are there
    await page.goto(SITE + '/trips/new', { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(1500);
    const countrySel = page.locator('select').filter({ hasText: 'Select a country' }).first();
    if (await countrySel.count()) {
      await countrySel.selectOption({ label: 'Greece' }).catch(() => {});
      await page.waitForTimeout(800);
    }
    await page.selectOption('#trip-month', '03').catch(() => {});
    await page.selectOption('#trip-year', '2022').catch(() => {});
    await page.fill('#trip-days', '7').catch(() => {});
    await page.locator('#trip-days').scrollIntoViewIfNeeded().catch(() => {});
    await page.screenshot({ path: `out/new-trip-when.jpg`, type: 'jpeg', quality: 70 });
    const anyCountry = page.locator('select').filter({ hasText: 'Choose a country' }).first();
    if (await anyCountry.count()) {
      await anyCountry.selectOption({ label: 'Canada' }).catch(() => {});
      await page.waitForTimeout(800);
      await page.selectOption('#state-Canada', 'Newfoundland and Labrador').catch(() => {});
      await page.waitForTimeout(400);
      await page.locator('#state-Canada').scrollIntoViewIfNeeded().catch(() => {});
      await page.screenshot({ path: `out/new-trip-province.jpg`, type: 'jpeg', quality: 70 });
      const opts = await page.locator('#state-Canada').locator('xpath=ancestor::div[2]').locator('select').nth(1).locator('option').allTextContents().catch(() => []);
      console.log('city list for Newfoundland:', opts.slice(0, 8).join(' | '));
      await page.selectOption('#trip-area-Canada', 'Canadian Rockies').catch(() => {});
      await page.waitForTimeout(600);
      const opts2 = await page.locator('#state-Canada').locator('xpath=ancestor::div[2]').locator('select').nth(1).locator('option').allTextContents().catch(() => []);
      console.log('city list with Canadian Rockies chosen:', opts2.slice(0, 8).join(' | '));
      console.log('title hint:', (await page.locator('text=Your trip will be listed as').first().textContent().catch(() => '')) || '');
      await page.locator('[data-tour="trip-info"]').scrollIntoViewIfNeeded().catch(() => {});
      await page.screenshot({ path: `out/new-trip-info.jpg`, type: 'jpeg', quality: 70, fullPage: true });
      await page.screenshot({ path: `out/new-trip-area.jpg`, type: 'jpeg', quality: 70 });
    }
    await page.screenshot({ path: `out/new-trip-filled.jpg`, type: 'jpeg', quality: 60, fullPage: true });

    // Two stays in one city (rentals need no Google search)
    try {
      await page.goto(SITE + '/trips/new', { waitUntil: 'networkidle', timeout: 60000 });
      await page.waitForTimeout(1200);
      await page.locator('select').filter({ hasText: 'Choose a country' }).first().selectOption({ label: 'Canada' });
      await page.waitForTimeout(600);
      const row = page.locator('#state-Canada').locator('xpath=ancestor::div[2]');
      await row.locator('select').nth(1).selectOption({ label: 'Toronto' }).catch(async () => {
        await row.locator('select').nth(1).selectOption({ index: 2 });
      });
      await row.locator('select').nth(2).selectOption('2');
      console.log('step: city chosen =', await row.locator('select').nth(1).inputValue(), 'days =', await row.locator('select').nth(2).inputValue());
      await page.getByRole('button', { name: '+ Add city' }).click({ timeout: 8000 });
      console.log('step: city added');
      await page.waitForTimeout(800);
      for (const name of ['Test rental one', 'Test rental two']) {
        const add = page.getByRole('button', { name: /Add (another )?hotel or rental/ }).first();
        await add.click({ timeout: 8000 });
        console.log('step: add stay opened');
        await page.waitForTimeout(300);
        await page.getByRole('button', { name: /Rental \(Airbnb/ }).first().click({ timeout: 8000 });
        console.log('step: rental tab');
        const ph = await page.locator('input[placeholder]').evaluateAll((els) => els.map((e) => e.getAttribute('placeholder')).filter((x) => /rental|name|Airbnb/i.test(x || '')));
        console.log('step: placeholders', ph.slice(0, 4).join(' | '));
        await page.getByPlaceholder(/name/i).first().fill(name).catch(() => {});
        await page.getByRole('button', { name: 'Save', exact: true }).first().click({ timeout: 8000 });
        console.log('step: saved', name);
        await page.waitForTimeout(500);
      }
      const stays = await page.locator('text=/^Stay [0-9]$/').count();
      const names = await page.locator('input[value^="Test rental"]').count();
      console.log(`two stays test: ${stays} stay labels, ${names} stays with names`);
      await page.locator('text=Where we stayed').first().scrollIntoViewIfNeeded().catch(() => {});
      await page.screenshot({ path: `out/two-stays.jpg`, type: 'jpeg', quality: 70 });
    } catch (e) {
      console.log('two stays test failed:', e.message.split('\n')[0]);
      await page.screenshot({ path: `out/two-stays-failed.jpg`, type: 'jpeg', quality: 70 }).catch(() => {});
    }
  } catch (e) {
    console.log('signed-in screenshots skipped:', e.message);
  }

  // Desktop shots (1280 wide, top of page only) for the bloggers' page and outreach email
  // The welcome box for a first-time visitor, on a phone and on a computer
  for (const [name, opts] of [['welcome-phone', { ...devices['iPhone 13'] }], ['welcome-desk', { viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 }]]) {
    const c = await browser.newContext(opts);
    const p = await c.newPage();
    await p.goto(SITE + '/', { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
    await p.waitForTimeout(7000);
    console.log(`${name}: box ${await p.locator('aside[aria-label="Welcome to tripshare"]').count() ? 'shown' : 'NOT shown'}`);
    await p.screenshot({ path: `out/${name}.jpg`, type: 'jpeg', quality: 80 });
    await c.close();
  }

  const desk = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 });
  await desk.addInitScript(() => { try { localStorage.setItem('ts_welcome_seen', '1'); } catch {} });
  const dp = await desk.newPage();
  for (const [name, path] of [['desk-home', '/'], ...(multi ? [['desk-trip', `/trips/${multi.id}`]] : []), ['desk-destination', '/destinations/belize'], ['desk-destinations', '/destinations'], ['desk-creators', '/creators'], ['desk-email', '/outreach/email']]) {
    await dp.goto(SITE + path, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
    await dp.waitForTimeout(2500);
    await dp.screenshot({ path: `out/${name}.jpg`, type: 'jpeg', quality: 80 });
    // a second, scrolled view of the trip page (the day-by-day part)
    if (name === 'desk-trip') {
      await dp.evaluate(() => window.scrollTo(0, 1100));
      await dp.waitForTimeout(800);
      await dp.screenshot({ path: `out/desk-trip-days.jpg`, type: 'jpeg', quality: 80 });
    }
  }
  await desk.close();

  // Instagram images: a trip with one of its own lines, and a fixed "share your trip" card
  for (const [name, url] of [
    ['ig-quote', `${SITE}/og/ig/cmwa1ao180001l0nqmrrkj8jg.png?q=${encodeURIComponent('Condesa is now my favorite neighborhood in the world!')}`],
    ['ig-plain', `${SITE}/og/ig/cmwjihgbl000ll0tpfavu7l9h.png`],
    ['ig-badquote', `${SITE}/og/ig/cmwa1ao180001l0nqmrrkj8jg.png?q=${encodeURIComponent('words not in the trip')}`],
    ['ask-been', `${SITE}/og/ask/been-somewhere.png`],
    // Images for the Buffer drafts (name, trip id, quote, url)
    ...JSON.parse(require('fs').readFileSync(require('path').join(process.env.GITHUB_WORKSPACE || '.', '.github/screens/ig-posts.json'), 'utf8')).map((p) => [`post-${p[0]}`, p[3].replace('https://tripshare.org', SITE)]),
  ]) {
    try {
      const r = await fetch(url);
      console.log(name, r.status, r.headers.get('content-type'));
      if (r.ok) require('fs').writeFileSync(`out/${name}.png`, Buffer.from(await r.arrayBuffer()));
    } catch (e) { console.log(name, 'failed', e.message); }
  }

  // The trip's share card and Pinterest pin images
  if (multi) {
    for (const [name, q] of [['og-card', ''], ['og-pin', '?f=pin'], ['og-card-single', '']]) {
      const id = name === 'og-card-single' && single ? single.id : multi.id;
      try {
        const r = await fetch(`${SITE}/og/trip/${id}${q}`);
        console.log(name, r.status, r.headers.get('content-type'));
        if (r.ok) require('fs').writeFileSync(`out/${name}.png`, Buffer.from(await r.arrayBuffer()));
      } catch (e) { console.log(name, 'failed', e.message); }
    }
  }

  await browser.close();
})();
