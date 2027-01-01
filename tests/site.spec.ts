import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdirSync } from 'node:fs';

const routes = [
  ['home', '/'],
  ['about', '/about/'],
  ['projects', '/projects/'],
  ['project-recovery', '/projects/critical-element-recovery/'],
  ['project-co2', '/projects/electrochemical-co2-plasmas/'],
  ['project-hydrogen', '/projects/fuel-cells-electrolysers-hydrogen/'],
  ['project-diamond', '/projects/electron-transparent-diamond/'],
  ['project-2d-materials', '/projects/2d-materials-semiconductors/'],
  ['project-functional-materials', '/projects/functional-materials-synthesis/'],
  ['project-sodium', '/projects/sodium-battery-scale-up/'],
  ['project-chemistry', '/projects/high-throughput-chemistry/'],
  ['project-python', '/projects/research-budget-python-tool/'],
  ['project-outreach', '/projects/materials-science-public-engagement/'],
  ['publications', '/publications/'],
  ['news', '/news/'],
  ['article-co2', '/news/electrochemical-co2-plasmas-publication/'],
  ['article-chicago', '/news/ecs-chicago-co2-plasmas/'],
  ['article-axa', '/news/axa-research-fellowship-nottingham/'],
  ['article-vancouver', '/news/invited-ecs-vancouver-electrodeposition/'],
  ['article-diamond', '/news/royal-society-diamond-outreach/'],
  ['gallery', '/gallery/'],
  ['contact', '/contact/'],
] as const;
const mainRoutes = routes.filter(([name]) => !name.startsWith('project-') && !name.startsWith('article-'));

async function open(page: Page, route: string) {
  await page.goto(route, { waitUntil: 'networkidle' });
  await expect(page.locator('main')).toBeVisible();
}

test('every route renders without console errors or failed assets', async ({ page }) => {
  mkdirSync('.verification/pages', { recursive: true });
  const errors: string[] = [];
  const failures: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => { if (response.status() >= 400) failures.push(`${response.status()} ${response.url()}`); });
  for (const [name, route] of routes) {
    await open(page, route);
    await expect(page.locator('h1').first()).toBeVisible();
    await page.screenshot({ path: `.verification/pages/${name}.png`, fullPage: true });
  }
  const response = await page.goto('/404.html', { waitUntil: 'networkidle' });
  expect([200, 404]).toContain(response?.status());
  await expect(page.getByRole('heading', { name: 'This page is outside the portfolio.' })).toBeVisible();
  await page.screenshot({ path: '.verification/pages/404.png', fullPage: true });
  expect(errors).toEqual([]);
  expect(failures).toEqual([]);
});

test('main pages meet WCAG 2.1 automated accessibility checks', async ({ page }) => {
  for (const [, route] of mainRoutes) {
    await open(page, route);
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(results.violations, `Accessibility violations on ${route}`).toEqual([]);
  }
  await open(page, '/');
  await page.locator('#theme-toggle').click();
  const darkResults = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(darkResults.violations, 'Accessibility violations in dark mode').toEqual([]);
});

test('desktop navigation and main CTA reach their destinations', async ({ page }) => {
  const navigation = [
    ['Home', '/'], ['About', '/about/'], ['Projects', '/projects/'], ['Publications', '/publications/'],
    ['News', '/news/'], ['Gallery', '/gallery/'], ['Contact', '/contact/'],
  ];
  for (const [name, destination] of navigation) {
    await open(page, '/');
    await page.locator('#primary-navigation').getByRole('link', { name, exact: true }).click();
    await expect(page).toHaveURL(`http://127.0.0.1:7100${destination}`);
  }
  await open(page, '/');
  await page.getByRole('link', { name: 'Explore selected work' }).click();
  await expect(page).toHaveURL(/\/projects\/$/);
});

test('mobile navigation opens, closes, and navigates', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page, '/');
  await page.locator('#nav-toggle').click();
  await expect(page.locator('#nav-toggle')).toHaveAttribute('aria-expanded', 'true');
  await page.locator('#primary-navigation').getByRole('link', { name: 'About', exact: true }).click();
  await expect(page).toHaveURL(/\/about\/$/);
  await expect(page.locator('#nav-toggle')).toHaveAttribute('aria-expanded', 'false');
});

test('theme selection persists after reload', async ({ page }) => {
  await open(page, '/');
  const initial = await page.locator('html').getAttribute('data-theme');
  await page.locator('#theme-toggle').click();
  const changed = initial === 'dark' ? 'light' : 'dark';
  await expect(page.locator('html')).toHaveAttribute('data-theme', changed);
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', changed);
});

test('site search finds and opens a project', async ({ page }) => {
  await open(page, '/');
  await page.keyboard.press('Control+k');
  await expect(page.locator('#site-search')).toBeVisible();
  await page.locator('#site-search-input').fill('critical element');
  await expect(page.locator('#search-status')).toContainText('result');
  await page.locator('.search-result-title', { hasText: 'Critical & Rare Earth Element Recovery' }).click();
  await expect(page).toHaveURL(/\/projects\/critical-element-recovery\/$/);
});

test('hydrogen project links to both related publications', async ({ page }) => {
  await open(page, '/projects/fuel-cells-electrolysers-hydrogen/');
  const links = page.locator('.article-body a[href^="https://doi.org/"]');
  await expect(links).toHaveCount(2);
  await expect(links.nth(0)).toHaveAttribute('href', 'https://doi.org/10.1002/smll.202205885');
  await expect(links.nth(1)).toHaveAttribute('href', 'https://doi.org/10.1021/acscatal.7b02701');
});

test('AXA sponsor appears only on the recycling project', async ({ page }) => {
  await open(page, '/projects/critical-element-recovery/');
  const sponsor = page.locator('.project-sponsor');
  await expect(sponsor).toHaveCount(1);
  await expect(sponsor).toContainText('Sponsored by');
  const logo = sponsor.getByRole('img', { name: 'AXA Research Fund' });
  await expect(logo).toBeVisible();
  expect(await logo.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth === 2362 && image.naturalHeight === 831)).toBe(true);
  await page.screenshot({ path: '.verification/sponsor-desktop.png', fullPage: true });

  await page.setViewportSize({ width: 375, height: 812 });
  await open(page, '/projects/critical-element-recovery/');
  await expect(logo).toBeVisible();
  const dimensions = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, viewport: window.innerWidth }));
  expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.viewport + 1);
  await page.screenshot({ path: '.verification/sponsor-mobile.png', fullPage: true });

  await open(page, '/projects/electrochemical-co2-plasmas/');
  await expect(page.locator('.project-sponsor')).toHaveCount(0);
});

test('project and publication filters and citation copying work', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page, '/projects/');
  await page.getByRole('button', { name: 'Data Science', exact: true }).click();
  await expect(page.locator('[data-filter-item]:visible')).toHaveCount(1);
  await expect(page.locator('[data-result-count]')).toHaveText('1 item shown');
  await page.getByRole('searchbox', { name: 'Search projects' }).fill('not-a-real-project');
  await expect(page.locator('[data-filter-empty]')).toBeVisible();

  await open(page, '/publications/');
  await page.getByRole('button', { name: 'Thesis', exact: true }).click();
  await expect(page.locator('[data-filter-item]:visible')).toHaveCount(1);
  await page.getByRole('button', { name: 'Copy citation' }).click();
  await expect(page.locator('.copy-status:visible')).toHaveText('Citation copied.');
});

test('gallery lightbox opens and closes with Escape', async ({ page }) => {
  await open(page, '/gallery/');
  await page.getByRole('button', { name: 'Enlarge Plasma electrochemistry image' }).click();
  await expect(page.locator('#gallery-lightbox')).toBeVisible();
  await expect(page.locator('#lightbox-title')).toHaveText('Plasma electrochemistry');
  await page.keyboard.press('Escape');
  await expect(page.locator('#gallery-lightbox')).not.toBeVisible();
});

test('contact form hides email addresses and sends validated enquiries', async ({ page }) => {
  await open(page, '/contact/');
  await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText(/haytham\.husseinem@gmail\.com|hemaihussein@gmail\.com/i);
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.locator('#name-error')).not.toBeEmpty();

  let submittedUrl = '';
  let submittedBody = '';
  await page.route('https://formsubmit.co/ajax/*', async (route) => {
    submittedUrl = route.request().url();
    submittedBody = route.request().postData() || '';
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: 'true' }) });
  });
  await page.locator('#contact-name').fill('Test Visitor');
  await page.locator('#contact-email-input').fill('visitor@example.com');
  await page.locator('#contact-subject').fill('Research enquiry');
  await page.locator('#contact-message').fill('I would like to discuss a potential research collaboration.');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.locator('#form-status')).toHaveAttribute('data-state', 'success');
  await expect(page.locator('#form-status-text')).toContainText('submitted successfully');
  expect(submittedUrl).toBe('https://formsubmit.co/ajax/hemaihussein@gmail.com');
  expect(submittedBody).toContain('Website enquiry: Research enquiry');
  expect(submittedBody).toContain('I would like to discuss a potential research collaboration.');
  await expect(page.locator('#contact-name')).toHaveValue('');

  await page.unroute('https://formsubmit.co/ajax/*');
  await page.route('https://formsubmit.co/ajax/*', async (route) => {
    await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ success: 'false' }) });
  });
  await page.locator('#contact-name').fill('Test Visitor');
  await page.locator('#contact-email-input').fill('visitor@example.com');
  await page.locator('#contact-subject').fill('Research enquiry');
  await page.locator('#contact-message').fill('I would like to discuss a potential research collaboration.');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.locator('#form-status')).toHaveAttribute('data-state', 'error');
  await expect(page.locator('#form-status-text')).toContainText('could not be sent');
});

test('what is electrochemistry tutorial has protected lazy-loading media', async ({ page, request }) => {
  mkdirSync('.verification/tutorials', { recursive: true });
  await open(page, '/tutorials/');
  const tutorial = page.locator('#what-is-electrochemistry');
  await expect(tutorial).toBeVisible();
  await expect(tutorial.getByRole('heading', { name: 'What Is Electrochemistry?' })).toBeVisible();
  await expect(tutorial).toContainText('09:19');
  await expect(tutorial).toContainText('1080p Full HD · MP4');
  const video = tutorial.locator('video');
  await expect(video).toHaveAttribute('preload', 'none');
  await expect(video).toHaveAttribute('controlslist', 'nodownload');
  await expect(video).toHaveAttribute('poster', '/images/tutorials/what-is-electrochemistry.webp');
  await expect(video.locator('source')).toHaveAttribute('src', '/videos/what-is-electrochemistry.mp4');
  expect((await request.head('/videos/what-is-electrochemistry.mp4')).status()).toBe(200);
  expect((await request.head('/images/tutorials/what-is-electrochemistry.webp')).status()).toBe(200);
  await tutorial.scrollIntoViewIfNeeded();
  await page.screenshot({ path: '.verification/tutorials/what-is-electrochemistry-desktop.png', fullPage: true });

  await page.setViewportSize({ width: 375, height: 812 });
  await open(page, '/tutorials/');
  await expect(tutorial).toBeVisible();
  const dimensions = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, viewport: window.innerWidth }));
  expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.viewport + 1);
  await page.screenshot({ path: '.verification/tutorials/what-is-electrochemistry-mobile.png', fullPage: true });
});

const newElectrochemistryLessons = [
  { slug: 'anodes-and-cathodes', title: 'Anodes and Cathodes', duration: '07:49' },
  { slug: 'galvanic-vs-electrolytic', title: 'Galvanic vs Electrolytic Cells', duration: '06:48' },
  { slug: 'electrode-potential', title: 'Electrode Potential', duration: '05:27' },
  { slug: 'reference-electrodes', title: 'Reference Electrodes', duration: '05:35' },
  { slug: 'electrochemical-experiments', title: 'Electrochemical Experiments', duration: '05:25' },
  { slug: 'electrochemical-potential', title: 'Electrochemical Potential', duration: '07:09' },
  { slug: 'cell-potential', title: 'Cell Potential', duration: '05:55' },
  { slug: 'standard-potentials', title: 'Standard Potentials', duration: '05:20' },
  { slug: 'nernst-equation', title: 'The Nernst Equation', duration: '06:57' },
] as const;

test('new electrochemistry lessons have protected lazy-loading media', async ({ page, request }) => {
  mkdirSync('.verification/tutorials', { recursive: true });
  await open(page, '/tutorials/');
  for (const lesson of newElectrochemistryLessons) {
    const tutorial = page.locator(`#${lesson.slug}`);
    await expect(tutorial).toBeVisible();
    await expect(tutorial.getByRole('heading', { name: lesson.title, exact: true })).toBeVisible();
    await expect(tutorial).toContainText(lesson.duration);
    await expect(tutorial).toContainText('1080p Full HD · MP4');
    const video = tutorial.locator('video');
    await expect(video).toHaveAttribute('preload', 'none');
    await expect(video).toHaveAttribute('controlslist', 'nodownload');
    await expect(video).toHaveAttribute('poster', `/images/tutorials/${lesson.slug}.webp`);
    await expect(video.locator('source')).toHaveAttribute('src', `/videos/${lesson.slug}.mp4`);
    expect((await request.head(`/videos/${lesson.slug}.mp4`)).status()).toBe(200);
    expect((await request.head(`/images/tutorials/${lesson.slug}.webp`)).status()).toBe(200);
    await tutorial.scrollIntoViewIfNeeded();
  }
  await page.screenshot({ path: '.verification/tutorials/electrochemistry-lessons-desktop.png', fullPage: true });

  await page.setViewportSize({ width: 375, height: 812 });
  await open(page, '/tutorials/');
  const dimensions = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, viewport: window.innerWidth }));
  expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.viewport + 1);
  await page.screenshot({ path: '.verification/tutorials/electrochemistry-lessons-mobile.png', fullPage: true });
});

const doubleLayerLessons = [
  { slug: 'electrode-surface', title: 'The Electrode Surface', duration: '06:14' },
  { slug: 'electrical-double-layer', title: 'The Electrical Double Layer', duration: '06:41' },
  { slug: 'helmholtz-model', title: 'The Helmholtz Model', duration: '07:47' },
  { slug: 'gouy-chapman-model', title: 'The Gouy–Chapman Model', duration: '07:18' },
  { slug: 'stern-model', title: 'The Stern Model', duration: '06:20' },
  { slug: 'helmholtz-planes', title: 'Helmholtz Planes', duration: '05:07' },
  { slug: 'specific-adsorption', title: 'Specific Adsorption', duration: '06:01' },
  { slug: 'double-layer-capacitance', title: 'Double-Layer Capacitance', duration: '06:29' },
  { slug: 'potential-across-double-layer', title: 'Potential Across the Double Layer', duration: '06:43' },
  { slug: 'modern-double-layer-theory', title: 'Modern Double-Layer Theory', duration: '07:11' },
] as const;

test('double-layer lessons have protected lazy-loading media', async ({ page, request }) => {
  mkdirSync('.verification/tutorials', { recursive: true });
  await open(page, '/tutorials/');
  for (const lesson of doubleLayerLessons) {
    const tutorial = page.locator(`#${lesson.slug}`);
    await expect(tutorial).toBeVisible();
    await expect(tutorial.getByRole('heading', { name: lesson.title, exact: true })).toBeVisible();
    await expect(tutorial).toContainText(lesson.duration);
    await expect(tutorial).toContainText('1080p Full HD · MP4');
    const video = tutorial.locator('video');
    await expect(video).toHaveAttribute('preload', 'none');
    await expect(video).toHaveAttribute('controlslist', 'nodownload');
    await expect(video).toHaveAttribute('poster', `/images/tutorials/${lesson.slug}.webp`);
    await expect(video.locator('source')).toHaveAttribute('src', `/videos/${lesson.slug}.mp4`);
    expect((await request.head(`/videos/${lesson.slug}.mp4`)).status()).toBe(200);
    expect((await request.head(`/images/tutorials/${lesson.slug}.webp`)).status()).toBe(200);
    await tutorial.scrollIntoViewIfNeeded();
  }
  const desktopDimensions = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, viewport: window.innerWidth }));
  expect(desktopDimensions.scroll).toBeLessThanOrEqual(desktopDimensions.viewport + 1);
  await page.locator('#electrode-surface').scrollIntoViewIfNeeded();
  await page.screenshot({ path: '.verification/tutorials/double-layer-lessons-desktop.png', fullPage: false });

  await page.setViewportSize({ width: 375, height: 812 });
  await open(page, '/tutorials/');
  const mobileDimensions = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, viewport: window.innerWidth }));
  expect(mobileDimensions.scroll).toBeLessThanOrEqual(mobileDimensions.viewport + 1);
  await page.locator('#electrode-surface').scrollIntoViewIfNeeded();
  await page.screenshot({ path: '.verification/tutorials/double-layer-lessons-mobile.png', fullPage: false });
});

const kineticsAndTransportLessons = [
  { slug: 'electron-transfer', title: 'Electron Transfer', duration: '06:34' },
  { slug: 'overpotential', title: 'Overpotential', duration: '06:38' },
  { slug: 'butler-volmer-equation', title: 'The Butler–Volmer Equation', duration: '06:53' },
  { slug: 'exchange-current-density', title: 'Exchange Current Density', duration: '07:09' },
  { slug: 'charge-transfer-coefficients', title: 'Charge Transfer Coefficients', duration: '06:11' },
  { slug: 'tafel-equations', title: 'Tafel Equations', duration: '06:11' },
  { slug: 'reversible-irreversible-reactions', title: 'Reversible and Irreversible Reactions', duration: '05:58' },
  { slug: 'marcus-theory', title: 'Marcus Theory', duration: '06:37' },
  { slug: 'coupled-reactions', title: 'Coupled Reactions', duration: '06:22' },
  { slug: 'kinetic-limitations', title: 'Kinetic Limitations', duration: '06:34' },
  { slug: 'diffusion-migration-convection', title: 'Diffusion, Migration and Convection', duration: '06:20' },
  { slug: 'ficks-first-law', title: 'Fick’s First Law', duration: '06:01' },
  { slug: 'ficks-second-law', title: 'Fick’s Second Law', duration: '06:47' },
  { slug: 'nernst-planck-equation', title: 'The Nernst–Planck Equation', duration: '06:12' },
  { slug: 'diffusion-layers', title: 'Diffusion Layers', duration: '05:23' },
  { slug: 'concentration-polarisation', title: 'Concentration Polarisation', duration: '05:39' },
  { slug: 'limiting-current', title: 'Limiting Current', duration: '05:49' },
  { slug: 'rotating-disk-electrodes', title: 'Rotating Disk Electrodes', duration: '05:26' },
  { slug: 'rotating-ring-disk-electrodes', title: 'Rotating Ring-Disk Electrodes', duration: '05:53' },
  { slug: 'coupled-transport-kinetics', title: 'Coupled Transport and Kinetics', duration: '05:53' },
] as const;

test('electrode kinetics and mass-transport lessons have protected lazy-loading media', async ({ page, request }) => {
  mkdirSync('.verification/tutorials', { recursive: true });
  await open(page, '/tutorials/');
  for (const lesson of kineticsAndTransportLessons) {
    const tutorial = page.locator(`#${lesson.slug}`);
    await expect(tutorial).toBeVisible();
    await expect(tutorial.getByRole('heading', { name: lesson.title, exact: true })).toBeVisible();
    await expect(tutorial).toContainText(lesson.duration);
    await expect(tutorial).toContainText('1080p Full HD · MP4');
    const video = tutorial.locator('video');
    await expect(video).toHaveAttribute('preload', 'none');
    await expect(video).toHaveAttribute('controlslist', 'nodownload');
    await expect(video).toHaveAttribute('poster', `/images/tutorials/${lesson.slug}.webp`);
    await expect(video.locator('source')).toHaveAttribute('src', `/videos/${lesson.slug}.mp4`);
    expect((await request.head(`/videos/${lesson.slug}.mp4`)).status()).toBe(200);
    expect((await request.head(`/images/tutorials/${lesson.slug}.webp`)).status()).toBe(200);
  }
  const desktopDimensions = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, viewport: window.innerWidth }));
  expect(desktopDimensions.scroll).toBeLessThanOrEqual(desktopDimensions.viewport + 1);
  await page.locator('#electron-transfer').scrollIntoViewIfNeeded();
  await page.screenshot({ path: '.verification/tutorials/kinetics-transport-lessons-desktop.png', fullPage: false });

  await page.setViewportSize({ width: 375, height: 812 });
  await open(page, '/tutorials/');
  const mobileDimensions = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, viewport: window.innerWidth }));
  expect(mobileDimensions.scroll).toBeLessThanOrEqual(mobileDimensions.viewport + 1);
  await page.locator('#electron-transfer').scrollIntoViewIfNeeded();
  await page.screenshot({ path: '.verification/tutorials/kinetics-transport-lessons-mobile.png', fullPage: false });
});

test('CV page, PDF, and website links are unavailable', async ({ page }) => {
  await open(page, '/');
  await expect(page.getByRole('link', { name: /CV|Curriculum vitae/i })).toHaveCount(0);
  const pageResponse = await page.request.get('/cv/');
  expect(pageResponse.status()).toBe(404);
  const pdfResponse = await page.request.get('/cv/haytham-hussein-cv.pdf');
  expect(pdfResponse.status()).toBe(404);
});

test('responsive layouts do not overflow at required breakpoints', async ({ page }) => {
  mkdirSync('.verification/mobile', { recursive: true });
  mkdirSync('docs/mockups', { recursive: true });
  for (const width of [375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [, route] of mainRoutes) {
      await open(page, route);
      const dimensions = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, viewport: window.innerWidth }));
      expect(dimensions.scroll, `${route} overflows at ${width}px`).toBeLessThanOrEqual(dimensions.viewport + 1);
    }
  }
  for (const [name, route] of mainRoutes) {
    await page.setViewportSize({ width: 375, height: 812 });
    await open(page, route);
    await page.screenshot({ path: `.verification/mobile/${name}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await open(page, '/');
  await page.screenshot({ path: 'docs/mockups/home-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page, '/');
  await page.screenshot({ path: 'docs/mockups/home-mobile.png', fullPage: true });
});

test('home page stays within the static performance budget', async ({ page }) => {
  await open(page, '/');
  const metrics = await page.evaluate(() => {
    const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
    return {
      requests: resources.length + 1,
      bytes: resources.reduce((total, entry) => total + entry.encodedBodySize, 0) + navigation.encodedBodySize,
    };
  });
  console.log(`Home page: ${metrics.requests} requests, ${Math.round(metrics.bytes / 1024)} KiB transferred`);
  expect(metrics.requests).toBeLessThan(45);
  expect(metrics.bytes).toBeLessThan(1_500_000);
});
