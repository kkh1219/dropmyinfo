from dropmyinfo.application.mascot_feedback import MascotFeedback

class Repo:
    def latest_event_id(self):return 10
    def list(self,kind):
        assert kind=='jobs'
        return [{'id':'a','stage':'SUMMARY','state':'RUNNING','payload':{'secret':'never-return'}},
                {'id':'b','stage':'ANSWER','state':'READY'},
                {'id':'c','stage':'EXTRACT','state':'RUNNING'},
                {'id':'d','stage':'EDIT','state':'CANCELLED'},
                {'id':'e','stage':'EDIT','state':'UNRECOGNIZED'}]

def test_only_enabled_active_metadata_is_returned_without_source_or_payload():
    assert MascotFeedback(Repo()).snapshot(True)=={'enabled':True,'event_cursor':10,'jobs':[{'id':'a','state':'RUNNING'},{'id':'e','state':'UNKNOWN'}]}

def test_disabled_flag_never_reads_jobs():
    class NoReads:
        def __getattr__(self,key):raise AssertionError(key)
    assert MascotFeedback(NoReads()).snapshot(False)=={'enabled':False,'event_cursor':0,'jobs':[]}

def test_endpoint_requires_auth_and_defaults_off(owner):
    assert owner.get('/api/v1/app-state').json()['features']['home_mascot'] is False
    assert owner.get('/api/v1/mascot-state').json()=={'enabled':False,'event_cursor':0,'jobs':[]}
    owner.app_container.cfg.home_mascot_enabled=True
    assert owner.get('/api/v1/app-state').json()['features']['home_mascot'] is True
    assert owner.get('/api/v1/mascot-state').json()['enabled'] is True
    owner.post('/api/v1/session/logout',json={})
    assert owner.get('/api/v1/mascot-state').status_code==401

def test_retry_and_cancel_emit_real_persisted_state(owner):
    c=owner.app_container
    j=c.repo.insert('jobs',{'id':'mascot-answer','stage':'ANSWER','state':'PENDING','effect_key':'mascot-answer-test'})
    c.repo.kv_set('answer-result:'+j['id'],{'state':'PENDING'})
    assert owner.post('/api/v1/answers/'+j['id']+'/cancel',json={}).json()['state']=='CANCELLED'
    events=[e['data'] for e in c.repo.events() if e['kind']=='job.changed']
    assert events[-1]['stage']=='ANSWER' and events[-1]['state']=='CANCELED'
    current=c.repo.get('jobs',j['id'])
    assert owner.post('/api/v1/jobs/'+j['id']+'/retry',json={'expected_version':current['version']}).json()['state']=='PENDING'
    events=[e['data'] for e in c.repo.events() if e['kind']=='job.changed']
    assert events[-1]['stage']=='ANSWER' and events[-1]['state']=='PENDING'
    assert c.ai.request_count==0
