import { refinedFixture } from './refined-normalized.mjs'
import { catalog } from '../../sync/fixtures/local.mjs'
import { startServer } from '../../../../lib/dashboard/server.mjs'

const f=await refinedFixture({partialId:'a-synthetic-partial-original',admitInitial:false})
const normalized=f.normalized()
catalog(f,[f.partial,f.complete,normalized])
const running=await startServer({...f,port:0,sync:{rtt:null}})
console.log(JSON.stringify({root:f.root,appDbPath:f.appDbPath,url:running.url,pid:process.pid,
  origin:'Synthetic partial/complete immutable originals and proof-bound normalized raw revision; actual installed Sync/store/API/UI',
  sources:{partial:f.partial,complete:f.complete,normalized}}))
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>running.server.close(()=>{f.close();process.exit(0)}))
