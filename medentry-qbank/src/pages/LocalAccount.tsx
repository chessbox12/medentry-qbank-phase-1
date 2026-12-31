import { useEffect, useState } from 'react';
import { Link, NavLink, Navigate, useLocation, useParams } from 'react-router-dom';
import { BookOpen, CalendarDays, ChartNoAxesCombined, ChevronRight, CircleCheck, ListChecks, MessageCircle } from 'lucide-react';
import { Shell } from '../components/Shell';
import { useAppState } from '../context';
import { studyZones, useStudyClock } from '../studyTime';
import { pauseStudy, useProfile, saveProfile, type Profile } from '../profile';
import '../styles/local-account.css';

const account = [
  ['personal-info', 'Personal Info'], ['my-group', 'My Group'], ['my-purchases', 'Shop'],
  ['badges', 'Badges'], ['settings', 'Settings'],
] as const;
const actions = [
  ['Build a study plan', 'Choose a resource and select a day and time. Open a session to move or remove it.', '/ucat/calendar', CalendarDays],
  ['Choose a module', 'Start a lesson and save notes or bookmark a reading for later.', '/ucat/learn', BookOpen],
  ['Practise a subtest', 'Choose your question type and timer. Flag difficult questions as you go.', '/ucat/qbank/practice/subtest', ListChecks],
  ['Review your results', 'Open a completed set, then select a question to read the explanation.', '/ucat/qbank/history', ChartNoAxesCombined],
  ['Ask for study tips', 'Choose a suggested prompt or ask about a question type.', '/ucat/chatbot', MessageCircle],
] as const;

function Resources({ title, tutorial=false }: { title:string; tutorial?:boolean }) {
  const [step, move] = useState(0);
  const list = tutorial ? [actions[step]] : actions;
  return <><h1>{title}</h1>
    {tutorial && <p aria-live="polite">Step {step+1} of {actions.length}</p>}
    <div className="local-links">{list.map(([name, detail, path, Icon]) =>
      <Link to={path} key={path}><Icon/><span><strong>{name}</strong>{detail}</span><ChevronRight/></Link>)}</div>
    {tutorial ? <div className="local-pager"><button className="button" disabled={!step} onClick={() => move(step-1)}>Previous</button>
      {step < actions.length - 1 ? <button className="button primary" onClick={() => move(step+1)}>Next</button> :
        <Link className="button primary" to="/">Finish</Link>}</div> :
      <Link className="button primary" to="/walkthrough-videos">Platform Tutorials</Link>}
  </>;
}

function Contact() {
  const [draft, setDraft] = useState('');
  const [message, setMessage] = useState('');
  const [category, choose] = useState('Feedback');
  const output = category + '\n\n' + draft.trim();
  return <><h1>Contact MedEntry</h1>
    <p>Prepare a message here and copy it or save a text file. Nothing is sent from this app.</p>
    <label>Topic<select value={category} onChange={e=>{ choose(e.target.value); setMessage(''); }}>
      {['Feedback','Study question','Technical issue','Account'].map(c=><option key={c}>{c}</option>)}
    </select></label>
    <label>Message<textarea rows={6} maxLength={4000} value={draft} onChange={e=>{setDraft(e.target.value);setMessage('')}} /></label>
    {draft.trim() && <div className="local-pager">
      <button className="button primary" onClick={async()=>{try{await navigator.clipboard.writeText(output);setMessage('Copied to clipboard.')}
        catch{setMessage('Clipboard unavailable. Select your text or download the file.')}}}>Copy message</button>
      <a download="feedback.txt" className="button" href={'data:text/plain;charset=utf-8,'+encodeURIComponent(output)}>Download</a>
    </div>}<p role="status">{message}</p>
    <Link to="/ucat/chatbot">Ask the local study guide</Link></>;
}

const tabs=['Online Platform Options','UCAT Practice Mocks','Notifications'];
function Options({ update }: { update: (fields:Partial<Profile>)=>void }) {
  const info = useProfile();
  const clock = useStudyClock(info.timezone);
  const [tab, select] = useState(0);
  function toggle(name:string, key:'accessible'|'hideRanks'|'notifications'|'zoom'|'reminders') {
    return <label className="local-switch">{name}<input type="checkbox" role="switch" checked={info[key]}
      onChange={event=>update({[key]:event.target.checked})}/></label>;
  }
  return <><div role="tablist" aria-label="Settings sections" className="local-tabs">
    {tabs.map((name,i)=><button role="tab" type="button" key={name} aria-selected={tab===i}
      id={'prefs-'+i} aria-controls="account-options" tabIndex={tab===i?0:-1}
      onKeyDown={e=>{
        const target=({ArrowLeft:(i+2)%3,ArrowRight:(i+1)%3,Home:0,End:2} as Record<string,number>)[e.key];
        if(typeof target==='number'){e.preventDefault();select(target);document.getElementById('prefs-'+target)?.focus()}
      }} onClick={()=>select(i)}>{name}</button>)}</div>
    <div role="tabpanel" id="account-options" aria-labelledby={'prefs-'+tab}>
      {tab===0 && <>
        <label>Timezone<select value={info.timezone} onChange={e=>update({timezone:e.target.value})}>
          {studyZones.map(zone=>
            <option key={zone}>{zone}</option>)}</select></label>
        <p>Study clock · {clock.label}</p>
        <p>Calendar and reminders use this timezone. A session planned for 09:30 stays at 09:30 when you change zones.</p>
        {toggle('Colour Accessibility Mode','accessible')}
      </>}
      {tab===1 && <>{toggle('Zoom In/Out Buttons','zoom')}{toggle('Hide Percentile Rankings/Scaled Scores','hideRanks')}
        <label>Extra time for timed practice<select value={info.extraTime} onChange={event=>update({extraTime:Number(event.target.value)})}>
          <option value={1}>Standard</option><option value={7/6}>10 extra minutes per hour</option>
          <option value={1.25}>25% extra time</option></select></label>
        <p>Applies to new timed practice sets only. Mock clocks and existing sessions keep their original timing.</p>
        <Link to="/ucat/qbank/full-exam-mocks">View full mocks</Link></>}
      {tab===2 && <>{toggle('Show unread result indicator','notifications')}{toggle('Show upcoming study sessions','reminders')}
        <p>Notifications appear in this browser. No emails are sent.</p></>}
    </div></>;
}

function AccountPage({section}:{section:string}) {
  const profile=useProfile();
  const [status,notify]=useState('');
  const {data}=useAppState();
  const completed=data?.attempts.filter(a=>a.status==='submitted').length ?? 0;
  const edit=(fields:Partial<Profile>)=>{
    try {saveProfile(fields);notify('Saved on this device.')}
    catch{notify('Storage unavailable. Changes could not be saved.')}
  };
  const title=account.find(([key])=>key===section)?.[1];
  if(!title)return <Navigate to="/profile/personal-info" replace/>;
  const group=section==='my-group';
  return <><h1>My Account</h1>
    <nav className="local-tabs" aria-label="My Account">{account.map(([key,label])=>
      <NavLink key={key} to={'/profile/'+key}>{label}</NavLink>)}<Link to="/signed-out">Log Out</Link></nav>
    <h2>{title}</h2>
    {section==='settings' && <Options update={edit}/>}
    {(group || section==='personal-info') && <form onChange={()=>notify('')} onSubmit={e=>{
      e.preventDefault();const form=new FormData(e.currentTarget);
      const read=(key:string)=>String(form.get(key)??'').trim();
      edit(group?{group:read('group'),goal:read('goal')}:{name:read('name'),year:read('year'),level:read('level'),preference:read('preference')});
    }}>
      {group ? <><label>Study group name<input maxLength={80} name="group" defaultValue={profile.group}/></label>
        <label>Shared study goal<textarea name="goal" rows={3} maxLength={500} defaultValue={profile.goal}/></label>
        <p>Keep a personal record of your study group. Your notes stay on this device.</p></> :
        <><label>Display name<input name="name" maxLength={32} defaultValue={profile.name} placeholder="Evaluation User" /></label>
        {[['year','UCAT Year',['Unsure',...Array.from({length:5},(_,i)=>String(new Date().getFullYear()+i))]],
          ['level','Skill Level',['Beginner','Intermediate','Advanced']],
          ['preference','Learning preference',['Mixed','Reading','Practice']]].map(([key,label,values])=>
            <label key={String(key)}>{label}<select name={String(key)} defaultValue={String(profile[key as keyof Profile])}>
              {(values as string[]).map(v=><option key={v}>{v}</option>)}</select></label>)}</>}
      <button className="button primary">Save changes</button>
      {group && <Link to="/ucat/calendar">Plan a study session</Link>}
    </form>}
    {section==='badges' && <><p>{completed} completed sets on this device</p>
      {[1,5,10,25,50,100].map(n=><div key={n} className="local-badge">{completed>=n && <CircleCheck aria-label="Earned"/>}
        {n} {n===1?'set':'sets'}<progress value={Math.min(completed,n)} max={n}/></div>)}</>}
    {section==='my-purchases' && <><p>Included in this app. No purchase is required.</p>
      <div className="local-links">{[['UCAT preparation','/ucat/learn'],['Interview preparation','/interviews'],['Classes','/teaching/classes/bookings'],['Workshop','/teaching/workshop/bookings']].map(([name,path])=>
        <Link key={path} to={path}><BookOpen/><strong>{name}</strong><ChevronRight/></Link>)}</div></>}
    <p role="status">{status}</p><Link to="/contact-us">Leave feedback</Link>
  </>;
}
export default function LocalAccount() {
  const {pathname}=useLocation();
  const {section}=useParams();
  useEffect(()=>{window.scrollTo(0,0)},[pathname]);
  if(pathname==='/signed-out')return <main className="local-account local-exit"><h1>Session ended</h1>
    <p>Your progress is saved on this device. This local workspace has no connected account.</p>
    <Link to="/" replace onClick={()=>pauseStudy(false)} className="button primary">Return to study</Link></main>;
  return <Shell><section className="page-card local-account" key={pathname}>
    {section ? <AccountPage section={section}/> :
      pathname==='/contact-us' ? <Contact/> :
      pathname==='/platform-updates' ? <><h1>Platform Updates</h1>
        <p>Explore what you can do in your local workspace.</p>
        <div className="local-links">{[['Schedule classes and workshops','/teaching/classes/bookings'],
          ['Save lesson notes','/library/notes'],['Build a practice interview','/interviews/interview-practice-bank'],
          ['Record extra experiences','/university-admission/extra-experiences']].map(([title,path])=>
            <Link key={path} to={path}><strong>{title}</strong><ChevronRight/></Link>)}</div></> :
        <Resources title={pathname==='/orientation'?'Orientation':'Platform Tutorials'} tutorial={pathname!=='/orientation'}/>}
  </section></Shell>;
}
