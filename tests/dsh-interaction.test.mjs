import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

async function mountPanel(requestRemote) {
 let client, component, props, cursor=0, first=true;
 const states=[], effects=[];
 const React={useState(v){const i=cursor++;if(first)states[i]=typeof v==='function'?v():v;return [states[i],v=>{states[i]=typeof v==='function'?v(states[i]):v}];},useEffect(fn){if(first)effects.push(fn)}};
 const jsx=(type,props)=>({type,props});
 runInNewContext(readFileSync(new URL('../dist/client.js',import.meta.url),'utf8'),{URLSearchParams,navigator:{language:'en-US',languages:['en-US']},document:{documentElement:{style:{colorScheme:'light'}},body:{hasAttribute:()=>false}},matchMedia:()=>({matches:false,addEventListener(){},removeEventListener(){}}),MutationObserver:class{observe(){} disconnect(){}},window:{location:{hash:'#kaitu-page=kaitu-auday'},__ModuleLoader__:{load({factory}){client=factory(name=>name==='react'?React:{jsx,jsxs:jsx});}}}});
 const ctx={effect(){},inject(){return {dispose(){}}},get(name){return name==='remote.kaitu'?ctx.remote.kaitu:name==='locale'?{getSnapshot:()=>({active:'zh'}),subscribe:()=>()=>{}}:undefined},remote:{$mount:async()=>()=>{},kaitu:{preferences:async()=>({ok:true,value:{locale:'zh-CN'}})},kaituAuday:{request:requestRemote}},plugin(p){p.apply(ctx)},slots:{inject(_,fn){fn()},register(meta,comp){if(meta.name==='main'){component=comp;props=meta.inject()}}}};
 await client.apply(ctx);
 function render(){cursor=0;const tree=component(props);if(first){first=false;for(const fn of effects)fn()}return tree}
 function nodes(node){if(!node||typeof node!=='object')return [];return [node,...[node.props?.children].flat(Infinity).flatMap(nodes)];}
 function button(tree,text){return nodes(tree).find(x=>x.type==='button' && x.props.children===text)}
 return { ctx, props, render, nodes, button };
}

test('host locale and canceled pairing can be retried without transferring a password', async () => {
 let attempts=0;
 const calls=[];
 const { ctx, props, render, button } = await mountPanel(async(op,input)=>{calls.push([op,input]);if(op==='discover')return {ok:true,value:JSON.stringify({services:['synthetic-phone']})};if(op==='pair'){const n=attempts++;if(n===0)return {ok:false,error:{message:'password_input_cancelled'}};if(n===1)return {ok:false,error:{message:'authentication_or_connection_failed'}};}return {ok:true,value:'{}'};});
 let tree=render();await new Promise(resolve => setImmediate(resolve));tree=render();
 assert.ok(button(tree,'查找手机')); await button(tree,'查找手机').props.onClick();tree=render();
 await button(tree,'连接').props.onClick();tree=render();assert.ok(button(tree,'重新输入密码并连接'));
 await button(tree,'重新输入密码并连接').props.onClick();tree=render();assert.ok(button(tree,'重新输入密码并连接')); await button(tree,'重新输入密码并连接').props.onClick();tree=render();assert.ok(button(tree,'连接')); 
 delete ctx.remote.kaitu;
 assert.equal(await props.loadLocale(), 'zh');
 let notified=0;ctx.get=name=>name==='locale'?({getSnapshot:()=>({active:'en'}),subscribe(fn){fn();return ()=>{notified++}}}):undefined;
 assert.equal(await props.loadLocale(), 'en');
 props.subscribeLocale(()=>{notified++})();assert.equal(notified,2);
 assert.equal(calls.filter(([op])=>op==='pair').length,3);
 assert.deepEqual(calls.filter(([op])=>op==='pair').map(([,input])=>JSON.parse(input)),[{service:'synthetic-phone'},{service:'synthetic-phone'},{service:'synthetic-phone'}]);
});

test('preview and import keep selections across pages from the same sync', async () => {
  const records = Array.from({ length: 21 }, (_, i) => ({
    id: `record-${i}`, kind: i === 20 ? 'memory' : 'transcript', text: `Passage ${i}`,
  }));
  const calls = [];
  let syncedAt = '2026-01-01T00:00:00Z';
  const { render, nodes, button } = await mountPanel(async (operation, serialized) => {
    const input = JSON.parse(serialized);
    calls.push({ operation, input });
    let value = {};
    if (operation === 'search') {
      const { offset } = input;
      value = { records: records.slice(offset, offset + 20), nextOffset: offset === 0 ? 20 : null, syncedAt };
    } else if (operation === 'preview') {
      value = { notes: input.ids.map(id => ({ name: `${id}.md`, record: records.find(row => row.id === id) })) };
    }
    return { ok: true, value: JSON.stringify(value) };
  });
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const checkbox = id => nodes(render()).find(node => node.type === 'input' && node.props['aria-label'] === `选择记录: ${id}`);
  async function click(label) {
    const control = button(render(), label);
    assert.ok(control && !control.props.disabled, label);
    await control.props.onClick();
    await settle();
  }
  render();
  await settle();
  await click('查看本机副本');
  checkbox('record-0').props.onChange({ target: { checked: true } });
  await click('下一页');
  checkbox('record-20').props.onChange({ target: { checked: true } });
  await click('上一页');
  assert.equal(checkbox('record-0').props.checked, true);
  await click('预览所选');
  await click('送入开图收件箱');
  const ids = ['record-0', 'record-20'];
  assert.deepEqual(calls.filter(({ operation }) => operation === 'preview' || operation === 'import'), [
    { operation: 'preview', input: { ids } },
    { operation: 'import', input: { ids, names: ids.map(id => `${id}.md`) } },
  ]);
  assert.equal(checkbox('record-0').props.checked, false);

  checkbox('record-0').props.onChange({ target: { checked: true } });
  syncedAt = '2026-01-01T01:00:00Z';
  await click('下一页');
  assert.ok(button(render(), '预览所选').props.disabled);
});

// Sibling Cordis services enforce injection; a plain-object ctx cannot catch this regression.
test('optional Kaitu locale resolves in a real Cordis scope and refreshes when its panel opens', async () => {
 const { Context, Service } = await import('@deepseek-ai/cordis');
 const root = new Context();
 let client, props, language='zh-CN', panel='kaitu-overview', panelChanged=()=>{}, notifications=0;
 runInNewContext(readFileSync(new URL('../dist/client.js',import.meta.url),'utf8'),{URLSearchParams,navigator:{language:'en-US',languages:['en-US']},window:{location:{hash:''},__ModuleLoader__:{load({factory}){client=factory(name=>name==='react'?{}:{jsx(){},jsxs(){}});}}}});
 const provider=root.plugin({apply(ctx){
  const remote=new Service(ctx,'remote');remote.$mount=async()=>()=>{};
  const auday=new Service(ctx,'remote.kaituAuday');auday.request=async()=>({ok:true,value:'{}'});
  const kaitu=new Service(ctx,'remote.kaitu');kaitu.preferences=async()=>({ok:true,value:{locale:language}});
  const locale=new Service(ctx,'locale');locale.getSnapshot=()=>({active:'en'});locale.subscribe=()=>()=>{};
  const layout=new Service(ctx,'layout');layout.panelInfo={getSnapshot:()=>({activePanelId:panel}),subscribe(fn){panelChanged=fn;return ()=>{panelChanged=()=>{}}}};
  const slots=new Service(ctx,'slots');slots.inject=(_,fn)=>fn();slots.register=(meta)=>{if(meta.name==='main')props=meta.inject();return ()=>{}};
 }});
 await provider;
 const fiber=root.plugin(client);await fiber;
 await new Promise(resolve=>setImmediate(resolve));
 try {
  assert.ok(props);
  assert.equal(await props.loadLocale(),'zh-CN');
  const stop=props.subscribeLocale(()=>notifications++);
  await new Promise(resolve=>setImmediate(resolve));
  const before=notifications;language='en';panel='kaitu-auday';panelChanged();
  assert.ok(notifications>before);assert.equal(await props.loadLocale(),'en');
  language='zh-CN';panelChanged();assert.equal(await props.loadLocale(),'zh-CN');
  stop();
 } finally {await fiber.dispose();await provider.dispose();}
});
