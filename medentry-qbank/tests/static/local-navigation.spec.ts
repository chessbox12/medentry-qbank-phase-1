import { expect, test } from '@playwright/test';
import { pearsonUrls } from '../pearson-check.js';

const base='/medentry-qbank-phase-1';
const routes=['/','/profile/settings','/ucat/chatbot','/ucat/calendar','/ucat/learn','/ucat/skill-trainers',
  '/ucat/qbank/practice/subtest','/ucat/qbank/subtest-mocks','/ucat/qbank/full-exam-mocks','/ucat/qbank/history',
  '/ucat/analytics/performance','/ucat/analytics/error-log','/community','/teaching/classes/bookings',
  '/teaching/workshop/bookings','/teaching/simulated-exam','/tutoring','/interviews',
  '/interviews/interview-curriculum','/interviews/interview-practice-bank','/interviews/live-events',
  '/interviews/interview-tutoring','/university-admission/new-guide','/university-admission/work-experience',
  '/university-admission/extra-experiences','/orientation','/contact-us','/walkthrough-videos','/platform-updates'];

test('only the four official Pearson mocks link outside the application on desktop and mobile',async({page})=>{
  test.setTimeout(120000);
  const requests:string[]=[];
  await page.route(/https?:\/\/([^/]+\.)?medentry\.[^/]+\//i,route=>{
    requests.push('external provider request');
    return route.abort();
  });
  for(const width of [1280,390]){
    await page.setViewportSize({width,height:844});
    for(const path of routes)await test.step(path+' '+width,async()=>{
      await page.goto(base+path);
      await expect(page.getByRole('main')).toBeVisible();
      await expect(page).toHaveURL(base+path);
      await expect(page.locator('main')).not.toHaveText('');
      const fullMocks = path === '/ucat/qbank/full-exam-mocks';
      if (fullMocks) await expect(page.locator('.vue-row a')).toHaveCount(4);
      expect(await page.evaluate(()=>[...document.links].filter(a=>!a.hasAttribute('download') &&
        (a.origin!==location.origin || !a.pathname.startsWith('/medentry-qbank-phase-1/'))).map(a=>a.href)))
        .toEqual(fullMocks ? pearsonUrls : []);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    });
  }
  expect(requests).toEqual([]);
});

test('settings affect practice, mock metrics and sign out without using a mock',async({page})=>{
  await page.goto(base+'/profile/settings');
  await page.getByRole('tab',{name:'Online Platform Options'}).press('ArrowRight');
  const hide=page.getByRole('switch',{name:/Hide Percentile/});
  await hide.check();
  await page.getByLabel('Extra time for timed practice').selectOption('1.25');
  await page.reload();
  await page.getByRole('tab',{name:'UCAT Practice Mocks'}).click();
  await expect(hide).toBeChecked();
  await page.getByRole('link',{name:'View full mocks'}).click();
  await expect(page.getByRole('button',{name:'Raw Score',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Scaled Score',exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'About Full Diagnostic Mock',exact:true}).click();
  await expect(page.getByRole('dialog')).toContainText('no verified question set');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goto(base+'/ucat/qbank/practice/subtest');
  await page.setViewportSize({width:390,height:844});
  const preferences = page.getByRole('button', {name:'Practice options'});
  await expect(preferences).toHaveAttribute('aria-expanded', 'false');
  await preferences.click();
  const adapt=page.getByRole('checkbox',{name:'Power Up with AI'});
  await adapt.check();
  await page.getByRole('button',{name:/^Verbal Reasoning/}).click();
  await expect(page.getByText('Standard level until your first completed set.')).toBeVisible();
  await page.getByRole('button',{name:'T/F/CT',exact:true}).click();
  await expect(page.getByRole('button',{name:/2 mins, 30 seconds — 4 Questions/})).toBeVisible();
  await page.getByRole('checkbox',{name:'Retry incorrect'}).check();
  await expect(adapt).not.toBeChecked();
  await page.keyboard.press('Escape');
  await expect(preferences).toBeFocused();
  await expect(preferences).toHaveText('Retry on');
  await page.getByRole('button',{name:'Account menu'}).click();
  await page.getByRole('menuitem',{name:'Log out'}).click();
  await expect(page.getByRole('heading',{name:'Session ended'})).toBeVisible();
  await page.goto(base+'/profile/settings');
  await expect(page).toHaveURL(base+'/signed-out');
  await page.getByRole('link',{name:'Return to study'}).click();
  await expect(page).toHaveURL(base+'/');
});

test('performance carries only filter names into local study guidance',async({page})=>{
  await page.goto(base+'/ucat/analytics/performance');
  await page.getByRole('tab',{name:'DM',exact:true}).click();
  await page.getByRole('button',{name:'7 D',exact:true}).click();
  await page.getByRole('link',{name:'ASK MAI'}).click();
  await expect(page.getByRole('log')).toContainText('DM · Last 7 days');
  await expect(page.getByRole('log')).toContainText('No completed questions');
  await page.getByRole('button',{name:'Chat options'}).click();
  await page.getByRole('menuitem',{name:'Clear the chat'}).click();
  await expect(page.getByRole('log')).toContainText('Local UCAT study guide');
});

test('phone account navigation preserves UCAT details, study group edits and local session access', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + '/profile/settings');
  const sections = page.getByRole('button', { name: 'Sections', exact: true });
  const nav = page.getByRole('navigation', { name: 'My Account' });
  await expect(nav).toBeHidden();
  await page.getByLabel('Skill Level').selectOption('Advanced');
  await page.getByLabel('Learning preference').selectOption('Practice');
  await page.getByLabel('Rural/non-rural').selectOption('Non-rural');
  await page.reload();
  await expect(page.getByLabel('Rural/non-rural')).toHaveValue('Non-rural');
  await sections.click();
  await nav.getByRole('link', { name: 'Personal Info' }).click();
  await expect(page.getByLabel('Skill Level')).toHaveValue('Advanced');
  await expect(page.getByLabel('Learning preference')).toHaveValue('Practice');
  await sections.click();
  await nav.getByRole('link', { name: 'My Group' }).click();
  await page.getByLabel('Study group name').fill('Study partners');
  await page.getByLabel('Shared study goal').fill('Two sessions per week');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.reload();
  await expect(page.getByLabel('Shared study goal')).toHaveValue('Two sessions per week');
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(sections).toBeHidden();
  await nav.getByRole('link', { name: 'Session & privacy' }).click();
  await page.getByRole('link', { name: 'End this session' }).click();
  await expect(page).toHaveURL(base + '/signed-out');
  await page.getByRole('link', { name: 'Return to study' }).click();
  await expect(page).toHaveURL(base + '/');
});
