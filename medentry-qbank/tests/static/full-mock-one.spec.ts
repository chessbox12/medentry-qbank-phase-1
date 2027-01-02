import { createHash } from 'node:crypto';
import { expect, test, type BrowserContext } from '@playwright/test';

const sections = ['VR','DM','QR','SJT'], sizes = [44,35,36,69]
export function sample(){
  const rows: Record<string, unknown>[] = []
  sections.forEach((section,s)=>{
    for(let i=1;i<=sizes[s];i++) {
      const renderer=(s===0&&i<=12)?'tfct':(s===1&&i<=12)?'yesno':(s===2&&i<=15)?'table':s===3?i<=65?'sjt':'sjt-statements':'single'
      const id='example-'+section+'-'+i
      const q: Record<string, any>={section,sectionNumber:i,id,groupId:s===0?'g'+Math.ceil(i/4):id,globalNumber:rows.length+1,renderer,assets:[],prompt:'Synthetic question '+i,explanation:'Practice explanation '+i}
      if(s===0)q.stimulus='Sample text '+q.groupId
      if (renderer==='table')q.table={columns:['Month','Total'],rows:[['April','4']],caption:'Table of counts'}
      if (['yesno','sjt-statements'].includes(renderer)) {
        const yes=renderer==='yesno'
        const labels=yes?['One','Two','Three','Four','Five']:['Most appropriate','Least appropriate']
        q.statements=labels.map((text,k)=>({id:'s'+(k+1),text,choices:yes?['Yes','No']:['First response','Second response','Third response']}))
        q.correct=Object.fromEntries(q.statements.map((x: any,j: number)=>[x.id,x.choices[j%2]]))
        q.statementExplanations=Object.fromEntries(q.statements.map((x: any)=>[x.id,'Reason for '+x.text]))
      }else{
        q.options=Array.from('ABCDE'.slice(0,s===2?5:renderer==='tfct'?3:4)).map(id=>({id,text:'Sample '+id}))
        q.correct='A'
        if(renderer==='sjt')q.optionCredit={A:1,B:0.5,C:0,D:0}
      }
      rows.push(q)
    }
  })
  return {rows,version:'synthetic-v1',media:{},oneHit:0.5,policy:'Synthetic test only. Partial credit applies.'}
}

const base = '/medentry-qbank-phase-1';
async function pinSample(context: BrowserContext) {
  const body = Buffer.from(JSON.stringify(sample()));
  const digest = createHash('sha256').update(body).digest('hex');
  // Pin a synthetic file in this isolated browser only. Keep the deployed
  // build unchanged and exercise the same byte verification on every reload.
  const source = (await import('node:fs')).readFileSync('src/fullMock/pack.ts','utf8');
  const pin = source.match(/fingerprint = '([a-f0-9]{64})'/)![1];
  await context.route('**/assets/*.js', async route => {
    const response = await route.fetch();
    await route.fulfill({response, body:(await response.text()).replaceAll(pin,digest)});
  });
  return body;
}

test('Full Mock 1 rejects unverified files, runs four sections and restores results privately', async ({ page }) => {
  test.setTimeout(60000);
  const body = await pinSample(page.context());
  const uploads: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', err => { errors.push(err.message); console.log('Mock browser error', err.message); });
  page.on('request', req => {
    if (req.method() !== 'GET' || req.url().includes('.ucat')) uploads.push(req.method());
  });
  const btn = (name: string) => page.getByRole('button',{name,exact:true});
  const link = (name: string) => page.getByRole('link',{name,exact:true});
  await page.goto(base+'/ucat/qbank/full-exam-mocks');
  await page.setViewportSize({width:390,height:844});
  await expect(link('Set up Full Mock 1')).toBeVisible();
  const unconnected=page.locator('.mock-row').filter({hasText:'#E15'});
  await expect(unconnected.getByRole('button',{name:'ATTEMPT'})).toHaveCount(0);
  await unconnected.getByRole('link',{name:'Set up this device for Full Mock 1'}).click();
  await expect(page).toHaveURL(/private\/full-1\/connect$/);
  const input = page.locator('input[type=file]');
  const file = (buffer: Buffer) => input.setInputFiles({name:'Mock-1.ucat',mimeType:'application/octet-stream',buffer});
  await file(Buffer.concat([body,Buffer.from(' ')]));
  await expect(page.getByRole('alert')).toContainText('does not match');
  await file(body);
  const row = page.locator('.mock-row.p1-row');
  await expect(row).toContainText('#E15');
  await expect(page.locator('.mock-row').filter({hasText:'#E15'})).toHaveCount(1);
  const attemptButton=row.getByRole('button',{name:'ATTEMPT',exact:true});
  await expect(attemptButton).toHaveCSS('height','50px');
  await expect(attemptButton).toHaveCSS('border-top-color','rgb(242, 71, 58)');
  const launchPath:string[]=[];
  const recordPath=()=>launchPath.push(new URL(page.url()).pathname);
  page.on('framenavigated',recordPath);
  await attemptButton.click();
  await expect(page.locator('.exam-status')).toContainText('1 of 44');
  await expect(page.locator('.exam-title')).toContainText('Verbal Reasoning');
  await expect(page.getByRole('timer')).toContainText('Time remaining');
  await expect(page.locator('.answer-pane h2')).toHaveText('Synthetic question 1');
  await expect(page).toHaveURL(/private\/full-1\/[a-f0-9-]{36}$/);
  const originalAttempt = page.url();
  page.off('framenavigated',recordPath);
  expect(launchPath).toEqual([new URL(originalAttempt).pathname]);
  await expect(page.locator('.exam-screen a[href^="http"]')).toHaveCount(0);
  await page.setViewportSize({width:1440,height:900});
  const mark = async (selector:string) => {
    await page.locator(selector).evaluate(pane=>{
      const range=document.createRange();
      range.selectNodeContents(pane);
      const selection=window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
    });
    await btn('Highlight').click();
  };
  const highlights = () => page.evaluate(()=>Array.from(CSS.highlights.get('mock-one-marker')??[],r=>r.toString()));
  await mark('.stimulus-pane');
  await mark('.answer-pane h2');
  await expect.poll(highlights).toEqual(['Sample text g1','Synthetic question 1']);
  await btn('Calculator').click();
  const calc=page.getByRole('dialog',{name:'Calculator'});
  for (const name of ['2','+','3','=']) await calc.getByRole('button',{name,exact:true}).click();
  await expect(calc.locator('output')).toContainText('5');
  await btn('Close calculator').click();
  await btn('Question timing').click();
  await btn('TIMING TRAINER').click();
  await btn('Time by question').click();
  await expect(page.getByRole('region',{name:'Time by question'})).toBeVisible();
  await btn('Close question tools').click();
  await page.locator('.option-row').first().click();
  await btn('Clear answer for this question').click();
  await expect(page.getByRole('radio').first()).not.toBeChecked();
  await page.locator('.option-row').first().click();
  await btn('Flag for review').click();
  await btn('Next').click();
  await expect.poll(highlights).toEqual(['Sample text g1']);
  await page.reload();
  await expect(page.locator('.exam-status')).toContainText('2 of 44');
  await expect.poll(highlights).toEqual(['Sample text g1']);
  await btn('Previous').click();
  await expect.poll(highlights).toEqual(['Sample text g1','Synthetic question 1']);
  await btn('Clear visible highlights').click();
  await expect.poll(highlights).toEqual([]);
  await mark('.stimulus-pane');
  await expect(page.getByRole('radio').first()).toBeChecked();
  await expect(btn('Flag for review')).toHaveAttribute('aria-pressed','true');
  await btn('Save and exit').click();
  await link('SAVE AND EXIT').click();
  await expect(row.getByRole('button',{name:'ATTEMPT'})).toHaveCount(0);
  await link('CONTINUE FULL MOCK 1').click();
  await expect(page).toHaveURL(originalAttempt);
  await expect(page.getByRole('radio').first()).toBeChecked();
  for (const s of sections) {
    if (s === 'DM') {
      for (const [i, key] of ['y','n','y','n','n'].entries()) {
        await page.locator('.yesno-target').nth(i).press(key);
      }
    }
    if (s === 'QR') {
      await expect(page.locator('.question-table')).toBeVisible();
      await page.locator('.option-row').first().click();
    }
    if (s === 'SJT') {
      await page.locator('.option-row').nth(1).click();
      await btn('Navigator').click();
      await btn('Question 66, incomplete').click();
      await page.setViewportSize({width:390,height:844});
      const first=page.getByRole('group',{name:'First response'});
      await first.getByRole('button').first().click();
      await first.getByRole('button').last().click();
      await expect(btn('Clear Most appropriate')).toHaveCount(0);
      await expect(page.locator('.p1-rank [role=status]')).toContainText('Most appropriate cleared');
      await btn('Clear Least appropriate').click();
      await first.getByRole('button').first().click();
      await page.locator('.p1-action').nth(1).getByRole('button').last().click();
      expect(await page.locator('.p1-rank').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
      await page.setViewportSize({width:1440,height:900});
      await btn('Next').click();
      await first.getByRole('button').first().click();
      await page.locator('.p1-action').last().getByRole('button').last().click();
    }
    await btn('Navigator').click();
    const action = s==='SJT' ? 'SUBMIT MOCK' : 'END SECTION';
    await btn(action).click();
    await btn(action).click();
    if (s !== 'SJT') await btn('START NEXT SECTION').click();
  }
  await expect(page.locator('.p1-grades td')).toHaveText(['3 / 127','1 / 44','1 / 47','1 / 36','2 / 69']);
  const gradeTabs=page.getByRole('tablist',{name:'Grade by subtest'});
  const timingTabs=page.getByRole('tablist',{name:'Timing by subtest'});
  await gradeTabs.getByRole('tab',{name:'SJ'}).click();
  await expect(page.locator('.p1-grade strong')).toHaveText('2 / 69');
  await page.getByRole('tab',{name:'PERCENTILE CHART'}).click();
  await expect(gradeTabs.getByRole('tab',{name:'Overall'})).toHaveAttribute('aria-selected','true');
  await gradeTabs.getByRole('tab',{name:'DM'}).click();
  await page.getByRole('tab',{name:'YOUR SCORE'}).click();
  await expect(gradeTabs.getByRole('tab',{name:'SJ'})).toHaveAttribute('aria-selected','true');
  await expect(page.locator('.p1-grade strong')).toHaveText('2 / 69');
  await expect(timingTabs.getByRole('tab',{name:'VR'})).toHaveAttribute('aria-selected','true');
  await expect(page.locator('.p1-bar')).toHaveCount(44);
  const grouping=page.getByRole('group',{name:'Timing grouping'});
  await expect(grouping).toHaveCSS('position','static');
  await btn('GROUP BY UNIT').click();
  await expect(page.locator('.p1-unit')).toHaveCount(11);
  await timingTabs.getByRole('tab',{name:'VR'}).press('ArrowRight');
  await expect(btn('GROUP BY UNIT')).toHaveCount(0);
  await expect(page.locator('.p1-grade strong')).toHaveText('2 / 69');
  await timingTabs.getByRole('tab',{name:'QR'}).click();
  await expect(btn('GROUP BY UNIT')).toHaveAttribute('aria-pressed','true');
  await page.setViewportSize({width:320,height:640});
  await expect.poll(()=>grouping.evaluate(el=>{
    const group=el.getBoundingClientRect(), header=el.parentElement!.getBoundingClientRect();
    return group.left>=header.left-1 && group.right<=header.right+1 &&
      group.top>=header.top-1 && group.bottom<=header.bottom+1;
  })).toBe(true);
  await btn('QUESTION').click();
  await expect(page.locator('.p1-unit')).toHaveCount(0);
  await page.setViewportSize({width:1440,height:900});
  await btn('REVIEW QUESTIONS').click();
  await expect(page).toHaveURL(/review=1$/);
  const subtest=page.locator('.p1-picker:not(.p1-filters) > button');
  const option=(name:string)=>page.getByRole('option',{name,exact:true});
  const switchTo=async (label:string)=>{
    await subtest.click();
    await option(label).click();
    await expect(subtest).toHaveText(label);
    await expect(subtest).toBeFocused();
  };
  const rail=page.locator('.review-pagination > div');
  await expect(rail.getByRole('button')).toHaveCount(44);
  const view=page.getByRole('switch',{name:'UCAT View'});
  await view.press('Space');
  await expect(view).toBeChecked();
  await expect(page.locator('.review-questionbar')).toHaveCSS('background-color','rgb(43, 108, 165)');
  await btn('Full screen').click();
  await expect(btn('Exit full screen')).toBeVisible();
  await expect(subtest).toHaveCount(0);
  await btn('NEXT').click();
  await expect(page).toHaveURL(/review=2$/);
  await btn('Exit full screen').click();
  await expect(btn('Full screen')).toBeVisible();
  await expect(view).toBeChecked();
  await view.press('Space');
  await expect(view).not.toBeChecked();
  await expect(page.locator('.review-questionbar')).not.toHaveClass(/review-ucat/);
  await page.keyboard.press('Alt+c');
  await expect(calc).toBeVisible();
  await btn('Close calculator').click();
  await btn('PREV').click();
  await expect(page).toHaveURL(/review=1$/);
  await rail.getByRole('button',{name:'8',exact:true}).click();
  await btn('Filters (0)').click();
  await expect(page.getByRole('listbox')).toHaveCSS('width','176px');
  await expect(subtest).toHaveCSS('width','208px');
  await option('Incorrect').click();
  await expect(btn('Filter (1)')).toBeVisible();
  await expect(rail.getByRole('button')).toHaveCount(43);
  await expect(page).toHaveURL(/review=8$/);
  await option('Flagged').click();
  await expect(btn('Filters (2)')).toBeVisible();
  await expect(page.getByText('No Questions Found')).toBeVisible();
  await expect(page.locator('.p1-reading .p1-detail')).toHaveCount(0);
  await expect(rail).toHaveCount(0);
  await option('Incorrect').click();
  await expect(page).toHaveURL(/review=1$/);
  await expect(rail.getByRole('button')).toHaveCount(1);
  await option('Flagged').click();
  await expect(page).toHaveURL(/review=8$/);
  await page.keyboard.press('Escape');
  await expect(btn('Filters (0)')).toBeFocused();
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await btn('Filters (0)').click();
  await option('Not yet reviewed').click();
  await expect(page).toHaveURL(/review=3$/);
  await page.keyboard.press('Escape');
  await btn('NEXT').click();
  await expect(page).toHaveURL(/review=4$/);
  await btn('PREV').click();
  await expect(page).toHaveURL(/review=3$/);
  await btn('Filter (1)').click();
  await option('Not yet reviewed').click();
  await page.keyboard.press('Escape');
  await rail.getByRole('button',{name:'8',exact:true}).click();
  await btn('Hide Answers').click();
  await expect(page.locator('.p1-right,.p1-tag,.p1-explain')).toHaveCount(0);
  await switchTo('Decision Making');
  await expect(page).toHaveURL(/review=45$/);
  await expect(page.locator('.p1-statement')).toHaveCount(5);
  await expect(page.locator('.p1-reading')).not.toContainText('Correct answer');
  await rail.getByRole('button',{name:'35',exact:true}).click();
  await switchTo('Verbal Reasoning');
  await expect(page).toHaveURL(/review=8$/);
  await switchTo('Decision Making');
  await expect(page).toHaveURL(/review=79$/);
  await page.reload();
  await expect(btn('Show Answers')).toBeVisible();
  await expect(page.locator('.p1-explain')).toHaveCount(0);
  await page.keyboard.press('Alt+n');
  await expect(page).toHaveURL(/review=80$/);
  await expect(subtest).toHaveText('Quantitative Reasoning');
  await page.keyboard.press('Alt+p');
  await expect(page).toHaveURL(/review=79$/);
  await switchTo('Situational Judgement');
  await rail.getByRole('button',{name:'69',exact:true}).click();
  await expect(btn('NEXT')).toBeDisabled();
  await expect(page.locator('.p1-reading')).not.toContainText('Correct ranking');
  await btn('Show Answers').click();
  await expect(page.locator('.p1-reading')).toContainText('Correct ranking');
  await page.setViewportSize({width:320,height:720});
  await btn('Filters (0)').click();
  await expect(page.getByRole('listbox')).toBeInViewport({ratio:1});
  await option('Flagged').click();
  await page.keyboard.press('Escape');
  await expect(page.getByText('No Questions Found')).toBeVisible();
  await btn('Clear filters').click();
  await page.setViewportSize({width:1440,height:900});
  await expect(page).toHaveURL(/review=184$/);
  await btn('My Notes').click();
  await page.locator('.p1-notes textarea').fill('Practice note');
  await btn('ADD NOTE').click();
  await page.reload();
  await btn('My Notes').click();
  await expect(page.locator('.p1-notes textarea')).toHaveValue('Practice note');
  await btn('Report').click();
  await expect(page.getByRole('dialog',{name:'Report a question'})).toBeVisible();
  await page.keyboard.press('Escape');
  await btn('ALL RESULTS').click();
  await expect(page.locator('.p1-grid button')).toHaveCount(184);
  for (const [number,state,score] of [[66,'correct','1'],[67,'partial','0.5'],[68,'unanswered','0']] as const) {
    await btn('SJT '+number+', '+state).click();
    await expect(page.locator('.p1-explain h3')).toContainText(state.toUpperCase()+' · '+score+' / 1');
    await page.reload();
    const actions=page.locator('.p1-actions-review li');
    await expect(actions).toHaveCount(3);
    await expect(actions).toContainText(['First response','Second response','Third response']);
    await expect(actions.last()).toContainText(number===67?'Your ranking · Least appropriate':'Your ranking · Not selected');
    await expect(actions.last()).toContainText('Correct ranking · Neither');
    await btn('ALL RESULTS').click();
  }
  await btn('DM 1, partial').click();
  await expect(page).toHaveURL(/review=45$/);
  expect(errors).toEqual([]);
  await expect(page.locator('.p1-explain')).toContainText('Practice explanation 1');
  await page.reload();
  await expect(page.locator('.p1-statement')).toHaveCount(5);
  await btn('ALL RESULTS').click();
  await page.locator('.p1-overview select').selectOption('partial');
  await expect(page.locator('.p1-grid button')).toHaveCount(3);
  await page.goto(base+'/ucat/qbank/history/full-exam');
  await expect(page.locator('.p1-history p')).toHaveText(/^1st attempt \/ \d{2} \w{3}, \d{4}, \d{2}:\d{2}$/);
  await page.locator('.p1-row').getByRole('link',{name:'REVIEW'}).click();
  await expect(page.locator('.p1-grades td').first()).toHaveText('3 / 127');
  await page.goto(base+'/ucat/qbank/full-exam-mocks');
  const reviewExam=row.getByRole('button',{name:'Review exam',exact:true});
  await reviewExam.click();
  const choice=page.getByRole('dialog',{name:'Review Attempt'});
  await expect(choice).toBeVisible();
  await expect(choice.getByRole('link',{name:'guide'})).toHaveAttribute('href',base+'/ucat/learn/how-to-gain-the-most-from-your-practice-attempts/1');
  await btn('Close review options').click();
  await expect(reviewExam).toBeFocused();
  await reviewExam.click();
  await page.keyboard.press('Escape');
  await expect(reviewExam).toBeFocused();
  await reviewExam.click();
  await choice.getByRole('button',{name:'REVIEW',exact:true}).click();
  await expect(page).toHaveURL(originalAttempt);
  await expect(page.locator('.p1-grades td').first()).toHaveText('3 / 127');
  await btn('REVIEW QUESTIONS').click();
  await link('Exam Review').click();
  await expect(page).toHaveURL(originalAttempt);
  await expect(page.locator('.p1-grades td').first()).toHaveText('3 / 127');
  const totalTime=page.locator('.p1-summary aside p strong');
  const timingKey='qbank:timing:v1:'+originalAttempt.split('/').at(-1);
  const recorded=await page.evaluate(key=>localStorage.getItem(key),timingKey);
  expect(recorded).toBeTruthy();
  const firstId=Object.keys(JSON.parse(recorded!)).find(id=>id.includes('VR'));
  expect(firstId).toBeTruthy();
  await page.evaluate(key=>localStorage.removeItem(key),timingKey);
  await page.reload();
  await expect(totalTime).toHaveText('—');
  await expect(page.getByText('Per-question timing is unavailable for this subtest.')).toBeVisible();
  await page.evaluate(([key,id])=>localStorage.setItem(key,JSON.stringify({[id]:0})),[timingKey,firstId!]);
  await page.reload();
  await expect(totalTime).toHaveText('0:00.0');
  await expect(page.locator('.p1-axis')).toHaveText('0:00.0');
  await expect(page.locator('.p1-bar span').first()).toHaveCSS('height','0px');
  await page.evaluate(([key,values])=>localStorage.setItem(key,values),[timingKey,recorded!]);
  await page.reload();
  await expect(totalTime).toHaveText(/^\d+:\d{2}\.\d$/);
  await btn('RETAKE').click();
  await expect(page.getByRole('timer')).toContainText('Time remaining');
  await expect(page).not.toHaveURL(originalAttempt);
  const retake = page.url();
  await expect.poll(highlights).toEqual([]);
  await expect(page.getByRole('radio').first()).not.toBeChecked();
  await page.goto(base+'/ucat/qbank/full-exam-mocks');
  await btn('Close private set').click();
  await page.reload();
  await link('Set up Full Mock 1').click();
  await expect(input).toBeVisible();
  await file(body);
  await row.getByRole('link',{name:'CONTINUE',exact:true}).click();
  await expect(page).toHaveURL(retake);
  await expect(page.getByRole('timer')).toContainText('Time remaining');
  await page.clock.setFixedTime(new Date(await page.evaluate(()=>Date.now())+22*60*1000+1000));
  await expect(btn('START NEXT SECTION')).toBeVisible();
  await page.reload();
  await expect(btn('START NEXT SECTION')).toBeVisible();
  await expect(page.getByRole('radio')).toHaveCount(0);
  expect(uploads).toEqual([]);
  expect(errors).toEqual([]);
});

test('Remembered Full Mock 1 opens directly across tabs and forgets the device link on close',async ({page,context})=>{
  const body=(await pinSample(context)).toString();
  const catalogue=base+'/ucat/qbank/full-exam-mocks';
  await page.goto(catalogue);
  await page.getByRole('link',{name:'Set up Full Mock 1'}).click();
  // Chromium's sandboxed, synthetic file is a real serialisable handle.
  await page.evaluate(async data=>{
    const root=await navigator.storage.getDirectory();
    const file=await root.getFileHandle('example.ucat',{create:true});
    const writer=await file.createWritable();
    await writer.write(data);
    await writer.close();
    Object.defineProperty(window,'showOpenFilePicker',{value:async()=>[file]});
  },body);
  await page.getByRole('button',{name:'Choose file and remember on this device'}).click();
  await expect(page.locator('.p1-row')).toBeVisible();
  await expect(page.locator('.p1-row').getByRole('button',{name:'ATTEMPT'})).toBeVisible();
  const fresh=await context.newPage();
  await fresh.goto(catalogue);
  await fresh.getByRole('button',{name:'START FULL MOCK 1'}).click();
  await expect(fresh.locator('.exam-status')).toContainText('1 of 44');
  await expect(fresh.getByRole('timer')).toContainText('Time remaining');
  await fresh.getByRole('button',{name:'Next',exact:true}).click();
  await fresh.reload();
  await expect(fresh.locator('.exam-status')).toContainText('2 of 44');
  await fresh.goto(catalogue);
  await fresh.getByRole('button',{name:'Close private set'}).click();
  await fresh.reload();
  await expect(fresh.getByRole('link',{name:'Set up Full Mock 1'})).toBeVisible();
  await expect(fresh.locator('.p1-row')).toHaveCount(0);
});

test('Full Mock 1 instructions keep untimed practice available separately', async ({page})=>{
  const buffer=await pinSample(page.context());
  await page.goto(base+'/ucat/qbank/full-exam-mocks');
  await page.getByRole('link',{name:'Set up Full Mock 1'}).click();
  await page.locator('input[type=file]').setInputFiles({name:'Mock-1.ucat',mimeType:'application/octet-stream',buffer});
  await page.getByRole('link',{name:'Full Mock 1 instructions and untimed practice'}).click();
  await page.getByRole('button',{name:'START UNTIMED'}).click();
  await expect(page.getByRole('timer')).toContainText('Time elapsed');
  await expect(page.locator('.exam-status')).toContainText('1 of 44');
});
