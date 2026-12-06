"""Read-only, content-free home animation snapshot; no inference or writes."""
from dropmyinfo.ports.contracts import Repository

STAGES={'SUMMARY','ANSWER','EDIT'}
ACTIVE={'PENDING','RUNNING','FAILED','UNKNOWN','WAITING_AUTH','WAITING_LIMIT','COST_POLICY_UNVERIFIED'}

class MascotFeedback:
    def __init__(self,repo:Repository):self.repo=repo
    def snapshot(self,enabled:bool)->dict:
        if not enabled:return {'enabled':False,'event_cursor':0,'jobs':[]}
        # Read the cursor first. Transitions during the following read are replayed
        # from this point and deduplicated by the client; no gap can lose a job.
        cursor=self.repo.latest_event_id()
        jobs=[]
        for row in self.repo.list('jobs'):
            if row['stage'] not in STAGES or row['state'] in {'READY','CANCELED','CANCELLED'}:continue
            jobs.append({'id':row['id'],'state':row['state'] if row['state'] in ACTIVE else 'UNKNOWN'})
        return {'enabled':True,'event_cursor':cursor,'jobs':jobs}
