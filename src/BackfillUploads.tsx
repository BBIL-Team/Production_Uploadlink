import { useEffect, useState } from 'react';
import { fetchAuthSession } from 'aws-amplify/auth';

const API = 'https://qbfm4scxwg.execute-api.ap-south-1.amazonaws.com';
const MAX_BYTES = 15 * 1024 * 1024;
type Entry = { ReportingDate: string; Status: string; Reason?: string; CanStart?: boolean; Expired?: boolean; ResumeAttemptId?: string; ProductionVerified?: boolean; SalesVerified?: boolean; DispatchVerified?: boolean; InventoryVerified?: boolean };
type Start = { attempt_id: string; upload: { url: string; fields: Record<string, string> } };
type Dates = { dates: Entry[]; submissions_enabled: boolean; collection_only: boolean };
async function api<T>(path: string, data?: object): Promise<T> {
  const token = (await fetchAuthSession()).tokens?.accessToken?.toString();
  if (!token) throw new Error('Please sign in again.');
  const response = await fetch(API + path, { method: data ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, ...(data ? { 'Content-Type': 'application/json' } : {}) }, ...(data ? { body: JSON.stringify(data) } : {}), cache: 'no-store' });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || `Request failed (${response.status})`);
  return result as T;
}
const message = (e: unknown) => e instanceof Error ? e.message : 'Request failed.';
const completed = (r: Entry) => r.Status === 'DONE' && [r.ProductionVerified, r.SalesVerified, r.DispatchVerified, r.InventoryVerified].every(v => v === true);
const red='#b91c1c', orange='#c2410c', blue='#0369a1', green='#166534';
const legend = [
  {name:'Pending', color:red, meaning:'Workbook not submitted or further action required'},
  {name:'Awaiting OTP', color:orange, meaning:'Workbook uploaded'},
  {name:'Authorized', color:blue, meaning:'OTP verified; awaiting integration'},
  {name:'Processing', color:blue, meaning:'Dashboard integration underway'},
  {name:'Done', color:green, meaning:'Successfully integrated into both dashboards'},
];
function label(r: Entry) {
  if (completed(r)) return 'Done';
  if (r.Status === 'DONE') return 'Verification incomplete';
  if (r.Expired) return 'Expired — restart upload';
  return ({ PENDING: 'Pending', REVIEW_REQUIRED: 'Pending', UPLOADING: 'Uploading', AWAITING_OTP: 'Awaiting OTP', OTP_SENDING: 'Sending OTP', OTP_SEND_FAILED: 'Email failed — retry', OTP_LOCKED: 'OTP locked — restart after expiry', AUTHORIZED_PENDING_RECONCILIATION: 'Authorized — integration pending', PROCESSING:'Processing' } as Record<string,string>)[r.Status] || r.Status.replace(/_/g, ' ');
}
function statusColor(r: Entry) {
  if (completed(r)) return green;
  if (r.Expired || ['PENDING','REVIEW_REQUIRED','DONE','OTP_LOCKED','OTP_SEND_FAILED','FAILED'].includes(r.Status)) return red;
  if (['AWAITING_OTP','OTP_SENDING','UPLOADING'].includes(r.Status)) return orange;
  return blue;
}
export default function BackfillUploads() {
  const [rows,setRows] = useState<Entry[]>([]);
  const [enabled,setEnabled] = useState(false);
  const [selected,setSelected] = useState('');
  const [file,setFile] = useState<File|null>(null);
  const [attempt,setAttempt] = useState('');
  const [otp,setOtp] = useState('');
  const [sent,setSent] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [loading,setLoading] = useState(true);
  async function refresh() { setLoading(true); try { const d=await api<Dates>('/dates');setRows(d.dates);setEnabled(d.submissions_enabled===true); } catch(e) {setEnabled(false);setError(message(e));} finally {setLoading(false);} }
  useEffect(() => { window.scrollTo(0, 0); void refresh(); }, []);
  function choose(date:string, id='', awaiting=false) {setSelected(date);setFile(null);setAttempt(id);setOtp('');setSent(awaiting);setError('');setNotice('');}
  async function run(action:()=>Promise<void>) {if (!enabled || busy) return; setBusy(true);setError('');try {await action();} catch(e){setError(message(e));await refresh();} finally {setBusy(false);} }
  async function send(id:string) { await api('/request-otp',{date:selected,attempt_id:id});setSent(true);setNotice('OTP sent to the three designated recipients. Valid for 10 minutes.');await refresh(); }
  function upload() { void run(async()=>{if (!file || !/\.xlsx$/i.test(file.name) || file.size<1 || file.size>MAX_BYTES) throw new Error('Select an XLSX file up to 15 MB.'); const start=await api<Start>('/start',{date:selected,filename:file.name,size:file.size});setAttempt(start.attempt_id);const form=new FormData();Object.entries(start.upload.fields).forEach(([k,v])=>form.append(k,v));form.append('file',file);const result=await fetch(start.upload.url,{method:'POST',body:form});if(!result.ok) throw new Error('Workbook upload failed. If retrying OTP fails, restart the upload after its session expires.');await send(start.attempt_id);}); }
  function verify() {void run(async()=>{if(!/^\d{6}$/.test(otp)) throw new Error('Enter six digits.');await api('/verify-otp',{date:selected,attempt_id:attempt,otp});setNotice('OTP verified. Workbook securely stored; dashboard integration is pending.');setOtp('');setSelected('');setAttempt('');setSent(false);await refresh();});}
  return <section role="tabpanel" aria-label="Backfill uploads" style={{margin:'24px auto',maxWidth:1100,padding:20,background:'#fff',border:'1px solid #cbd5e1',borderRadius:12,color:'#17324d'}}>

    <style>{`
      html:has(section[aria-label="Backfill uploads"]) {
        scroll-padding-top: 120px;
      }

      body:has(section[aria-label="Backfill uploads"]) {
        display: block !important;
        height: auto !important;
        overflow-y: auto !important;
      }

      #root:has(section[aria-label="Backfill uploads"]) {
        padding-top: 112px !important;
        box-sizing: border-box !important;
        height: auto !important;
        min-height: 100vh !important;
        overflow: visible !important;
        margin-inline: auto !important;
      }

      #root:has(section[aria-label="Backfill uploads"])
      :has(section[aria-label="Backfill uploads"]) {
        height: auto !important;
        min-height: 0 !important;
        align-items: safe center !important;
        justify-content: safe center !important;
        overflow: visible !important;
      }
    `}</style>
    <h2 style={{marginTop:0}}>Backfill uploads</h2>
    <p role="status" style={{padding:12,background:'#eff6ff',border:'1px solid #bfdbfe'}}>{enabled?'Historical workbook collection is open. Authorized workbooks await dashboard integration; only successfully integrated dates will turn green.':'Historical workbook collection is not enabled for this account yet. The normal daily upload tab is unaffected.'}</p>
    <p>Recover missing SAP reporting dates. OTP authorization is required for each workbook.</p>
    <div style={{display:'flex',gap:24,alignItems:'center',flexWrap:'wrap',margin:'16px 0'}}><strong style={{color:red}}>Pending: {rows.filter(r=>['PENDING','REVIEW_REQUIRED'].includes(r.Status)).length}</strong><strong style={{color:blue}}>Authorized: {rows.filter(r=>r.Status==='AUTHORIZED_PENDING_RECONCILIATION').length}</strong><strong style={{color:green}}>Done: {rows.filter(completed).length}</strong><button type="button" disabled={loading||busy} onClick={()=>void refresh()}>Refresh</button></div>
    {loading && <p role="status">Loading registered dates…</p>}{error && <p role="alert" style={{color:red}}>{error}</p>}{notice && <p role="status">{notice}</p>}
    <div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse',textAlign:'left'}}><thead><tr>{['Reporting date','Status','Reason','Action'].map(h=><th key={h} style={{background:'#164e75',color:'white',padding:12}}>{h}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.ReportingDate} style={{background:completed(r)?'#dcfce7':undefined,borderBottom:'1px solid #e2e8f0'}}><td style={{padding:12,whiteSpace:'nowrap'}}>{new Date(r.ReportingDate+'T00:00:00Z').toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'})}</td><td style={{padding:12,color:statusColor(r),fontWeight:600}}>● {label(r)}</td><td style={{padding:12}}>{r.Reason}</td><td style={{padding:12}}><button type="button" disabled={!enabled||busy||loading||completed(r)||(!r.CanStart&&!r.ResumeAttemptId)} onClick={()=>choose(r.ReportingDate,r.ResumeAttemptId||'',r.Status==='AWAITING_OTP')}>{r.ResumeAttemptId?'Continue':r.Expired?'Restart':'Upload'}</button></td></tr>)}</tbody></table></div>
    {selected && <div style={{marginTop:20,padding:16,border:'1px solid #cbd5e1',borderRadius:8}}><h3>Upload for {selected}</h3>{!attempt && <><input aria-label="SAP workbook" type="file" accept=".xlsx" disabled={busy||!enabled} onChange={e=>setFile(e.target.files?.[0]||null)}/><button type="button" disabled={busy||!file||!enabled} onClick={upload}>Upload &amp; request OTP</button></>}{attempt && <><button type="button" disabled={busy||!enabled} onClick={()=>void run(()=>send(attempt))}>Resend / request OTP</button>{sent && <div><label>OTP <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,''))}/></label><button type="button" disabled={busy||!enabled||otp.length!==6} onClick={verify}>Verify OTP</button></div>}<p>OTP requests have a 60-second cooldown. Expired or locked attempts can be restarted once their session expires.</p></>}<button type="button" disabled={busy} onClick={()=>choose('')}>Close</button></div>}
    <section aria-label="Backfill status indicators" style={{marginTop:24,border:'1px solid #cbd5e1',borderRadius:8,padding:16,background:'#f8fafc'}}>
      <h3 style={{margin:'0 0 12px'}}>Backfill status indicators</h3>
      <div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse',textAlign:'left'}}><thead><tr><th style={{padding:'8px 12px'}}>Status</th><th style={{padding:'8px 12px'}}>Meaning</th></tr></thead><tbody>{legend.map(item=><tr key={item.name} style={{borderTop:'1px solid #e2e8f0'}}><td style={{padding:'8px 12px',color:item.color,fontWeight:600,whiteSpace:'nowrap'}}>● {item.name}</td><td style={{padding:'8px 12px'}}>{item.meaning}</td></tr>)}</tbody></table></div>
    </section>
  </section>;
}
