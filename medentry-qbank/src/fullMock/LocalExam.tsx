import { Link, useParams, Navigate } from 'react-router-dom';
import { Shell } from '../components/Shell';
import { connected, disconnect, enabled, openPack, usePack } from './pack';
import { SessionRoute, PrivateLaunch } from './Mock.jsx';

const home = '/ucat/qbank/full-exam-mocks';
export const localPath = '/private/full-1/connect';

export function LocalLaunch() {
  const state = usePack();
  if (!enabled) return null;
  if (state === 'loading') return <span role="status">Checking Full Mock 1…</span>;
  return <div className="p1-connect">
    {connected(state) ? <>
      <PrivateLaunch/>
      {state === 'temporary' && <span role="status">Reopen the file after refreshing this tab.</span>}
      {state === 'unsaved' && <span role="status">The file is open for this visit only. Device access could not be saved.</span>}
      <button type="button" className="text-button" onClick={disconnect}>Close private set</button>
    </> : <Link to={localPath} className="button outline">Set up Full Mock 1</Link>}
  </div>;
}

export default function LocalExam() {
  const state = usePack();
  const { attempt } = useParams();
  if (!enabled) return <Navigate replace to={home}/>;
  if (state === 'loading') return <div className="center-message" role="status">Checking Full Mock 1…</div>;
  if (connected(state) && attempt === 'connect') return <Navigate replace to={home}/>;
  if (connected(state)) return <>{state === 'temporary' && attempt === 'new' &&
    <p className="center-message" role="status">Tab storage is full. Reopen the file after refreshing to resume.</p>}<SessionRoute/></>;
  return <Shell><main className="page-card p1-overview">
    <Link to={home}>‹ Full Mocks</Link>
    <h1>Full Mock 1</h1>
    <p>184 questions · 4 sections · Timed or untimed</p>
    <p>Connect <strong>Mock-1.ucat</strong> on this device. The questions stay on your computer.
      In Full Mocks, ATTEMPT starts the timer and opens question 1. Use the information icon for untimed practice.</p>
    {'showOpenFilePicker' in window && <div className="p1-device">
      <button type="button" className="button primary" onClick={()=>void openPack('remember')}>Choose file and remember on this device</button>
      <p>On a trusted computer, the browser can remember read access while permission lasts.
        Close private set removes the saved file link. Answers and results stay on this device.</p>
    </div>}
    <label className="p1-file">Choose a file for this tab only
      <input type="file" accept=".ucat" onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file) void openPack(file);
      }}/>
    </label>
    {state === 'permission' && <p role="alert">This browser needs access to the file again. Choose it on this device.</p>}
    {state === 'permission' && <button className="text-button" type="button" onClick={disconnect}>Forget saved file</button>}
    {state === 'invalid' && <p role="alert">This file does not match the verified Full Mock 1 set. Choose the original Mock-1.ucat file.</p>}
  </main></Shell>;
}
