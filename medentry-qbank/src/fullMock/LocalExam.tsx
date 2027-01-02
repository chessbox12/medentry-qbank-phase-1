import { Link, useParams, Navigate } from 'react-router-dom';
import { Shell } from '../components/Shell';
import { connected, disconnect, enabled, openPack, usePack } from './pack';
import { SessionRoute, PrivateLaunch } from './Mock.jsx';

const home = '/ucat/qbank/full-exam-mocks';
export const localPath = '/private/full-1/new';

export function LocalLaunch() {
  const state = usePack();
  if (!enabled) return null;
  return <div className="p1-connect">
    {connected(state) ? <>
      <PrivateLaunch/>
      {state === 'temporary' && <span role="status">Reopen the file after refreshing this tab.</span>}
      <button type="button" className="text-button" onClick={disconnect}>Close private set</button>
    </> : <Link to={localPath} className="button outline">Open Full Mock 1</Link>}
  </div>;
}

export default function LocalExam() {
  const state = usePack();
  const { attempt } = useParams();
  if (!enabled) return <Navigate replace to={home}/>;
  if (state === 'loading') return <div className="center-message" role="status">Checking Full Mock 1…</div>;
  if (connected(state)) return <>{state === 'temporary' && attempt === 'new' &&
    <p className="center-message" role="status">Tab storage is full. Reopen the file after refreshing to resume.</p>}<SessionRoute/></>;
  return <Shell><main className="page-card p1-overview">
    <Link to={home}>‹ Full Mocks</Link>
    <h1>Full Mock 1</h1>
    <p>184 questions · 4 sections · Timed or untimed</p>
    <p>Choose your reviewed <strong>Mock-1.ucat</strong> file to {attempt === 'new' ? 'open the mock' : 'reopen this attempt'}.
      The file stays in this browser tab. Your answers and results are saved on this device.</p>
    <p>Close the private set from Full Mocks when you finish on a shared device. Reopen the same file to resume or review your work.</p>
    <label className="p1-file">Choose private mock
      <input type="file" accept=".ucat" onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file) void openPack(file);
      }}/>
    </label>
    {state === 'invalid' && <p role="alert">This file does not match the verified Full Mock 1 set. Choose the original Mock-1.ucat file.</p>}
  </main></Shell>;
}
