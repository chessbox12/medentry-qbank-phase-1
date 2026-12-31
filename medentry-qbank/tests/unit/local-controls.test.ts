import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import ts from 'typescript';

const files = readdirSync('src',{recursive:true,encoding:'utf8'}).filter(file=>/\.tsx?$/.test(file));

it('keeps the provider outside app navigation and avoids hard-coded external targets',()=>{
  const violations:string[]=[];
  for(const file of [...files.map(f=>'src/'+f),'index.html']){
    const source=readFileSync(file,'utf8');
    if(/(?:^|[^a-z])medentry\.(?:edu|com|co)\./i.test(source) ||
      /(?:href|to|formAction|action)\s*=\s*["'](?:https?:)?\/\//i.test(source) ||
      /\bwindow\.open\s*\(/.test(source)) violations.push(file);
  }
  expect(violations).toEqual([]);
});

it('finds inert buttons and inputs outside forms, links without destinations and permanently disabled controls',()=>{
  const gaps:string[]=[];
  for(const path of files.filter(p=>p.endsWith('.tsx'))){
    const file=ts.createSourceFile(path,readFileSync('src/'+path,'utf8'),ts.ScriptTarget.Latest,true);
    function walk(node:ts.Node){
      if(ts.isJsxOpeningElement(node)||ts.isJsxSelfClosingElement(node)){
        const tag=node.tagName.getText(file);
        const attrs=node.attributes.properties;
        const names=attrs.flatMap(p=>ts.isJsxAttribute(p)?[p.name.getText(file)]:[]);
        const spread=attrs.some(ts.isJsxSpreadAttribute);
        const hasAction=spread||names.some(name=>/^on[A-Z]/.test(name));
        let inForm=false;
        for(let el:ts.Node|undefined=node.parent;el;el=el.parent){
          if(ts.isJsxElement(el)&&el.openingElement.tagName.getText(file)==='form'){inForm=true;break}
        }
        const hardDisabled=attrs.some(a=>ts.isJsxAttribute(a)&&a.name.getText(file)==='disabled'&&
          (!a.initializer||a.initializer.getText(file)==='{true}'));
        const inert=(tag==='button' && !hasAction && !inForm) ||
          (['input','select','textarea'].includes(tag) && !hasAction && !inForm && !names.includes('readOnly'));
        const brokenLink=!spread && (tag==='a'&&!names.includes('href') ||
          ['Link','NavLink'].includes(tag)&&!names.includes('to'));
        if(inert || brokenLink || (['button','input','textarea','select'].includes(tag) && hardDisabled)){
          const line=file.getLineAndCharacterOfPosition(node.getStart(file)).line+1;
          gaps.push([path,line,tag].join(' '));
        }
      }
      ts.forEachChild(node,walk);
    }
    walk(file);
  }
  expect(gaps).toEqual([]);
});
