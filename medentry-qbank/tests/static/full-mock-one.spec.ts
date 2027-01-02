import { createHash } from 'node:crypto';
import { expect, test } from '@playwright/test';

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
test('Full Mock 1 rejects unverified files, runs four sections and restores results privately', async ({ page }) => {
  test.setTimeout(60000);
  const body = Buffer.from(JSON.stringify(sample()));
  const digest = createHash('sha256').update(body).digest('hex');
  const uploads: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', err => { errors.push(err.message); console.log('Mock browser error', err.message); });
  page.on('request', req => {
    if (req.method() !== 'GET' || req.url().includes('.ucat')) uploads.push(req.method());
  });
  // Pin a synthetic file in this isolated browser only. Keep the deployed
  // build unchanged and exercise the same byte verification on every reload.
  const source = (await import('node:fs')).readFileSync('src/fullMock/pack.ts','utf8');
  const pin = source.match(/fingerprint = '([a-f0-9]{64})'/)![1];
  await page.route('**/assets/*.js', async route => {
    const response = await route.fetch();
    await route.fulfill({response, body:(await response.text()).replaceAll(pin,digest)});
  });
  const btn = (name: string) => page.getByRole('button',{name,exact:true});
  const link = (name: string) => page.getByRole('link',{name,exact:true});
  await page.goto(base+'/ucat/qbank/full-exam-mocks');
  await page.setViewportSize({width:390,height:844});
  await expect(link('Open Full Mock 1')).toBeVisible();
  await link('Open Full Mock 1').click();
  const input = page.locator('input[type=file]');
  const file = (buffer: Buffer) => input.setInputFiles({name:'Mock-1.ucat',mimeType:'application/octet-stream',buffer});
  await file(Buffer.concat([body,Buffer.from(' ')]));
  await expect(page.getByRole('alert')).toContainText('does not match');
  await file(body);
  await page.setViewportSize({width:1440,height:900});
  await btn('START UNTIMED').click();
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
  await link('CONTINUE FULL MOCK 1').click();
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
  await expect(page.getByText('5 / 196 raw marks')).toBeVisible();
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
  await page.locator('.p1-row').getByRole('link',{name:'REVIEW'}).click();
  await expect(page.getByText('5 / 196 raw marks')).toBeVisible();
  await link('RETAKE').click();
  await btn('START TIMED').click();
  await expect(page.getByRole('timer')).toContainText('Time remaining');
  await expect.poll(highlights).toEqual([]);
  await expect(page.getByRole('radio').first()).not.toBeChecked();
  await page.goto(base+'/ucat/qbank/full-exam-mocks');
  await btn('Close private set').click();
  await page.reload();
  await link('Open Full Mock 1').click();
  await expect(input).toBeVisible();
  await file(body);
  await link('Continue saved attempt').click();
  await expect(page.getByRole('timer')).toContainText('Time remaining');
  await page.clock.setFixedTime(new Date(await page.evaluate(()=>Date.now())+22*60*1000+1000));
  await expect(btn('START NEXT SECTION')).toBeVisible();
  await page.reload();
  await expect(btn('START NEXT SECTION')).toBeVisible();
  await expect(page.getByRole('radio')).toHaveCount(0);
  expect(uploads).toEqual([]);
  expect(errors).toEqual([]);
});
